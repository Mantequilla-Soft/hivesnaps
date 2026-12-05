jest.mock('../../services/profileInsightsService', () => ({
    getCurationScore: jest.fn(),
    getContentProfile: jest.fn(),
}));

import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { useProfileInsights, type ProfileInsights } from '../useProfileInsights';
import { getContentProfile, getCurationScore } from '../../services/profileInsightsService';

const flush = (): Promise<void> => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

it("never shows the previous profile's insights while the next one loads", async () => {
    (getCurationScore as jest.Mock).mockImplementation(async (a: string) => (a === 'meno' ? { score: 68 } : null));
    (getContentProfile as jest.Mock).mockImplementation(async (a: string) => (a === 'meno' ? { topics: ['finance'] } : new Promise(() => {})));
    const seen: ProfileInsights[] = [];
    const Test = ({ a }: { a: string }): null => { seen.push(useProfileInsights(a)); return null; };
    let r!: ReactTestRenderer;
    act(() => { r = create(<Test a="meno" />); });
    await flush();
    expect(seen[seen.length - 1]).toEqual({ curation: { score: 68 }, content: { topics: ['finance'] }, loading: false });

    const before = seen.length;
    act(() => { r.update(<Test a="alice" />); });
    expect(seen.slice(before).every((s) => s.curation === null && s.content === null && s.loading)).toBe(true);
});
