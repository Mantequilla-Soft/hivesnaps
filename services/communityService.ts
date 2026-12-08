// Hive communities: list, look up, and join/leave. Reads go through
// hivemind's bridge API; joining and leaving is a `community` custom_json
// signed with the posting key, the same op snapie.io's JoinCommunityButton
// broadcasts.

import { getClient } from './HiveClient';
import { broadcastPostingJson } from './HiveFollowService';

export const COMMUNITY_PAGE_SIZE = 20;

export type CommunityRole = 'owner' | 'admin' | 'mod' | 'member' | 'guest' | 'muted' | string;

export interface Community {
  name: string; // hive-123456
  title: string;
  about: string;
  description: string;
  rules: string;
  subscribers: number;
  numAuthors: number;
  isNsfw: boolean;
  /** Observer's membership; false when there is no observer. */
  subscribed: boolean;
  role: CommunityRole;
}

interface RawCommunity {
  name: string;
  title?: string;
  about?: string;
  description?: string;
  flag_text?: string;
  subscribers?: number;
  num_authors?: number;
  is_nsfw?: boolean;
  context?: { subscribed?: boolean; role?: string };
}

/** Community names are `hive-` followed by digits. */
export function isCommunityName(value: unknown): value is string {
  return typeof value === 'string' && /^hive-\d+$/i.test(value);
}

/** A community's avatar, served by the same image proxy as user avatars. */
export function communityAvatarUrl(name: string): string {
  return `https://images.hive.blog/u/${name}/avatar/small`;
}

/** "13.6k members" style counts. */
export function formatMemberCount(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(count);
}

export function parseCommunity(raw: RawCommunity): Community {
  return {
    name: raw.name,
    title: raw.title?.trim() || raw.name,
    about: raw.about ?? '',
    description: raw.description ?? '',
    rules: raw.flag_text ?? '',
    subscribers: raw.subscribers ?? 0,
    numAuthors: raw.num_authors ?? 0,
    isNsfw: raw.is_nsfw === true,
    subscribed: raw.context?.subscribed === true,
    role: raw.context?.role ?? 'guest',
  };
}

/** How many all-NSFW pages fetchCommunities skips before giving up on a call. */
const MAX_HIDDEN_PAGES = 5;

/**
 * One page of communities ranked by activity, optionally filtered by a
 * search query. Pass the previous page's `cursor` as `last`.
 * NSFW communities are left out of the list (they stay reachable by link).
 * A page that is all NSFW is skipped and the next one fetched, so the list
 * always grows (or ends): a screen paging on scroll gets no new rows from
 * an empty page and would never ask again.
 */
export async function fetchCommunities(options: {
  observer?: string | null;
  query?: string;
  last?: string;
  limit?: number;
}): Promise<{ communities: Community[]; hasMore: boolean; cursor: string | null }> {
  const limit = options.limit ?? COMMUNITY_PAGE_SIZE;
  const params: Record<string, unknown> = { limit, sort: 'rank' };
  if (options.observer) params.observer = options.observer;
  const query = options.query?.trim();
  if (query) params.query = query;

  let last = options.last ?? null;
  for (let skipped = 0; ; skipped++) {
    const raw = (await getClient().call('bridge', 'list_communities', last ? { ...params, last } : params)) as
      | RawCommunity[]
      | null;
    const list = Array.isArray(raw) ? raw : [];
    const communities = list.map(parseCommunity).filter(c => !c.isNsfw);
    const hasMore = list.length === limit;
    // The next page starts after the last row the API returned, hidden or
    // not, so hidden rows can't make paging repeat a page.
    if (list.length > 0) last = list[list.length - 1].name;
    if (communities.length > 0 || !hasMore || skipped + 1 >= MAX_HIDDEN_PAGES) {
      return { communities, hasMore, cursor: list.length > 0 ? last : null };
    }
  }
}

/** One community with the observer's membership, or null if it doesn't exist. */
export async function fetchCommunity(name: string, observer?: string | null): Promise<Community | null> {
  const params: Record<string, unknown> = { name };
  if (observer) params.observer = observer;
  const raw = (await getClient().call('bridge', 'get_community', params)) as RawCommunity | null;
  return raw && raw.name ? parseCommunity(raw) : null;
}

export interface CommunitySubscription {
  name: string;
  title: string;
  role: CommunityRole;
}

/** Every community `account` has joined, as hivemind lists them. */
export async function fetchSubscriptions(account: string): Promise<CommunitySubscription[]> {
  const raw = (await getClient().call('bridge', 'list_all_subscriptions', { account })) as unknown;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((row): row is [string, string, string, ...unknown[]] => Array.isArray(row) && isCommunityName(row[0]))
    .map(([name, title, role]) => ({
      name,
      title: typeof title === 'string' && title.trim() ? title : name,
      role: typeof role === 'string' ? role : 'member',
    }));
}

// --- Membership changes ---------------------------------------------------
// Joining from the community page should show up in the list it was opened
// from (and the other way round), so changes are broadcast app-wide. Same
// tiny Set-based pattern as utils/globalEvents.ts.

export interface MembershipChange {
  account: string;
  community: string;
  title: string;
  subscribed: boolean;
}

type MembershipListener = (change: MembershipChange) => void;
const membershipListeners = new Set<MembershipListener>();

export function subscribeMembershipChanges(listener: MembershipListener): () => void {
  membershipListeners.add(listener);
  return () => membershipListeners.delete(listener);
}

/**
 * Join (`subscribed: true`) or leave a community, then tell every mounted
 * list. Throws if the broadcast fails; listeners only hear about successes.
 */
export async function setCommunitySubscription(
  account: string,
  community: { name: string; title: string },
  subscribed: boolean
): Promise<void> {
  await broadcastPostingJson(account, 'community', [
    subscribed ? 'subscribe' : 'unsubscribe',
    { community: community.name },
  ]);
  const change: MembershipChange = { account, community: community.name, title: community.title, subscribed };
  for (const listener of Array.from(membershipListeners)) {
    try {
      listener(change);
    } catch (err) {
      console.error('[communityService] membership listener error', err);
    }
  }
}

// --- Reconciling reads with newer membership changes -----------------------
// A list fetched before a join/leave landed still shows the old membership.
// Screens keep the changes made since a read started and fold them back
// onto its response, so a late response can't undo a successful join/leave.

export interface MembershipEdit {
  community: string;
  title: string;
  subscribed: boolean;
}

/** Add or remove communities in a Joined list per the given edits, in order. */
export function applyEditsToJoined(list: CommunitySubscription[], edits: Iterable<MembershipEdit>): CommunitySubscription[] {
  let next = list;
  for (const edit of edits) {
    const without = next.filter(s => s.name !== edit.community);
    if (edit.subscribed) {
      const existing = next.find(s => s.name === edit.community);
      next = [existing ?? { name: edit.community, title: edit.title, role: 'member' }, ...without];
    } else {
      next = without;
    }
  }
  return next;
}

/** Set `subscribed` (and nudge the member count) per the given edits. */
export function applyEditsToCommunities(list: Community[], edits: Iterable<MembershipEdit>): Community[] {
  let next = list;
  for (const edit of edits) {
    next = next.map(c =>
      c.name !== edit.community || c.subscribed === edit.subscribed
        ? c
        : { ...c, subscribed: edit.subscribed, subscribers: Math.max(0, c.subscribers + (edit.subscribed ? 1 : -1)) }
    );
  }
  return next;
}
