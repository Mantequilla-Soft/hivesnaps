import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SafeAreaView as SafeAreaViewSA } from 'react-native-safe-area-context';
import {
  View,
  Text,
  TouchableOpacity,
  useColorScheme,
  ScrollView,
  Linking,
  Alert,
  Pressable,
  StyleSheet,
  Switch,
} from 'react-native';
import { FontAwesome, Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { createProfileScreenStyles } from '../../styles/ProfileScreenStyles';
import { getTheme } from '../../constants/Colors';
import Snap from '../components/Snap';
import UpvoteModal from '../../components/UpvoteModal';
import { ActionButton } from '../components/profile/ActionButton';
import { StatItem } from '../components/profile/StatItem';
import { InfoRow } from '../components/profile/InfoRow';
import { SocialStatItem } from '../components/profile/SocialStatItem';
import FollowListModal from '../components/FollowListModal';
import { LoadingState } from '../components/profile/LoadingState';
import { ProfileHeader } from '../components/profile/ProfileHeader';
import { RewardsSection } from '../components/profile/RewardsSection';
import { VotingPowerSection } from '../components/profile/VotingPowerSection';
import { WalletSection } from '../components/profile/WalletSection';
import { PointsSection } from '../components/profile/PointsSection';
import { ProfileSnaps } from '../components/profile/ProfileSnaps';
import { ProfilePostList } from '../components/profile/ProfilePostList';
import { AccountBadges } from '../components/profile/AccountBadges';
import { ProfileInsights } from '../components/profile/ProfileInsights';
// ContentModal removed - now using ComposeScreen for edit

// Import custom hooks
import { useProfileData } from '../../hooks/useProfileData';
import { useFollowManagement } from '../../hooks/useFollowManagement';
import { useUserSnaps } from '../../hooks/useUserSnaps';
import { consumeProfileSaved } from '../../services/ProfileService';
import { getAppVersion } from '../../services/changelogService';
import { useShowWhatsNewOnUpdate, useUnseenWhatsNew } from '../../hooks/useWhatsNew';
import { useRewardsManagement } from '../../hooks/useRewardsManagement';
import { useAuth } from '../../store/context';
import { useUpvote } from '../../hooks/useUpvote';
import { useHiveData } from '../../hooks/useHiveData';
import { localAuthService } from '../../services/LocalAuthService';
import ContentFiltersEditor from '../components/ContentFiltersEditor';
// useEdit removed - now using ComposeScreen for edit

const ProfileScreen = () => {
  const colorScheme = useColorScheme() || 'light';
  const isDark = colorScheme === 'dark';
  const router = useRouter();
  const params = useLocalSearchParams();

  // Debug the params object
  console.log('ProfileScreen params:', params);
  console.log('ProfileScreen params.username:', params.username);
  console.log('ProfileScreen params type:', typeof params.username);

  // Get username from params. Hive usernames are always lowercase on-chain;
  // normalize defensively in case the caller passed mixed case.
  const username = (params.username as string | undefined)?.toLowerCase();

  // Use custom hooks
  const { currentUsername, logout: handleLogout, hasActiveKey, requireActiveKey } = useAuth();

  // Define isOwnProfile early to avoid undefined issues
  const isOwnProfile = currentUsername === username;

  // Snaps / Posts / Reblogs switch above the profile's content list. A list
  // loads the first time its tab is opened and then stays mounted (hidden
  // while another tab is shown), so switching back keeps its pages.
  const [contentTab, setContentTab] = useState<ProfileContentTab>('snaps');
  const [openedTabs, setOpenedTabs] = useState<ReadonlySet<ProfileContentTab>>(() => new Set(['snaps']));
  useEffect(() => {
    setContentTab('snaps');
    setOpenedTabs(new Set(['snaps']));
  }, [username]);
  const selectContentTab = (tab: ProfileContentTab): void => {
    setContentTab(tab);
    setOpenedTabs(prev => (prev.has(tab) ? prev : new Set(prev).add(tab)));
  };

  // Wallet is accessible only when an active key is stored AND device auth is available.
  // hasActiveKey alone isn't enough — if biometrics aren't set up the key can't be used.
  const [walletAccessible, setWalletAccessible] = useState(false);
  const [followListKind, setFollowListKind] = useState<'followers' | 'following' | null>(null);
  useEffect(() => {
    if (!isOwnProfile || !hasActiveKey) { setWalletAccessible(false); return; }
    let cancelled = false;
    localAuthService.isAvailable()
      .then((available) => { if (!cancelled) setWalletAccessible(available); })
      .catch(() => { if (!cancelled) setWalletAccessible(false); });
    return () => { cancelled = true; };
  }, [isOwnProfile, hasActiveKey]);
  const {
    profile,
    loading,
    globalProps,
    refetch: refetchProfile,
    refreshFollowCounts,
  } = useProfileData(username);

  // Follows made elsewhere (another profile's list, the feed) change these
  // counts, so re-read them when this screen comes back into focus. After
  // the profile was edited, re-read the whole profile once instead.
  const hasFocused = useRef(false);
  // refetchProfile is a new function every render; read it through a ref so
  // the focus effect doesn't re-run (and refetch) on every render.
  const refetchProfileRef = useRef(refetchProfile);
  refetchProfileRef.current = refetchProfile;
  useFocusEffect(
    useCallback(() => {
      if (username && consumeProfileSaved(username)) refetchProfileRef.current();
      else if (hasFocused.current) refreshFollowCounts();
      hasFocused.current = true;
    }, [username, refreshFollowCounts])
  );

  // "What's new" (own profile only): a "New" label until this version's notes
  // are seen (re-checked each time the screen is focused, e.g. back from the
  // notes), and the opt-in for showing them as a popup after updates (off by
  // default).
  const [focusCount, setFocusCount] = useState(0);
  useFocusEffect(useCallback(() => { setFocusCount(n => n + 1); }, []));
  const whatsNewUnseen = useUnseenWhatsNew(focusCount, isOwnProfile);
  const [showWhatsNewOnUpdate, toggleShowWhatsNewOnUpdate] = useShowWhatsNewOnUpdate(isOwnProfile);

  // Debug logging
  console.log('ProfileScreen Debug:', {
    username,
    currentUsername,
    isOwnProfile,
    profile,
    loading,
  });
  const { medianPrice, rewardFund } = useHiveData();
  const {
    isFollowing,
    isMuted,
    followLoading,
    muteLoading,
    handleFollow,
    handleUnfollow,
    handleMute,
    handleUnmute,
  } = useFollowManagement(currentUsername, username);
  const {
    userSnaps,
    snapsLoading,
    snapsError,
    snapsLoaded,
    displayedSnapsCount,
    loadMoreLoading,
    fetchUserSnaps,
    loadMoreSnaps,
    convertUserSnapToSnapProps,
    updateSnap,
  } = useUserSnaps(username);
  const { claimLoading, processing, handleClaimRewards } = useRewardsManagement(
    currentUsername,
    profile,
    isOwnProfile,
    refetchProfile
  );
  const {
    upvoteModalVisible,
    voteWeight,
    voteWeightLoading,
    upvoteLoading,
    upvoteSuccess,
    voteValue,
    openUpvoteModal,
    closeUpvoteModal,
    confirmUpvote,
    setVoteWeight,
  } = useUpvote(
    currentUsername,
    rewardFund,
    medianPrice,
    updateSnap
  );

  // Removed useEdit hook - now using ComposeScreen for edit

  // Initialize styles
  const styles = createProfileScreenStyles(isDark);

  // Colors for JSX elements from centralized theme
  const theme = getTheme(isDark ? 'dark' : 'light');
  const colors = {
    background: theme.background,
    text: theme.text,
    textSecondary: theme.textSecondary,
    bubble: theme.bubble,
    border: theme.border,
    icon: theme.icon,
    payout: theme.payout,
    button: theme.button,
    buttonText: theme.buttonText,
    buttonInactive: theme.buttonInactive,
    mutedButton: theme.mutedButton,
    followButton: theme.followButton,
    unfollowButton: theme.unfollowButton,
  };

  // Handle snap bubble press (navigate to conversation)
  const handleSnapPress = useCallback((snap: any) => {
    router.push({
      pathname: '/screens/ConversationScreen',
      params: {
        author: snap.author,
        permlink: snap.permlink,
      },
    });
  }, [router]);

  // Handle reply to profile snap bubble
  const handleSnapReply = useCallback((snap: any) => {
    router.push({
      pathname: '/screens/ConversationScreen',
      params: {
        author: snap.author,
        permlink: snap.permlink,
      },
    });
  }, [router]);

  // Handle edit press
  const handleEditPress = useCallback((snapData: {
    author: string;
    permlink: string;
    body: string;
  }) => {
    router.push({
      pathname: '/screens/ComposeScreen',
      params: {
        mode: 'edit',
        parentAuthor: snapData.author,
        parentPermlink: snapData.permlink,
        initialText: snapData.body
      }
    });
  }, [router]);

  // Handle resnap press
  const handleResnapPress = useCallback((author: string, permlink: string) => {
    const snapUrl = `https://hive.blog/@${author}/${permlink}`;
    router.push({
      pathname: '/screens/ComposeScreen',
      params: { resnapUrl: snapUrl },
    });
  }, [router]);

  const handleBack = () => {
    router.back();
  };

  if (!username) {
    return (
      <SafeAreaViewSA style={styles.safeArea}>
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>Error: No username provided</Text>
        </View>
      </SafeAreaViewSA>
    );
  }

  return (
    <SafeAreaViewSA style={styles.safeArea}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={handleBack} style={styles.backButton}>
          <FontAwesome name='arrow-left' size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Profile</Text>
        <View style={styles.headerSpacer} />
      </View>

      {loading ? (
        <LoadingState
          message="Loading profile..."
          iconColor={colors.icon}
          textColor={colors.text}
          iconSize={48}
        />
      ) : profile ? (
        <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
          {/* Profile Info Section */}
          <View style={styles.profileSection}>
            <ProfileHeader
              username={profile.username}
              avatarUrl={profile.avatarUrl}
              coverUrl={profile.coverUrl}
              displayName={profile.displayName}
              isOwnProfile={isOwnProfile}
              colors={colors}
              styles={styles}
              onEditProfilePress={() => router.push('/screens/EditProfileScreen')}
            />

            {/* PeakD-style account badges */}
            <AccountBadges username={profile.username} colors={colors} styles={styles} />

            {/* Follower/Following Counts */}
            <View style={styles.socialStats}>
              <SocialStatItem
                count={profile.followersCount || 0}
                label="Followers"
                textColor={colors.text}
                onPress={() => setFollowListKind('followers')}
              />
              <SocialStatItem
                count={profile.followingCount || 0}
                label="Following"
                textColor={colors.text}
                onPress={() => setFollowListKind('following')}
              />
            </View>
            {username && followListKind && (
              <FollowListModal
                visible
                username={username}
                kind={followListKind}
                total={
                  followListKind === 'followers'
                    ? profile.followersCount
                    : profile.followingCount
                }
                currentUsername={currentUsername}
                onFollowChange={refreshFollowCounts}
                onClose={() => setFollowListKind(null)}
              />
            )}

            {/* Action Buttons */}
            {!isOwnProfile && (
              <View style={styles.actionButtons}>
                {isFollowing ? (
                  <ActionButton
                    icon="user-times"
                    label={followLoading ? 'Unfollowing...' : 'Unfollow'}
                    onPress={handleUnfollow}
                    loading={followLoading}
                    backgroundColor={colors.unfollowButton}
                  />
                ) : (
                  <ActionButton
                    icon="user-plus"
                    label={followLoading ? 'Following...' : 'Follow'}
                    onPress={handleFollow}
                    loading={followLoading}
                    backgroundColor={colors.followButton}
                  />
                )}

                {isMuted ? (
                  <ActionButton
                    icon="volume-up"
                    label={muteLoading ? 'Unblocking...' : 'Unblock'}
                    onPress={handleUnmute}
                    loading={muteLoading}
                    backgroundColor={colors.buttonInactive}
                    textColor={colors.text}
                  />
                ) : (
                  <ActionButton
                    icon="volume-off"
                    label={muteLoading ? 'Blocking...' : 'Block'}
                    onPress={handleMute}
                    loading={muteLoading}
                    backgroundColor={colors.mutedButton}
                  />
                )}
              </View>
            )}

            {/* About Section */}
            {profile.about && (
              <View style={styles.aboutSection}>
                <Text style={[styles.aboutText, { color: colors.text }]}>
                  {profile.about}
                </Text>
              </View>
            )}

            {/* snapie.io insights: content profile and curation score */}
            <ProfileInsights username={profile.username} colors={colors} styles={styles} />

            {/* Stats Section */}
            <View
              style={[styles.statsSection, { backgroundColor: colors.bubble }]}
            >
              <StatItem
                label="Reputation"
                value={profile.reputation}
                textColor={colors.text}
                valueColor={colors.payout}
              />
              <StatItem
                label="Hive Power"
                value={`${profile.hivePower.toLocaleString()} HP`}
                textColor={colors.text}
                valueColor={colors.payout}
              />
              <StatItem
                label="HBD"
                value={`$${profile.hbd.toFixed(2)}`}
                textColor={colors.text}
                valueColor={colors.payout}
              />
            </View>

            {/* Unclaimed Rewards Section */}
            <RewardsSection
              isOwnProfile={isOwnProfile}
              profile={profile}
              globalProps={globalProps}
              claimLoading={claimLoading}
              processing={processing}
              colors={colors}
              styles={styles}
              handleClaimRewards={handleClaimRewards}
            />

            {/* Voting Power / Resource Credits — own profile only */}
            <VotingPowerSection
              isOwnProfile={isOwnProfile}
              username={profile.username}
              colors={colors}
            />

            {/* Snapie Points + Wallet — side by side when the wallet card is shown */}
            {isOwnProfile && walletAccessible ? (
              <View style={{ flexDirection: 'row', gap: 12, marginHorizontal: 16, marginBottom: 12 }}>
                <PointsSection
                  isOwnProfile={isOwnProfile}
                  profileUsername={profile.username}
                  viewerUsername={currentUsername}
                  colors={colors}
                  halfWidth
                />
                <WalletSection
                  isOwnProfile={isOwnProfile}
                  isWalletAccessible={walletAccessible}
                  hive={profile?.hive}
                  hbd={profile?.hbd}
                  hivePower={profile?.hivePower}
                  colors={colors}
                  halfWidth
                />
              </View>
            ) : (
              <>
                <PointsSection
                  isOwnProfile={isOwnProfile}
                  profileUsername={profile.username}
                  viewerUsername={currentUsername}
                  colors={colors}
                />
                <WalletSection
                  isOwnProfile={isOwnProfile}
                  isWalletAccessible={walletAccessible}
                  hive={profile?.hive}
                  hbd={profile?.hbd}
                  hivePower={profile?.hivePower}
                  colors={colors}
                />
              </>
            )}

            {/* Additional Info */}
            {(profile.location || profile.website) && (
              <View style={styles.additionalInfo}>
                {profile.location && (
                  <InfoRow
                    icon="map-marker"
                    text={profile.location}
                    iconColor={colors.icon}
                    textColor={colors.text}
                  />
                )}
                {profile.website && (
                  <InfoRow
                    icon="link"
                    text={profile.website}
                    iconColor={colors.icon}
                    textColor={colors.icon}
                    onPress={async (): Promise<void> => {
                      const website = profile.website?.trim();
                      if (!website) return;
                      const url = /^https?:\/\//i.test(website)
                        ? website
                        : `https://${website}`;
                      try {
                        const supported = await Linking.canOpenURL(url);
                        if (!supported) {
                          Alert.alert('Invalid link', 'This website cannot be opened.');
                          return;
                        }
                        await Linking.openURL(url);
                      } catch (err: unknown) {
                        Alert.alert('Link error', err instanceof Error ? err.message : 'Unable to open website');
                      }
                    }}
                  />
                )}
              </View>
            )}

            {/* Snaps / Posts / Reblogs switch */}
            <View style={[profileTabStyles.tabs, { borderColor: colors.border }]} accessibilityRole="tablist">
              {PROFILE_CONTENT_TABS.map(({ key: tab, label }) => {
                const selected = contentTab === tab;
                return (
                  <Pressable
                    key={tab}
                    onPress={() => selectContentTab(tab)}
                    style={[profileTabStyles.tab, selected && { borderBottomColor: colors.button }]}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                  >
                    <Text style={[profileTabStyles.tabText, { color: selected ? colors.text : colors.textSecondary }]}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={contentTab === 'snaps' ? undefined : profileTabStyles.hidden}>
              <ProfileSnaps
                snapsLoaded={snapsLoaded}
                snapsLoading={snapsLoading}
                snapsError={snapsError}
                userSnaps={userSnaps}
                displayedSnapsCount={displayedSnapsCount}
                loadMoreLoading={loadMoreLoading}
                currentUsername={currentUsername}
                colors={colors}
                styles={styles}
                fetchUserSnaps={fetchUserSnaps}
                loadMoreSnaps={loadMoreSnaps}
                convertUserSnapToSnapProps={convertUserSnapToSnapProps}
                openUpvoteModal={openUpvoteModal}
                handleSnapReply={handleSnapReply}
                handleSnapPress={handleSnapPress}
                handleEditPress={handleEditPress}
                onResnapPress={handleResnapPress}
              />
            </View>
            {username
              ? (['posts', 'reblogs'] as const).map(kind =>
                  openedTabs.has(kind) ? (
                    <View key={kind} style={contentTab === kind ? undefined : profileTabStyles.hidden}>
                      <ProfilePostList
                        username={username}
                        kind={kind}
                        currentUsername={currentUsername}
                        colors={colors}
                        onOpenPost={(author, permlink) =>
                          router.push({ pathname: '/screens/HivePostScreen', params: { author, permlink } })
                        }
                        onAuthorPress={u => router.push({ pathname: '/screens/ProfileScreen', params: { username: u } })}
                      />
                    </View>
                  ) : null
                )
              : null}

            {/* Account actions - Only show for own profile */}
            {isOwnProfile && (
              <View style={styles.logoutSection}>
                <ContentFiltersEditor colors={colors} />
                {/* Active key status badge + action */}
                <View style={styles.keyBadgeRow}>
                  <View style={[styles.keyBadge, { backgroundColor: hasActiveKey ? colors.followButton : colors.buttonInactive }]}>
                    <Ionicons name={hasActiveKey ? 'checkmark-circle' : 'lock-closed'} size={14} color={colors.buttonText} />
                    <Text style={styles.keyBadgeText}>
                      {hasActiveKey ? 'Full Access' : 'Posting Only'}
                    </Text>
                  </View>
                  {!hasActiveKey && (
                    <TouchableOpacity
                      onPress={() => requireActiveKey()}
                      accessibilityRole="button"
                      accessibilityLabel="Add active key"
                    >
                      <Text style={styles.addKeyText}>+ Add Active Key</Text>
                    </TouchableOpacity>
                  )}
                </View>

                <TouchableOpacity
                  style={profileTabStyles.whatsNewRow}
                  onPress={() => router.push('/screens/ChangelogScreen')}
                  accessibilityRole="button"
                  accessibilityLabel={`What’s new${whatsNewUnseen ? ', new notes for this version' : ''}, version ${getAppVersion()}`}
                >
                  <FontAwesome name='gift' size={16} color={colors.text} />
                  <View style={profileTabStyles.whatsNewLabel}>
                    <Text style={[profileTabStyles.whatsNewTitle, { color: colors.text }]}>What’s new</Text>
                    {whatsNewUnseen && (
                      <View style={[profileTabStyles.newBadge, { backgroundColor: colors.button }]}>
                        <Text style={[profileTabStyles.newBadgeText, { color: colors.buttonText }]}>New</Text>
                      </View>
                    )}
                  </View>
                  <Text style={[profileTabStyles.whatsNewVersion, { color: colors.textSecondary }]}>
                    Version {getAppVersion()}
                  </Text>
                  <FontAwesome name='chevron-right' size={12} color={colors.textSecondary} />
                </TouchableOpacity>
                <View style={profileTabStyles.whatsNewSetting}>
                  <Text style={[profileTabStyles.whatsNewSettingText, { color: colors.textSecondary }]}>
                    Show what’s new after updates
                  </Text>
                  <Switch
                    value={showWhatsNewOnUpdate}
                    onValueChange={toggleShowWhatsNewOnUpdate}
                    accessibilityLabel="Show what’s new after updates"
                    trackColor={{ true: colors.button, false: colors.border }}
                  />
                </View>

                <TouchableOpacity
                  style={profileTabStyles.whatsNewRow}
                  onPress={() => router.push('/screens/FeedbackScreen')}
                  accessibilityRole="button"
                >
                  <FontAwesome name='comment-o' size={16} color={colors.text} />
                  <Text style={[profileTabStyles.whatsNewText, { color: colors.text }]}>Send feedback</Text>
                  <FontAwesome name='chevron-right' size={12} color={colors.textSecondary} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.logoutButton, { marginBottom: 12 }]}
                  onPress={() => router.push('/screens/AccountSelectionScreen')}
                >
                  <FontAwesome name='exchange' size={18} color={colors.buttonText} />
                  <Text style={styles.logoutButtonText}>Switch Account</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.logoutButton, { backgroundColor: '#E74C3C' }]}
                  onPress={async () => {
                    await handleLogout();
                    router.replace('/');
                  }}
                >
                  <FontAwesome name='sign-out' size={18} color='#fff' />
                  <Text style={styles.logoutButtonText}>Log Out</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </ScrollView>
      ) : (
        <View style={styles.errorContainer}>
          <Text style={[styles.errorText, { color: colors.text }]}>
            Profile not found
          </Text>
        </View>
      )}

      {/* Upvote Modal */}
      <UpvoteModal
        visible={upvoteModalVisible}
        voteWeight={voteWeight}
        voteValue={voteValue}
        voteWeightLoading={voteWeightLoading}
        upvoteLoading={upvoteLoading}
        upvoteSuccess={upvoteSuccess}
        onClose={closeUpvoteModal}
        onConfirm={confirmUpvote}
        onVoteWeightChange={setVoteWeight}
        colors={colors}
      />

      {/* Edit Modal removed - now using ComposeScreen */}
    </SafeAreaViewSA>
  );
};

export default ProfileScreen;

export const options = { headerShown: false };

type ProfileContentTab = 'snaps' | 'posts' | 'reblogs';
const PROFILE_CONTENT_TABS: readonly { key: ProfileContentTab; label: string }[] = [
  { key: 'snaps', label: 'Snaps' },
  { key: 'posts', label: 'Posts' },
  { key: 'reblogs', label: 'Reblogs' },
];

const profileTabStyles = StyleSheet.create({
  whatsNewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 14,
    marginBottom: 8,
  },
  whatsNewText: { flex: 1, fontSize: 15, fontWeight: '600' },
  whatsNewLabel: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  whatsNewTitle: { fontSize: 15, fontWeight: '600' },
  newBadge: { borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1 },
  newBadgeText: { fontSize: 11, fontWeight: '700' },
  whatsNewSetting: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: -8,
    marginBottom: 8,
    paddingLeft: 26,
  },
  whatsNewSettingText: { flex: 1, fontSize: 13 },
  whatsNewVersion: { fontSize: 13 },
  hidden: { display: 'none' },
  tabs: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 12,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabText: { fontSize: 15, fontWeight: '600' },
});
