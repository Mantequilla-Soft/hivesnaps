import { useState, useEffect, useCallback } from 'react';
import { sortByPayoutRecursive } from '../utils/sortRepliesByPayout';
import { getClient } from '../services/HiveClient';
import { fetchThread, threadAuthors, type ThreadReply } from '../services/threadService';
import { useOptimisticUpdates } from './useOptimisticUpdates';
import { avatarService } from '../services/AvatarService';
import { hasUserVoted } from '../utils/votes';
import { getPostPayout } from '../utils/payout';

const client = getClient();

/** A post's category when it's a community ('hive-124838'), else undefined. */
const communityOf = (category: unknown): string | undefined =>
  typeof category === 'string' && /^hive-\d+$/i.test(category) ? category : undefined;

// Types for conversation data
export interface SnapData {
  author: string;
  avatarUrl?: string;
  body: string;
  created: string;
  voteCount?: number;
  replyCount?: number;
  payout?: number;
  permlink?: string;
  hasUpvoted?: boolean;
  active_votes?: any[];
  json_metadata?: string;
  posting_json_metadata?: string;
  parent_author?: string;
  parent_permlink?: string;
  // When a post belongs to a Hive community, this will be like 'hive-124838'
  community?: string;
  // True for content spliced in from snapie.io's Waves (Ecency short-form), not a native Hive snap
  isWave?: boolean;
  // True for content promoted from snapie.io's discovery engine (trending/resurrected)
  isDiscovery?: boolean;
  discoveryReason?: 'trending' | 'resurrected';
}

export interface ReplyData extends SnapData {
  replies?: ReplyData[];
  active_votes?: any[];
}

interface ConversationState {
  snap: SnapData | null;
  replies: ReplyData[];
  loading: boolean;
  error: string | null;
}

interface UseConversationDataReturn extends ConversationState {
  fetchSnapAndReplies: () => Promise<void>;
  refreshConversation: () => Promise<void>;
  checkForNewContent: () => Promise<boolean>; // New function to check for new content without loading state
  clearError: () => void;
  updateSnap: (
    author: string,
    permlink: string,
    updates: Partial<SnapData>
  ) => void;
  updateReply: (
    author: string,
    permlink: string,
    updates: Partial<ReplyData>
  ) => void;
}

export const useConversationData = (
  author: string | undefined,
  permlink: string | undefined,
  currentUsername: string | null
): UseConversationDataReturn => {
  const [state, setState] = useState<ConversationState>({
    snap: null,
    replies: [],
    loading: false,
    error: null,
  });

  // Helper function to check if current user has upvoted
  const checkHasUpvoted = useCallback(
    (activeVotes: any[]): boolean => hasUserVoted(activeVotes, currentUsername),
    [currentUsername]
  );

  // Every reply in the thread, sorted, with what the screen needs to show it
  const buildReplies = useCallback(
    (thread: ThreadReply[], community: string | undefined): ReplyData[] => {
      avatarService.preloadAvatars(threadAuthors(thread)).catch(() => {});

      const toReplyData = (reply: ThreadReply, parentCommunity?: string): ReplyData => {
        // Its own community, else inherited from the parent
        const replyCommunity = communityOf(reply.category) ?? parentCommunity;
        return {
          author: reply.author,
          avatarUrl:
            avatarService.getCachedAvatarUrl(reply.author) ||
            `https://images.hive.blog/u/${reply.author}/avatar/original`,
          body: reply.body,
          created: reply.created,
          voteCount: reply.net_votes,
          replyCount: reply.children,
          payout: reply.payout,
          permlink: reply.permlink,
          hasUpvoted: checkHasUpvoted(reply.active_votes),
          active_votes: reply.active_votes,
          json_metadata: reply.json_metadata,
          posting_json_metadata: reply.posting_json_metadata,
          community: replyCommunity,
          replies: reply.replies.map(child => toReplyData(child, replyCommunity)),
        };
      };
      return sortByPayoutRecursive(thread.map(reply => toReplyData(reply, community)));
    },
    [checkHasUpvoted]
  );

  const fetchSnapAndReplies = useCallback(async () => {
    if (!author || !permlink || !currentUsername) {
      setState(prev => ({
        ...prev,
        loading: false,
        error: 'Missing required parameters',
      }));
      return;
    }

    setState(prev => ({ ...prev, loading: true, error: null }));

    try {
      const [post, thread] = await Promise.all([
        client.database.call('get_content', [author, permlink]),
        // The snap is worth showing even if its replies can't be loaded
        fetchThread(author, permlink).catch(error => {
          console.error('Error fetching replies:', error);
          return null;
        }),
      ]);

      // Avatar: deterministic images.hive.blog with immediate value and background warm
      const cachedMain = avatarService.getCachedAvatarUrl(post.author);
      const avatarUrl: string | undefined =
        cachedMain || `https://images.hive.blog/u/${post.author}/avatar/original`;
      avatarService.getAvatarUrl(post.author).then(({ url }) => {
        if (url && url !== avatarUrl) {
          setState(prev =>
            prev.snap && prev.snap.author === post.author
              ? { ...prev, snap: { ...prev.snap, avatarUrl: url } }
              : prev
          );
          try {
            console.log(`[Avatar][Conversation] ${post.author} -> ${url}`);
          } catch {}
        }
      }).catch(() => {});

      const snapData: SnapData = {
        author: post.author,
        avatarUrl,
        body: post.body,
        created: post.created,
        voteCount: post.net_votes,
        replyCount: post.children,
        payout: getPostPayout(post),
        permlink: post.permlink,
        hasUpvoted: checkHasUpvoted(post.active_votes),
        active_votes: post.active_votes,
        json_metadata: post.json_metadata,
        posting_json_metadata: post.posting_json_metadata,
        parent_author: post.parent_author,
        parent_permlink: post.parent_permlink,
        // Populate community only when category is in the 'hive-XXXXX' format
        community: communityOf(post.category),
      };

      setState(prev => ({
        snap: snapData,
        // A failed refresh keeps the replies already on screen
        replies: thread
          ? buildReplies(thread, snapData.community)
          : prev.snap?.author === post.author && prev.snap?.permlink === post.permlink
            ? prev.replies
            : [],
        loading: false,
        error: null,
      }));
    } catch (error) {
      console.error('Error fetching snap and replies:', error);
      setState(prev => ({
        ...prev,
        loading: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to fetch conversation data',
      }));
    }
  }, [author, permlink, currentUsername, buildReplies, checkHasUpvoted]);

  const refreshConversation = useCallback(async () => {
    await fetchSnapAndReplies();
  }, [fetchSnapAndReplies]);

  // Helper function to check if any replies have been modified
  const checkForReplyChanges = useCallback(
    (newTree: ReplyData[], oldTree: ReplyData[]): boolean => {
      // If the number of replies is different, there are changes
      if (newTree.length !== oldTree.length) {
        return true;
      }

      // Check each reply for changes
      for (let i = 0; i < newTree.length; i++) {
        const newReply = newTree[i];
        const oldReply = oldTree[i];

        // Check if the reply content has changed
        if (newReply.body !== oldReply.body) {
          return true;
        }

        // Recursively check nested replies
        if (
          checkForReplyChanges(newReply.replies || [], oldReply.replies || [])
        ) {
          return true;
        }
      }

      return false;
    },
    []
  );

  const checkForNewContent = useCallback(async () => {
    if (!author || !permlink || !currentUsername) {
      return false;
    }

    try {
      // Without setting the loading state
      const [post, thread] = await Promise.all([
        client.database.call('get_content', [author, permlink]),
        fetchThread(author, permlink),
      ]);
      const tree = buildReplies(thread, communityOf(post.category) ?? state.snap?.community);

      // Check if we have new content
      const hasNewReplies = tree.length > state.replies.length;
      const hasMainSnapChanges = post.body !== state.snap?.body;

      // Check if any existing replies have been modified
      const hasReplyChanges = checkForReplyChanges(tree, state.replies);

      const hasNewContent =
        hasNewReplies || hasMainSnapChanges || hasReplyChanges;

      if (hasNewContent) {
        // Update state without loading indicator
        setState(prev => ({
          ...prev,
          snap: {
            author: post.author,
            avatarUrl: prev.snap?.avatarUrl, // Keep existing avatar
            body: post.body,
            created: post.created,
            voteCount: post.net_votes,
            replyCount: post.children,
            payout: getPostPayout(post),
            permlink: post.permlink,
            hasUpvoted: checkHasUpvoted(post.active_votes),
            active_votes: post.active_votes,
            json_metadata: post.json_metadata,
            posting_json_metadata: post.posting_json_metadata,
            parent_author: post.parent_author,
            parent_permlink: post.parent_permlink,
            community: communityOf(post.category) ?? prev.snap?.community,
          },
          replies: tree,
        }));
      }

      return hasNewContent;
    } catch (error) {
      console.error('Error checking for new content:', error);
      return false;
    }
  }, [
    author,
    permlink,
    currentUsername,
    buildReplies,
    state.replies,
    state.snap?.body,
    state.snap?.community,
    checkForReplyChanges,
    checkHasUpvoted,
  ]);

  const clearError = useCallback(() => {
    setState(prev => ({ ...prev, error: null }));
  }, []);

  const { updateSingleSnap, updateSnapInTree } = useOptimisticUpdates();

  // Update snap optimistically (for upvotes, etc.)
  const updateSnap = useCallback(
    (author: string, permlink: string, updates: Partial<SnapData>) => {
      console.log('[ConversationScreen] updateSnap called:', {
        author,
        permlink,
        updates,
      });
      setState(prev => {
        const updatedSnap = updateSingleSnap(
          prev.snap,
          author,
          permlink,
          updates
        );
        console.log('[ConversationScreen] Previous snap:', prev.snap);
        console.log('[ConversationScreen] Updated snap:', updatedSnap);
        return {
          ...prev,
          snap: updatedSnap,
        };
      });
    },
    [updateSingleSnap]
  );

  // Update reply optimistically (for upvotes, etc.)
  const updateReply = useCallback(
    (author: string, permlink: string, updates: Partial<ReplyData>) => {
      console.log('[ConversationScreen] updateReply called:', {
        author,
        permlink,
        updates,
      });
      setState(prev => {
        const updatedReplies = updateSnapInTree(
          prev.replies,
          author,
          permlink,
          updates
        );
        console.log('[ConversationScreen] Previous replies:', prev.replies);
        console.log('[ConversationScreen] Updated replies:', updatedReplies);
        return {
          ...prev,
          replies: updatedReplies,
        };
      });
    },
    [updateSnapInTree]
  );

  // Fetch data when parameters change
  useEffect(() => {
    if (currentUsername) {
      fetchSnapAndReplies();
    }
  }, [author, permlink, currentUsername, fetchSnapAndReplies]);

  return {
    ...state,
    fetchSnapAndReplies,
    refreshConversation,
    checkForNewContent,
    clearError,
    updateSnap,
    updateReply,
  };
};
