/**
 * Profile insights shown on snapie.io profiles:
 * - Curation score, from mantecurated.3speak.tv (how broadly and evenly the
 *   account votes, and whether it votes for itself; last 7 days).
 * - Content profile, from combflow.net (topics, languages, top community,
 *   post count and first seen date).
 * Both are public; each answer is cached per account for 15 minutes.
 */
const CURATION_URL = 'https://mantecurated.3speak.tv/api/cqs?account=';
const COMBFLOW_URL = 'https://combflow.net/api/authors/';
const CACHE_TTL_MS = 15 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;

export interface CurationScore {
  score: number;
  subScores: { breadth: number; distribution: number; antiSelf: number };
  voteCount: number;
  uniqueAuthors: number;
  giniCoefficient: number;
}

export interface ContentProfile {
  totalPosts: number;
  topics: string[];
  languages: string[];
  topCommunity: { id: string; name: string } | null;
  firstSeen: string | null;
}

type Entry<T> = { value: T | null; expires: number };
const curationCache = new Map<string, Entry<CurationScore>>();
const contentCache = new Map<string, Entry<ContentProfile>>();

async function fetchJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const unit = (v: unknown): number => Math.min(1, Math.max(0, num(v) ?? 0));
const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/** Parses the curation API's answer. Null when there's nothing to score:
 *  an account with no votes in the window still gets a token score of 1,
 *  which would wrongly read as "Poor". */
export function parseCurationScore(raw: unknown): CurationScore | null {
  const r = obj(raw);
  if (!r) return null;
  const metrics = obj(r.metrics);
  const subScores = obj(r.subScores);
  const score = num(r.score);
  const voteCount = num(metrics?.voteCount) ?? 0;
  if (score === null || voteCount <= 0) return null;
  return {
    score: Math.round(Math.min(100, Math.max(0, score))),
    subScores: {
      breadth: unit(subScores?.breadth),
      distribution: unit(subScores?.distribution),
      antiSelf: unit(subScores?.antiSelf),
    },
    voteCount,
    uniqueAuthors: num(metrics?.uniqueAuthors) ?? 0,
    giniCoefficient: unit(metrics?.giniCoefficient),
  };
}

/** Parses combflow's `{ summary }` answer; null when it has nothing on the account. */
export function parseContentProfile(raw: unknown): ContentProfile | null {
  const s = obj(obj(raw)?.summary);
  if (!s) return null;
  const names = (list: unknown, key: string): string[] =>
    Array.isArray(list) ? list.map(x => str(obj(x)?.[key])).filter((x): x is string => !!x) : [];
  const totalPosts = num(s.total_posts) ?? 0;
  const topics = names(s.top_categories, 'name');
  if (totalPosts <= 0 && topics.length === 0) return null;
  const community = obj(s.top_community);
  const communityId = str(community?.id);
  const communityName = str(community?.name);
  return {
    totalPosts,
    topics,
    languages: names(s.top_languages, 'code'),
    topCommunity: communityId && communityName ? { id: communityId, name: communityName } : null,
    firstSeen: str(s.first_seen),
  };
}

async function cached<T>(
  cache: Map<string, Entry<T>>,
  account: string,
  load: () => Promise<T | null>
): Promise<T | null> {
  const key = account.toLowerCase();
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  try {
    const value = await load();
    cache.set(key, { value, expires: Date.now() + CACHE_TTL_MS });
    return value;
  } catch {
    // Not cached: a later visit retries.
    return hit?.value ?? null;
  }
}

export function getCurationScore(account: string): Promise<CurationScore | null> {
  return cached(curationCache, account, async () =>
    parseCurationScore(await fetchJson(CURATION_URL + encodeURIComponent(account.toLowerCase())))
  );
}

export function getContentProfile(account: string): Promise<ContentProfile | null> {
  return cached(contentCache, account, async () =>
    parseContentProfile(await fetchJson(`${COMBFLOW_URL}${encodeURIComponent(account.toLowerCase())}/summary`))
  );
}

/** Tests only. */
export function resetProfileInsightsCacheForTests(): void {
  curationCache.clear();
  contentCache.clear();
}

export type CurationLevel = 'excellent' | 'good' | 'fair' | 'poor';

/** snapie.io's bands: 86+ excellent, 66+ good, 41+ fair, else poor. */
export function curationLevel(score: number): CurationLevel {
  if (score >= 86) return 'excellent';
  if (score >= 66) return 'good';
  if (score >= 41) return 'fair';
  return 'poor';
}

const LANG_NAMES: Record<string, string> = {
  en: 'English', es: 'Spanish', de: 'German', fr: 'French', pt: 'Portuguese',
  it: 'Italian', nl: 'Dutch', ru: 'Russian', zh: 'Chinese', ja: 'Japanese',
  ko: 'Korean', ar: 'Arabic', pl: 'Polish', tr: 'Turkish', vi: 'Vietnamese',
  id: 'Indonesian', cs: 'Czech', sv: 'Swedish', fi: 'Finnish', ro: 'Romanian',
};

export function languageName(code: string): string {
  return LANG_NAMES[code.toLowerCase()] ?? code.toUpperCase();
}

/** "Aug 2017" */
export function formatFirstSeen(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
