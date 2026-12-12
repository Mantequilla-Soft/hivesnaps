import { useState, useEffect, useCallback, useRef } from 'react';
import { sortByPayoutRecursive } from '../utils/sortRepliesByPayout';
import { getClient } from '../services/HiveClient';
import { fetchThread, threadAuthors, type ThreadReply } from '../services/threadService';
import { avatarService } from '../services/AvatarService';
import { hasUserVoted } from '../utils/votes';
import { getPostPayout } from '../utils/payout';

const client = getClient();

// Types for Hive post data
export interface HivePostData {
  author: string;
  permlink: string;
  title: string;
  body: string;
  created: string;
  voteCount: number;
  replyCount: number;
  payout: number;
  avatarUrl?: string;
  hasUpvoted?: boolean;
  active_votes?: any[];
  json_metadata?: string;
  category?: string;
  tags?: string[];
  /** Top-level post (not a snap or reply). Only these can be reblogged. */
  isRootPost?: boolean;
}

export interface HiveCommentData {
  author: string;
  permlink: string;
  body: string;
  created: string;
  voteCount: number;
  replyCount: number;
  payout: number;
  avatarUrl?: string;
  hasUpvoted?: boolean;
  active_votes?: any[];
  json_metadata?: string;
  parent_author: string;
  parent_permlink: string;
  depth: number;
  replies?: HiveCommentData[];
}

interface HivePostState {
  post: HivePostData | null;
  comments: HiveCommentData[];
  loading: boolean;
  commentsLoading: boolean;
  error: string | null;
  commentsError: string | null;
}

interface UseHivePostDataReturn extends HivePostState {
  fetchPost: () => Promise<void>;
  fetchComments: () => Promise<void>;
  refreshAll: () => Promise<void>;
  clearError: () => void;
  updatePost: (updates: Partial<HivePostData>) => void;
  updateComment: (
    author: string,
    permlink: string,
    updates: Partial<HiveCommentData>
  ) => void;
}

export const useHivePostData = (
  author: string | undefined,
  permlink: string | undefined,
  currentUsername: string | null
): UseHivePostDataReturn => {
  // Start with loading: true if we have post params to prevent "Post not found" flash
  const hasPostParams = Boolean(author && permlink);
  const [state, setState] = useState<HivePostState>({
    post: null,
    comments: [],
    loading: hasPostParams,
    commentsLoading: false,
    error: null,
    commentsError: null,
  });

  // In-memory avatar cache for this session (images.hive.blog deterministic)
  const avatarProfileCache = useRef<Record<string, string | undefined>>({});

  // Resolve avatar using avatarService with immediate deterministic URL and background warm
  const fetchAvatar = useCallback(async (authorName: string): Promise<string | undefined> => {
    if (authorName in avatarProfileCache.current) {
      return avatarProfileCache.current[authorName];
    }
    const immediate =
      avatarService.getCachedAvatarUrl(authorName) ||
      `https://images.hive.blog/u/${authorName}/avatar/original`;
    avatarProfileCache.current[authorName] = immediate;
    // Warm in background and update cache (no state coupling here)
    avatarService.getAvatarUrl(authorName).then(({ url, source }) => {
      if (url && url !== avatarProfileCache.current[authorName]) {
        avatarProfileCache.current[authorName] = url;
        try { console.log(`[Avatar][PostData] ${authorName} -> ${url} (source=${source})`); } catch {}
      }
    }).catch(() => {});
    return immediate;
  }, []);

  // Fetch the main post
  const fetchPost = useCallback(async () => {
    if (!author || !permlink) {
      setState(prev => ({
        ...prev,
        loading: false,
        error: 'Missing required parameters',
      }));
      return;
    }

    // Capture currentUsername at the start of the async operation
    const userAtFetchTime = currentUsername;

    setState(prev => ({ ...prev, loading: true, error: null }));

    try {
      console.log('[useHivePostData] Fetching post data from Hive...');
      
      // Fetch the post
      const postData = await client.database.call('get_content', [author, permlink]);

      if (!postData || !postData.author) {
        setState(prev => ({
          ...prev,
          loading: false,
          error: 'Post not found',
        }));
        return;
      }

      // Fetch author avatar
      const avatarUrl = await fetchAvatar(postData.author);

      // Extract tags from metadata
      let tags: string[] = [];
      try {
        if (postData.json_metadata) {
          const metadata = JSON.parse(postData.json_metadata);
          tags = metadata.tags || [];
        }
      } catch (e) {
        // Invalid JSON metadata
      }

      // Create a local version of checkHasUpvoted using the captured username
      const checkHasUpvotedLocal = (activeVotes: any[]): boolean =>
        hasUserVoted(activeVotes, userAtFetchTime);

      // Improved fallback title logic
      let computedTitle = postData.title;
      if (!computedTitle || !computedTitle.trim()) {
        // Determine if this is likely a snap
        let isSnap = false;
        try {
          if (
            postData.permlink?.startsWith('snap-') ||
            postData.parent_author === 'peak.snaps'
          ) {
            isSnap = true;
          } else if (postData.json_metadata) {
            try {
              const md = JSON.parse(postData.json_metadata);
              if (
                (md.app && String(md.app).includes('hivesnaps')) ||
                (Array.isArray(md.tags) && md.tags.includes('hivesnaps'))
              ) {
                isSnap = true;
              }
            } catch (e) {}
          }
        } catch (e) {}

        if (isSnap) {
          computedTitle = 'Resnap';
        } else if (postData.parent_author) {
          computedTitle = 'Reply to Post';
        } else {
          computedTitle = 'Untitled Post';
        }
      }

      const hivePostData: HivePostData = {
        author: postData.author,
        permlink: postData.permlink,
        title: computedTitle,
        body: postData.body,
        created: postData.created,
        voteCount: postData.net_votes || 0,
        replyCount: postData.children || 0,
        payout: getPostPayout(postData),
        avatarUrl,
        hasUpvoted: checkHasUpvotedLocal(postData.active_votes),
        active_votes: postData.active_votes,
        json_metadata: postData.json_metadata,
        category: postData.category,
        tags,
        isRootPost: !postData.parent_author,
      };

      setState(prev => ({
        ...prev,
        post: hivePostData,
        loading: false,
        error: null,
      }));
    } catch (error) {
      console.error('Error fetching Hive post:', error);
      setState(prev => ({
        ...prev,
        loading: false,
        error: 'Failed to load post',
      }));
    }
  }, [author, permlink, currentUsername, fetchAvatar]);

  // Fetch comments
  const fetchComments = useCallback(async () => {
    if (!author || !permlink) {
      console.log('[useHivePostData] Missing parameters for comments');
      return;
    }

    // Capture currentUsername at the start of the async operation
    const userAtFetchTime = currentUsername;

    setState(prev => ({ ...prev, commentsLoading: true, commentsError: null }));

    try {
      console.log('[useHivePostData] Fetching comments data from Hive...');
      
      const thread = await fetchThread(author, permlink);
      avatarService.preloadAvatars(threadAuthors(thread)).catch(() => {});

      const toCommentData = (reply: ThreadReply, depth: number): HiveCommentData => ({
        author: reply.author,
        permlink: reply.permlink,
        body: reply.body,
        created: reply.created,
        voteCount: reply.net_votes,
        replyCount: reply.children,
        payout: reply.payout,
        avatarUrl:
          avatarService.getCachedAvatarUrl(reply.author) ||
          `https://images.hive.blog/u/${reply.author}/avatar/original`,
        hasUpvoted: hasUserVoted(reply.active_votes, userAtFetchTime),
        active_votes: reply.active_votes,
        json_metadata: reply.json_metadata,
        parent_author: reply.parent_author,
        parent_permlink: reply.parent_permlink,
        depth: reply.depth || depth,
        replies: reply.replies.map(child => toCommentData(child, depth + 1)),
      });

      // Sort comments by payout (desc) then created (asc) recursively
      const sortedTree = sortByPayoutRecursive(thread.map(reply => toCommentData(reply, 0)));

      setState(prev => ({
        ...prev,
        comments: sortedTree,
        commentsLoading: false,
        commentsError: null,
      }));
    } catch (error) {
      console.error('Error fetching comments:', error);
      setState(prev => ({
        ...prev,
        commentsLoading: false,
        commentsError: 'Failed to load comments',
      }));
    }
  }, [author, permlink, currentUsername]);

  // Refresh both post and comments
  const refreshAll = useCallback(async () => {
    await Promise.all([fetchPost(), fetchComments()]);
  }, [fetchPost, fetchComments]);

  // Clear error
  const clearError = useCallback(() => {
    setState(prev => ({ ...prev, error: null, commentsError: null }));
  }, []);

  // Update post optimistically
  const updatePost = useCallback((updates: Partial<HivePostData>) => {
    setState(prev => ({
      ...prev,
      post: prev.post ? { ...prev.post, ...updates } : null,
    }));
  }, []);

  // Update comment optimistically
  const updateComment = useCallback(
    (author: string, permlink: string, updates: Partial<HiveCommentData>) => {
      setState(prev => {
        const updateCommentInTree = (comments: HiveCommentData[]): HiveCommentData[] => {
          return comments.map(comment => {
            if (comment.author === author && comment.permlink === permlink) {
              return { ...comment, ...updates };
            }
            if (comment.replies) {
              return { ...comment, replies: updateCommentInTree(comment.replies) };
            }
            return comment;
          });
        };

        return {
          ...prev,
          comments: updateCommentInTree(prev.comments),
        };
      });
    },
    []
  );

  // Auto-fetch on component mount and when params change (wait for currentUsername like ConversationScreen)
  useEffect(() => {
    if (author && permlink && currentUsername) {
      fetchPost();
      fetchComments();
    }
  }, [author, permlink, currentUsername, fetchPost, fetchComments]);

  return {
    ...state,
    fetchPost,
    fetchComments,
    refreshAll,
    clearError,
    updatePost,
    updateComment,
  };
};
