/**
 * Loads every reply under a post or snap, nested.
 *
 * One `bridge.get_discussion` request returns the whole thread. If it fails,
 * falls back to asking for each reply's own replies, which takes two requests
 * per reply.
 */
import { getClient } from './HiveClient';
import { getPostPayout, type PostPayoutFields } from '../utils/payout';
import { deriveNetVotes } from '../utils/votes';
import type { ActiveVote } from './ModerationService';

const client = getClient();

/** Replies nested deeper than this aren't loaded. */
const MAX_DEPTH = 10;
/** The client tries every node in turn, which can take most of a minute. */
const DISCUSSION_TIMEOUT_MS = 10_000;

export interface ThreadReply {
  author: string;
  permlink: string;
  parent_author: string;
  parent_permlink: string;
  body: string;
  created: string;
  category?: string;
  depth?: number;
  /** Replies below this one, at any depth. */
  children: number;
  net_votes: number;
  payout: number;
  active_votes: ActiveVote[];
  json_metadata: string;
  posting_json_metadata?: string;
  replies: ThreadReply[];
}

/** A reply as either API sends it. */
interface RawReply extends PostPayoutFields {
  author: string;
  permlink: string;
  parent_author?: string;
  parent_permlink?: string;
  body?: string;
  created?: string;
  category?: string;
  depth?: number;
  children?: number;
  /** condenser only. */
  net_votes?: number;
  active_votes?: ActiveVote[];
  /** condenser: a JSON string. bridge: already parsed. */
  json_metadata?: unknown;
  posting_json_metadata?: string;
  /** bridge: `author/permlink` keys. */
  replies?: unknown;
}

function toThreadReply(raw: RawReply, replies: ThreadReply[]): ThreadReply {
  return {
    author: raw.author,
    permlink: raw.permlink,
    parent_author: raw.parent_author ?? '',
    parent_permlink: raw.parent_permlink ?? '',
    body: raw.body ?? '',
    created: raw.created ?? '',
    category: raw.category,
    depth: raw.depth,
    children: raw.children ?? 0,
    net_votes: raw.net_votes ?? deriveNetVotes(raw.active_votes),
    payout: getPostPayout(raw),
    active_votes: raw.active_votes ?? [],
    json_metadata:
      typeof raw.json_metadata === 'string' ? raw.json_metadata : JSON.stringify(raw.json_metadata ?? {}),
    posting_json_metadata: raw.posting_json_metadata,
    replies,
  };
}

/** Nests `bridge.get_discussion`'s flat map of posts under its root. */
function nestDiscussion(posts: Record<string, RawReply>, rootKey: string): ThreadReply[] {
  const seen = new Set([rootKey]);
  const repliesOf = (key: string, depth: number): ThreadReply[] => {
    const keys = posts[key]?.replies;
    if (depth > MAX_DEPTH || !Array.isArray(keys)) return [];
    const nested: ThreadReply[] = [];
    for (const replyKey of keys as string[]) {
      const reply = posts[replyKey];
      if (!reply?.author || seen.has(replyKey)) continue;
      seen.add(replyKey);
      nested.push(toThreadReply(reply, repliesOf(replyKey, depth + 1)));
    }
    return nested;
  };
  return repliesOf(rootKey, 0);
}

async function fetchDiscussion(author: string, permlink: string): Promise<ThreadReply[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const posts = (await Promise.race([
      client.call('bridge', 'get_discussion', { author, permlink }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Timed out')), DISCUSSION_TIMEOUT_MS);
      }),
    ])) as Record<string, RawReply> | null;
    const rootKey = `${author}/${permlink}`;
    if (!posts?.[rootKey]) throw new Error('Thread not in the response');
    return nestDiscussion(posts, rootKey);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchReplyByReply(author: string, permlink: string, depth = 0): Promise<ThreadReply[]> {
  if (depth > MAX_DEPTH) return [];
  const shallow = (await client.database.call('get_content_replies', [author, permlink])) as RawReply[] | null;
  return Promise.all(
    (shallow ?? []).map(async reply => {
      const [full, replies] = await Promise.all([
        (client.database.call('get_content', [reply.author, reply.permlink]) as Promise<RawReply>).catch(() => reply),
        // One branch failing shouldn't lose the rest of the thread.
        fetchReplyByReply(reply.author, reply.permlink, depth + 1).catch(() => []),
      ]);
      return toThreadReply(full, replies);
    })
  );
}

/** All replies under `author/permlink`, nested. Throws if they can't be loaded. */
export async function fetchThread(author: string, permlink: string): Promise<ThreadReply[]> {
  try {
    return await fetchDiscussion(author, permlink);
  } catch (error) {
    console.warn('[threadService] get_discussion failed, loading reply by reply:', error);
    return fetchReplyByReply(author, permlink);
  }
}

/** Everyone who wrote a reply in the thread, once each. */
export function threadAuthors(replies: ThreadReply[]): string[] {
  const authors = new Set<string>();
  const visit = (list: ThreadReply[]): void =>
    list.forEach(reply => {
      authors.add(reply.author);
      visit(reply.replies);
    });
  visit(replies);
  return Array.from(authors);
}
