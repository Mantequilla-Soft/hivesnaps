import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FontAwesome } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useContentFilter } from '@snapie/content-filter/react';
import { useTheme } from '../../hooks/useTheme';
import { useAuth, useMutedList } from '../../store/context';
import { useBlogFeed, type BlogFeedSort, type BlogPost } from '../../hooks/useBlogFeed';
import {
  communityAvatarUrl,
  fetchCommunity,
  formatMemberCount,
  isCommunityName,
  setCommunitySubscription,
  subscribeMembershipChanges,
  type Community,
} from '../../services/communityService';
import { contentFilterStore } from '../../services/contentFilter';
import { hasUserVoted } from '../../utils/votes';
import { createCommunitiesScreenStyles } from '../../styles/CommunitiesScreenStyles';
import { BlogCard } from '../components/BlogCard';
import { JoinCommunityButton } from '../components/communities/JoinCommunityButton';

type Styles = ReturnType<typeof createCommunitiesScreenStyles>;
type IconName = React.ComponentProps<typeof FontAwesome>['name'];

const SORTS: { key: BlogFeedSort; label: string; icon: IconName }[] = [
  { key: 'created', label: 'New', icon: 'clock-o' },
  { key: 'trending', label: 'Trending', icon: 'fire' },
  { key: 'hot', label: 'Hot', icon: 'bolt' },
];

/**
 * One community: who it is, a Join/Joined button, and its posts (New,
 * Trending, Hot) as blog cards. Opened from CommunitiesScreen with
 * `?name=hive-123456`.
 */
const CommunityScreen = (): React.JSX.Element => {
  const theme = useTheme();
  const styles = useMemo(() => createCommunitiesScreenStyles(theme.isDark), [theme.isDark]);
  const router = useRouter();
  const { name } = useLocalSearchParams<{ name: string }>();
  const { currentUsername } = useAuth();

  const [community, setCommunity] = useState<Community | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [joinPending, setJoinPending] = useState(false);
  const [sort, setSort] = useState<BlogFeedSort>('created');
  const requestRef = useRef(0);

  const valid = isCommunityName(name);

  const load = useCallback(async () => {
    if (!valid) {
      setLoading(false);
      setError('This community link isn’t valid.');
      return;
    }
    const request = ++requestRef.current;
    setLoading(true);
    setError(null);
    try {
      const result = await fetchCommunity(name, currentUsername);
      if (request !== requestRef.current) return;
      if (result) setCommunity(result);
      else setError('This community doesn’t exist.');
    } catch (err) {
      console.warn('[CommunityScreen] load failed:', err);
      if (request === requestRef.current) setError('Couldn’t load this community.');
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [valid, name, currentUsername]);

  useEffect(() => {
    void load();
  }, [load]);

  // Keep the button right when membership changes on another screen.
  useEffect(
    () =>
      subscribeMembershipChanges(change => {
        if (change.account !== currentUsername || change.community !== name) return;
        setCommunity(prev =>
          prev && prev.subscribed !== change.subscribed
            ? { ...prev, subscribed: change.subscribed, subscribers: Math.max(0, prev.subscribers + (change.subscribed ? 1 : -1)) }
            : prev
        );
      }),
    [currentUsername, name]
  );

  const toggleJoin = useCallback(async () => {
    if (!community || !currentUsername || joinPending) return;
    setJoinPending(true);
    try {
      await setCommunitySubscription(currentUsername, community, !community.subscribed);
    } catch (err) {
      console.warn('[CommunityScreen] join/leave failed:', err);
      Alert.alert(
        community.subscribed ? 'Couldn’t leave' : 'Couldn’t join',
        err instanceof Error && err.message ? err.message : 'Please try again.'
      );
    } finally {
      setJoinPending(false);
    }
  }, [community, currentUsername, joinPending]);

  const header = community ? (
    <CommunityHero
      community={community}
      styles={styles}
      spinnerColor={theme.icon}
      showJoin={!!currentUsername}
      joinPending={joinPending}
      onToggleJoin={toggleJoin}
      sort={sort}
      onSortChange={setSort}
    />
  ) : null;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Go back">
          <FontAwesome name="chevron-left" size={18} color={theme.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {community?.title ?? 'Community'}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      {loading && !community ? (
        <ActivityIndicator style={styles.status} color={theme.icon} />
      ) : !community ? (
        <TouchableOpacity onPress={load} style={styles.status} accessibilityRole="button" disabled={!valid}>
          <Text style={styles.message}>
            {error ?? 'Couldn’t load this community.'}
            {valid ? <Text style={styles.retryText}> Retry</Text> : null}
          </Text>
        </TouchableOpacity>
      ) : (
        // Remount per sort so a slow page from the previous sort can't land
        // in the new one.
        <CommunityFeed
          key={sort}
          tag={community.name}
          sort={sort}
          header={header}
          styles={styles}
          spinnerColor={theme.icon}
          currentUsername={currentUsername ?? null}
          onRefreshCommunity={load}
        />
      )}
    </SafeAreaView>
  );
};

interface HeroProps {
  community: Community;
  styles: Styles;
  spinnerColor: string;
  showJoin: boolean;
  joinPending: boolean;
  onToggleJoin: () => void;
  sort: BlogFeedSort;
  onSortChange: (sort: BlogFeedSort) => void;
}

const CommunityHero: React.FC<HeroProps> = ({
  community,
  styles,
  spinnerColor,
  showJoin,
  joinPending,
  onToggleJoin,
  sort,
  onSortChange,
}) => {
  const about = community.about || community.description;
  return (
    <View style={styles.hero}>
      <View style={styles.heroTop}>
        <ExpoImage source={{ uri: communityAvatarUrl(community.name) }} style={styles.heroAvatar} cachePolicy="memory-disk" />
        <View style={styles.heroBody}>
          <Text style={styles.heroTitle} numberOfLines={2}>{community.title}</Text>
          <Text style={styles.heroMeta}>
            {formatMemberCount(community.subscribers)} members
            {community.numAuthors > 0 ? ` · ${formatMemberCount(community.numAuthors)} active authors` : ''}
          </Text>
        </View>
        {showJoin && (
          <JoinCommunityButton
            joined={community.subscribed}
            pending={joinPending}
            onPress={onToggleJoin}
            styles={styles}
            spinnerColor={spinnerColor}
            communityTitle={community.title}
          />
        )}
      </View>
      {about ? <Text style={styles.heroAbout}>{about}</Text> : null}
      <View style={styles.sortRow} accessibilityRole="tablist">
        {SORTS.map(s => {
          const active = s.key === sort;
          return (
            <TouchableOpacity
              key={s.key}
              style={[styles.sortChip, active && styles.sortChipActive]}
              onPress={() => onSortChange(s.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <FontAwesome name={s.icon} size={14} color={active ? styles.sortChipTextActive.color : styles.sortChipText.color} />
              <Text style={[styles.sortChipText, active && styles.sortChipTextActive]}>{s.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

interface FeedProps {
  tag: string;
  sort: BlogFeedSort;
  header: React.ReactElement | null;
  styles: Styles;
  spinnerColor: string;
  currentUsername: string | null;
  onRefreshCommunity: () => Promise<void>;
}

const CommunityFeed: React.FC<FeedProps> = ({ tag, sort, header, styles, spinnerColor, currentUsername, onRefreshCommunity }) => {
  const router = useRouter();
  const { posts, loading, loadingMore, error, loadMoreError, fetchPosts, refresh, loadMore } = useBlogFeed({ tag, sort });
  const [refreshing, setRefreshing] = useState(false);
  // useBlogFeed starts with loading=false; without this the first frame of
  // every sort would flash "No posts here yet" before the fetch begins.
  const [fetchedOnce, setFetchedOnce] = useState(false);

  useEffect(() => {
    void fetchPosts().finally(() => setFetchedOnce(true));
  }, [fetchPosts]);

  // Same hide rule as the home feed: muted authors and content filters.
  const { mutedList } = useMutedList(currentUsername ?? '');
  const { filter: isFilteredOut } = useContentFilter(contentFilterStore);
  const visiblePosts = useMemo(
    () => posts.filter(p => !mutedList?.includes(p.author) && !isFilteredOut(p)),
    [posts, mutedList, isFilteredOut]
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([refresh(), onRefreshCommunity()]);
    } finally {
      setRefreshing(false);
    }
  }, [refresh, onRefreshCommunity]);

  const renderItem = useCallback(
    ({ item }: { item: BlogPost }) => (
      <BlogCard
        post={item}
        hasUpvoted={hasUserVoted(item.active_votes, currentUsername)}
        onPress={() => router.push({ pathname: '/screens/HivePostScreen', params: { author: item.author, permlink: item.permlink } })}
        onAuthorPress={u => router.push({ pathname: '/screens/ProfileScreen', params: { username: u } })}
      />
    ),
    [router, currentUsername]
  );

  return (
    <FlatList
      data={visiblePosts}
      keyExtractor={item => `${item.author}-${item.permlink}`}
      renderItem={renderItem}
      ListHeaderComponent={
        <>
          {header}
          <View style={styles.feedFirstCard} />
        </>
      }
      ListEmptyComponent={
        loading || !fetchedOnce ? (
          <ActivityIndicator style={styles.status} color={spinnerColor} />
        ) : error ? (
          <TouchableOpacity onPress={fetchPosts} accessibilityRole="button">
            <Text style={[styles.message, styles.errorMessage]}>
              Couldn’t load posts. <Text style={styles.retryText}>Retry</Text>
            </Text>
          </TouchableOpacity>
        ) : posts.length > 0 ? (
          <Text style={styles.message}>These posts are hidden by your mutes or content filters.</Text>
        ) : (
          <Text style={styles.message}>No posts here yet.</Text>
        )
      }
      ListFooterComponent={
        loadingMore ? (
          <View style={styles.footer}>
            <ActivityIndicator color={spinnerColor} />
          </View>
        ) : loadMoreError ? (
          <TouchableOpacity onPress={loadMore} accessibilityRole="button">
            <Text style={styles.message}>
              Couldn’t load more. <Text style={styles.retryText}>Retry</Text>
            </Text>
          </TouchableOpacity>
        ) : null
      }
      contentContainerStyle={styles.feedContent}
      onEndReached={loadMore}
      onEndReachedThreshold={0.3}
      refreshing={refreshing}
      onRefresh={handleRefresh}
    />
  );
};

export default CommunityScreen;

export const options = { headerShown: false };
