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

/** Parses the curation API's answer. Null when there's nothing to score:
 *  an account with no votes in the window still gets a token score of 1,
 *  which would wrongly read as "Poor". */
export function parseCurationScore(raw: unknown): CurationScore | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, any>;
  const score = num(r.score);
  const voteCount = num(r.metrics?.voteCount) ?? 0;
  if (score === null || voteCount <= 0) return null;
  return {
    score: Math.round(Math.min(100, Math.max(0, score))),
    subScores: {
      breadth: unit(r.subScores?.breadth),
      distribution: unit(r.subScores?.distribution),
      antiSelf: unit(r.subScores?.antiSelf),
    },
    voteCount,
    uniqueAuthors: num(r.metrics?.uniqueAuthors) ?? 0,
    giniCoefficient: unit(r.metrics?.giniCoefficient),
  };
}

/** Parses combflow's `{ summary }` answer; null when it has nothing on the account. */
export function parseContentProfile(raw: unknown): ContentProfile | null {
  const s = (raw as { summary?: Record<string, any> } | null)?.summary;
  if (!s || typeof s !== 'object') return null;
  const names = (list: unknown, key: string): string[] =>
    Array.isArray(list)
      ? list.map(x => (x && typeof x[key] === 'string' ? x[key] : null)).filter((x): x is string => !!x)
      : [];
  const totalPosts = num(s.total_posts) ?? 0;
  const topics = names(s.top_categories, 'name');
  if (totalPosts <= 0 && topics.length === 0) return null;
  const community = s.top_community;
  return {
    totalPosts,
    topics,
    languages: names(s.top_languages, 'code'),
    topCommunity:
      community && typeof community.id === 'string' && typeof community.name === 'string'
        ? { id: community.id, name: community.name }
        : null,
    firstSeen: typeof s.first_seen === 'string' ? s.first_seen : null,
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
