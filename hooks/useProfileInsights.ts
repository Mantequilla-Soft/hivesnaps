import { useEffect, useState } from 'react';
import {
  getContentProfile,
  getCurationScore,
  type ContentProfile,
  type CurationScore,
} from '../services/profileInsightsService';

export interface ProfileInsights {
  curation: CurationScore | null;
  content: ContentProfile | null;
  loading: boolean;
}

/** Curation score and content profile for a profile; both load in parallel. */
export function useProfileInsights(account: string | null | undefined): ProfileInsights {
  const [state, setState] = useState<{ account: string | null } & ProfileInsights>({
    account: null,
    curation: null,
    content: null,
    loading: true,
  });

  useEffect(() => {
    if (!account) return;
    let cancelled = false;
    setState({ account, curation: null, content: null, loading: true });
    Promise.all([getCurationScore(account), getContentProfile(account)]).then(([curation, content]) => {
      if (!cancelled) setState({ account, curation, content, loading: false });
    });
    return () => {
      cancelled = true;
    };
  }, [account]);

  // Never show another profile's insights while this one loads.
  if (!account || state.account !== account) return { curation: null, content: null, loading: !!account };
  return { curation: state.curation, content: state.content, loading: state.loading };
}
