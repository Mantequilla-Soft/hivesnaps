import React, { useEffect } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { FontAwesome } from '@expo/vector-icons';
import { BlogCard } from '../BlogCard';
import { useAccountPostList, type AccountPostKind } from '../../../hooks/useAccountPostList';
import { hasUserVoted } from '../../../utils/votes';
import type { createProfileScreenStyles } from '../../../styles/ProfileScreenStyles';

interface ProfilePostListProps {
    username: string;
    kind: AccountPostKind;
    currentUsername: string | null;
    colors: { textSecondary: string; button: string; buttonText: string; icon: string };
    styles: ReturnType<typeof createProfileScreenStyles>;
    onOpenPost: (author: string, permlink: string) => void;
    onAuthorPress: (username: string) => void;
}

/** The account's own blog posts, or the posts it reblogged; loads when first shown. */
export const ProfilePostList: React.FC<ProfilePostListProps> = ({
    username,
    kind,
    currentUsername,
    colors,
    styles,
    onOpenPost,
    onAuthorPress,
}) => {
    const { posts, loading, hasMore, error, loadMore, refresh } = useAccountPostList(username, kind);

    // First page when the tab is opened (or the profile / list changes).
    // loadMore is recreated for each account+kind, after the hook's reset.
    useEffect(() => {
        loadMore();
    }, [loadMore]);

    return (
        <View>
            {posts.length > 0 && (
                <TouchableOpacity
                    onPress={refresh}
                    disabled={loading}
                    style={styles.postListRefresh}
                    accessibilityRole="button"
                    accessibilityLabel={kind === 'posts' ? 'Refresh posts' : 'Refresh reblogs'}
                >
                    <FontAwesome name="refresh" size={13} color={colors.button} />
                    <Text style={styles.postListRefreshText}>Refresh</Text>
                </TouchableOpacity>
            )}
            {posts.map((post) => (
                <BlogCard
                    key={`${post.author}/${post.permlink}`}
                    post={post}
                    hasUpvoted={hasUserVoted(post.active_votes, currentUsername)}
                    onPress={() => onOpenPost(post.author, post.permlink)}
                    onAuthorPress={onAuthorPress}
                />
            ))}

            {loading ? (
                <ActivityIndicator style={styles.postListStatus} color={colors.icon} />
            ) : error ? (
                // Retry the page that failed, keeping the cursor (a reblogs list may
                // have walked several pages of own posts without listing any yet).
                <TouchableOpacity onPress={loadMore} style={styles.postListStatus} accessibilityRole="button">
                    <Text style={styles.postListMessage}>
                        {error} <Text style={styles.postListRetryText}>Retry</Text>
                    </Text>
                </TouchableOpacity>
            ) : posts.length === 0 && !hasMore ? (
                <View style={styles.postListStatus}>
                    <FontAwesome name={kind === 'posts' ? 'file-text-o' : 'share-square-o'} size={22} color={colors.textSecondary} />
                    <Text style={styles.postListMessage}>
                        {kind === 'posts' ? 'No blog posts yet.' : 'No reblogs yet.'}
                    </Text>
                </View>
            ) : hasMore ? (
                <TouchableOpacity
                    onPress={loadMore}
                    style={styles.postListMore}
                    accessibilityRole="button"
                >
                    <Text style={styles.postListMoreText}>
                        {posts.length === 0 ? 'Look further back' : 'Load more'}
                    </Text>
                </TouchableOpacity>
            ) : null}
        </View>
    );
};
