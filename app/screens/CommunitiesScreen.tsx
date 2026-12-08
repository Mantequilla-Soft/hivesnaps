import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FontAwesome } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../store/context';
import { useCommunities } from '../../hooks/useCommunities';
import type { Community, CommunitySubscription } from '../../services/communityService';
import { createCommunitiesScreenStyles } from '../../styles/CommunitiesScreenStyles';
import { CommunityRow } from '../components/communities/CommunityRow';

type Tab = 'joined' | 'explore';

/**
 * Browse Hive communities and join or leave them, like snapie.io's Explore.
 * "Joined" lists your communities; "Explore" ranks them by activity and
 * searches by name. Tapping one opens its feed (CommunityScreen).
 */
const CommunitiesScreen = (): React.JSX.Element => {
  const theme = useTheme();
  const styles = useMemo(() => createCommunitiesScreenStyles(theme.isDark), [theme.isDark]);
  const router = useRouter();
  const { currentUsername } = useAuth();
  const {
    communities,
    joined,
    query,
    setQuery,
    searching,
    listQuery,
    loading,
    loadingMore,
    stalled,
    refreshing,
    error,
    joinedLoading,
    joinedError,
    joinedReady,
    membershipKnown,
    pending,
    isJoined,
    toggleMembership,
    loadMore,
    refresh,
  } = useCommunities(currentUsername ?? null);

  // Pick the opening tab once, after the first Joined load: Joined for
  // someone who has joined something, else Explore. Joining from Explore
  // later must not yank the user over to Joined.
  const [tab, setTab] = useState<Tab>('explore');
  const tabDecidedRef = useRef(false);
  useEffect(() => {
    if (tabDecidedRef.current || !joinedReady) return;
    tabDecidedRef.current = true;
    if (joined.length > 0) setTab('joined');
  }, [joinedReady, joined.length]);

  const chooseTab = (next: Tab) => {
    tabDecidedRef.current = true;
    setTab(next);
  };

  const openCommunity = useCallback(
    (name: string) => router.push(`/screens/CommunityScreen?name=${encodeURIComponent(name)}` as Href),
    [router]
  );

  const handleToggle = useCallback(
    (community: { name: string; title: string }) => {
      toggleMembership(community).catch(err => {
        console.warn('[Communities] join/leave failed:', err);
        Alert.alert(
          isJoined(community.name) ? 'Couldn’t leave' : 'Couldn’t join',
          err instanceof Error && err.message ? err.message : 'Please try again.'
        );
      });
    },
    [toggleMembership, isJoined]
  );

  const showJoin = !!currentUsername;

  const renderExplore = useCallback(
    ({ item }: { item: Community }) => (
      <CommunityRow
        name={item.name}
        title={item.title}
        about={item.about}
        subscribers={item.subscribers}
        joined={isJoined(item.name)}
        pending={pending.has(item.name)}
        joinDisabled={!membershipKnown}
        showJoin={showJoin}
        onPress={() => openCommunity(item.name)}
        onToggleJoin={() => handleToggle(item)}
        styles={styles}
        spinnerColor={theme.icon}
      />
    ),
    [isJoined, pending, membershipKnown, showJoin, openCommunity, handleToggle, styles, theme.icon]
  );

  const renderJoined = useCallback(
    ({ item }: { item: CommunitySubscription }) => (
      <CommunityRow
        name={item.name}
        title={item.title}
        role={item.role}
        joined={isJoined(item.name)}
        pending={pending.has(item.name)}
        joinDisabled={!membershipKnown}
        showJoin={showJoin}
        onPress={() => openCommunity(item.name)}
        onToggleJoin={() => handleToggle(item)}
        styles={styles}
        spinnerColor={theme.icon}
      />
    ),
    [isJoined, pending, membershipKnown, showJoin, openCommunity, handleToggle, styles, theme.icon]
  );

  const refreshControl = (
    <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.icon} />
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Go back">
          <FontAwesome name="chevron-left" size={18} color={theme.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Communities</Text>
        <View style={styles.headerSpacer} />
      </View>

      {currentUsername ? (
        <View style={styles.tabs} accessibilityRole="tablist">
          {(['joined', 'explore'] as Tab[]).map(t => (
            <TouchableOpacity
              key={t}
              style={[styles.tab, tab === t && styles.tabActive]}
              onPress={() => chooseTab(t)}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === t }}
            >
              <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>
                {t === 'joined' ? 'Joined' : 'Explore'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {tab === 'joined' && currentUsername ? (
        joinedLoading && joined.length === 0 ? (
          <ActivityIndicator style={styles.status} color={theme.icon} />
        ) : (
          <FlatList
            data={joined}
            keyExtractor={item => item.name}
            renderItem={renderJoined}
            refreshControl={refreshControl}
            ListEmptyComponent={
              joinedError ? (
                <TouchableOpacity onPress={refresh} accessibilityRole="button">
                  <Text style={[styles.message, styles.errorMessage]}>
                    {joinedError} <Text style={styles.retryText}>Retry</Text>
                  </Text>
                </TouchableOpacity>
              ) : (
                <Text style={styles.message}>
                  You haven’t joined any communities yet. Find some on Explore.
                </Text>
              )
            }
          />
        )
      ) : (
        <>
          <View style={styles.searchWrap}>
            <FontAwesome name="search" size={14} color={theme.icon} />
            <TextInput
              style={styles.searchInput}
              value={query}
              onChangeText={setQuery}
              placeholder="Search communities"
              placeholderTextColor={theme.placeholderText}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              clearButtonMode="while-editing"
              accessibilityLabel="Search communities"
            />
          </View>
          {loading ? (
            <ActivityIndicator style={styles.status} color={theme.icon} />
          ) : error && communities.length === 0 ? (
            <TouchableOpacity onPress={refresh} style={styles.status} accessibilityRole="button">
              <Text style={styles.message}>
                {error} <Text style={styles.retryText}>Retry</Text>
              </Text>
            </TouchableOpacity>
          ) : (
            <FlatList
              data={communities}
              keyExtractor={item => item.name}
              renderItem={renderExplore}
              refreshControl={refreshControl}
              ListHeaderComponent={
                error ? (
                  <TouchableOpacity onPress={refresh} accessibilityRole="button">
                    <Text style={[styles.message, styles.errorMessage]}>
                      {error}
                      {listQuery.trim()
                        ? ` Showing results for “${listQuery.trim()}”.`
                        : query.trim()
                          ? ' Showing all communities.'
                          : ''}{' '}
                      <Text style={styles.retryText}>Retry</Text>
                    </Text>
                  </TouchableOpacity>
                ) : null
              }
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              onEndReached={loadMore}
              onEndReachedThreshold={0.4}
              ListEmptyComponent={
                searching ? (
                  <ActivityIndicator style={styles.status} color={theme.icon} />
                ) : stalled ? null : (
                  <Text style={styles.message}>
                    {query.trim() ? `No communities match “${query.trim()}”.` : 'No communities found.'}
                  </Text>
                )
              }
              ListFooterComponent={
                loadingMore ? (
                  <View style={styles.footer}>
                    <ActivityIndicator color={theme.icon} />
                  </View>
                ) : stalled ? (
                  // The last page was all hidden communities, so scrolling
                  // won't page again on its own.
                  <TouchableOpacity onPress={loadMore} accessibilityRole="button">
                    <Text style={styles.message}>
                      <Text style={styles.retryText}>Load more communities</Text>
                    </Text>
                  </TouchableOpacity>
                ) : null
              }
            />
          )}
        </>
      )}
    </SafeAreaView>
  );
};

export default CommunitiesScreen;

export const options = { headerShown: false };
