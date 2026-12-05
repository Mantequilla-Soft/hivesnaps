import {
    curationLevel,
    formatFirstSeen,
    getContentProfile,
    getCurationScore,
    languageName,
    parseContentProfile,
    parseCurationScore,
    resetProfileInsightsCacheForTests,
} from '../profileInsightsService';

const curation = (score: number, voteCount: number) => ({
    account: 'meno',
    score,
    subScores: { breadth: 0.49, distribution: 0.61, antiSelf: 1 },
    metrics: { voteCount, uniqueAuthors: 49, giniCoefficient: 0.39 },
});

const reply = (body: unknown, ok = true): void => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok, status: ok ? 200 : 500, json: async () => body });
};

beforeEach(() => {
    resetProfileInsightsCacheForTests();
    global.fetch = jest.fn();
});

describe('parseCurationScore', () => {
    it('reads the score, sub-scores and metrics', () => {
        expect(parseCurationScore(curation(68, 70))).toEqual({
            score: 68,
            subScores: { breadth: 0.49, distribution: 0.61, antiSelf: 1 },
            voteCount: 70,
            uniqueAuthors: 49,
            giniCoefficient: 0.39,
        });
    });

    it("hides the token score given to an account that didn't vote this week", () => {
        expect(parseCurationScore(curation(1, 0))).toBeNull();
    });

    it('ignores malformed answers', () => {
        expect(parseCurationScore(null)).toBeNull();
        expect(parseCurationScore({ score: 'high' })).toBeNull();
    });
});

describe('parseContentProfile', () => {
    const summary = {
        total_posts: 1894,
        top_categories: [{ id: 'finance', name: 'finance', count: 479 }, { id: 'philosophy', name: 'philosophy', count: 360 }],
        top_languages: [{ code: 'en', count: 2327 }, { code: 'es', count: 89 }],
        top_community: { id: 'hive-178315', name: 'Snapie', count: 193 },
        first_seen: '2017-08-31T18:08:33+00:00',
    };

    it('reads topics, languages, community and first seen', () => {
        expect(parseContentProfile({ summary })).toEqual({
            totalPosts: 1894,
            topics: ['finance', 'philosophy'],
            languages: ['en', 'es'],
            topCommunity: { id: 'hive-178315', name: 'Snapie' },
            firstSeen: '2017-08-31T18:08:33+00:00',
        });
    });

    it('is null when combflow has nothing on the account', () => {
        expect(parseContentProfile({ summary: null })).toBeNull();
        expect(parseContentProfile({ summary: { total_posts: 0, top_categories: [] } })).toBeNull();
    });
});

it('fetches each source once per account, and retries a failed fetch later', async () => {
    reply(curation(68, 70));
    await expect(getCurationScore('Meno')).resolves.toEqual(expect.objectContaining({ score: 68 }));
    await getCurationScore('meno');
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect((global.fetch as jest.Mock).mock.calls[0][0]).toBe('https://mantecurated.3speak.tv/api/cqs?account=meno');

    (global.fetch as jest.Mock).mockRejectedValueOnce(new Error('offline'));
    await expect(getContentProfile('meno')).resolves.toBeNull();
    reply({ summary: { total_posts: 5, top_categories: [{ id: 'a', name: 'art' }] } });
    await expect(getContentProfile('meno')).resolves.toEqual(expect.objectContaining({ topics: ['art'] }));
    expect((global.fetch as jest.Mock).mock.calls[2][0]).toBe('https://combflow.net/api/authors/meno/summary');
});

it("uses snapie.io's score bands, language names and month format", () => {
    expect([86, 85, 66, 65, 41, 40].map(curationLevel)).toEqual(['excellent', 'good', 'good', 'fair', 'fair', 'poor']);
    expect(languageName('es')).toBe('Spanish');
    expect(languageName('xx')).toBe('XX');
    expect(formatFirstSeen('2017-08-31T18:08:33+00:00')).toBe('Aug 2017');
    expect(formatFirstSeen('not a date')).toBeNull();
});
