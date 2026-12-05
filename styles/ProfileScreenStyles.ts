import { StyleSheet } from 'react-native';
import { Theme, getTheme, palette } from '../constants/Colors';

/**
 * ProfileScreen Styles
 * 
 * Uses centralized theme colors from constants/Colors.ts
 * Pass isDark to get the appropriate themed styles.
 */

interface ProfileScreenColors extends Theme {
  // Extended colors derived from base theme
  safeAreaBackground: string;
  headerBorderColor: string;
  defaultAvatarBackground: string;
  editAvatarTextColor: string;
  socialStatNumberColor: string;
  socialStatLabelColor: string;
  displayNameColor: string;
  aboutTextColor: string;
  statsSectionBackground: string;
  statLabelColor: string;
  statValueColor: string;
  unclaimedSectionBackground: string;
  unclaimedSectionBorderColor: string;
  unclaimedTitleColor: string;
  unclaimedTextColor: string;
  claimButtonBackground: string;
  infoTextColor: string;
  infoTextIconColor: string;
  snapsSectionTitleColor: string;
  loadSnapsButtonBackground: string;
  loadSnapsButtonTextColor: string;
  snapsErrorTextColor: string;
  retryButtonBackground: string;
  retryButtonTextColor: string;
  snapsEmptyTextColor: string;
  loadMoreButtonBackground: string;
  loadMoreButtonTextColor: string;
  logoutButtonBackground: string;
  errorTextColor: string;
  insightCardBackground: string;
  insightCardBorderColor: string;
  insightHeadingColor: string;
  insightPillBackground: string;
  insightPillBorderColor: string;
  insightMutedTextColor: string;
  insightTrackColor: string;
}

export const createProfileScreenStyles = (isDark: boolean) => {
  const theme = getTheme(isDark ? 'dark' : 'light');

  // Create extended colors object with all the specific color mappings
  const extendedColors: ProfileScreenColors = {
    ...theme,
    // Additional colors for styles - derived from base theme
    safeAreaBackground: theme.background,
    headerBorderColor: theme.border,
    defaultAvatarBackground: theme.bubble,
    editAvatarTextColor: theme.icon,
    socialStatNumberColor: theme.text,
    socialStatLabelColor: theme.text,
    displayNameColor: theme.text,
    aboutTextColor: theme.text,
    statsSectionBackground: theme.bubble,
    statLabelColor: theme.text,
    statValueColor: theme.payout,
    unclaimedSectionBackground: theme.bubble,
    unclaimedSectionBorderColor: theme.border,
    unclaimedTitleColor: theme.text,
    unclaimedTextColor: theme.payout,
    claimButtonBackground: theme.icon,
    infoTextColor: theme.text,
    infoTextIconColor: theme.icon,
    snapsSectionTitleColor: theme.text,
    loadSnapsButtonBackground: theme.button,
    loadSnapsButtonTextColor: theme.buttonText,
    snapsErrorTextColor: theme.text,
    retryButtonBackground: theme.button,
    retryButtonTextColor: theme.buttonText,
    snapsEmptyTextColor: theme.text,
    loadMoreButtonBackground: theme.buttonInactive,
    loadMoreButtonTextColor: theme.text,
    logoutButtonBackground: theme.mutedButton,
    errorTextColor: theme.text,
    insightCardBackground: theme.bubble,
    insightCardBorderColor: theme.border,
    insightHeadingColor: theme.textSecondary,
    insightPillBackground: `${theme.button}18`,
    insightPillBorderColor: `${theme.button}55`,
    insightMutedTextColor: theme.textSecondary,
    insightTrackColor: theme.border,
  };

  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: extendedColors.safeAreaBackground,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 16,
      borderBottomWidth: 1,
      borderBottomColor: extendedColors.headerBorderColor,
    },
    backButton: {
      padding: 8,
      marginRight: 8,
    },
    headerTitle: {
      fontSize: 18,
      fontWeight: 'bold',
      flex: 1,
      textAlign: 'center',
      color: extendedColors.text,
    },
    headerSpacer: {
      width: 36, // Same width as back button to center title
    },
    content: {
      flex: 1,
    },
    profileSection: {
      padding: 24,
      alignItems: 'center',
    },
    username: {
      fontSize: 24,
      fontWeight: 'bold',
      marginBottom: 20,
      textAlign: 'center',
      color: extendedColors.text,
    },
    coverBanner: {
      alignSelf: 'stretch',
      height: 140,
      borderRadius: 12,
      overflow: 'hidden',
    },
    coverImage: {
      ...StyleSheet.absoluteFillObject,
    },
    avatarContainer: {
      marginBottom: 16,
    },
    // Pulls the avatar up so it sits over the cover's bottom edge, with a
    // ring in the page background separating the two.
    avatarOverCover: {
      marginTop: -64,
      borderWidth: 4,
      borderRadius: 64,
    },
    largeAvatar: {
      width: 120,
      height: 120,
      borderRadius: 60,
    },
    defaultAvatar: {
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: extendedColors.defaultAvatarBackground,
    },
    editAvatarButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 8,
      paddingHorizontal: 16,
      marginTop: 8,
      marginBottom: 16,
    },
    editAvatarText: {
      fontSize: 14,
      fontWeight: '500',
      marginLeft: 6,
      color: extendedColors.editAvatarTextColor,
    },
    displayName: {
      fontSize: 18,
      fontWeight: '600',
      marginBottom: 16,
      textAlign: 'center',
      color: extendedColors.displayNameColor,
    },
    // PeakD-style account badges (AccountBadges)
    badgeRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: 8,
      marginTop: 8,
      marginBottom: 8,
      paddingHorizontal: 16,
    },
    badge: {
      width: 36,
      height: 36,
      borderRadius: 18,
      borderWidth: 1,
      overflow: 'hidden',
      borderColor: extendedColors.border,
    },
    badgeIcon: { width: '100%', height: '100%' },
    badgeBackdrop: {
      flex: 1,
      backgroundColor: palette.overlayMedium,
      justifyContent: 'center',
      padding: 32,
    },
    badgeCard: {
      borderRadius: 16,
      borderWidth: StyleSheet.hairlineWidth,
      padding: 20,
      alignItems: 'center',
      backgroundColor: extendedColors.background,
      borderColor: extendedColors.border,
    },
    badgeClose: { position: 'absolute', top: 12, right: 12, padding: 4, zIndex: 1 },
    badgeCardIcon: { width: 72, height: 72, borderRadius: 36, marginBottom: 12 },
    badgeName: { fontSize: 17, fontWeight: '700', textAlign: 'center', color: extendedColors.text },
    badgeAbout: {
      fontSize: 14,
      lineHeight: 20,
      textAlign: 'center',
      marginTop: 8,
      color: extendedColors.textSecondary,
    },
    badgeLink: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: 16,
      paddingHorizontal: 18,
      paddingVertical: 10,
      borderRadius: 20,
      backgroundColor: extendedColors.button,
    },
    badgeLinkText: { fontSize: 14, fontWeight: '700', color: extendedColors.buttonText },
    socialStats: {
      flexDirection: 'row',
      justifyContent: 'center',
      gap: 40,
      marginBottom: 20,
    },
    socialStatItem: {
      alignItems: 'center',
    },
    socialStatNumber: {
      fontSize: 18,
      fontWeight: 'bold',
      marginBottom: 4,
      color: extendedColors.socialStatNumberColor,
    },
    socialStatLabel: {
      fontSize: 14,
      fontWeight: '500',
      opacity: 0.7,
      color: extendedColors.socialStatLabelColor,
    },
    actionButtons: {
      flexDirection: 'row',
      gap: 12,
      marginBottom: 20,
    },
    actionButton: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 20,
      paddingVertical: 10,
      borderRadius: 20,
      gap: 8,
    },
    buttonText: {
      color: extendedColors.buttonText,
      fontWeight: 'bold',
      fontSize: 14,
    },
    aboutSection: {
      marginBottom: 20,
      width: '100%',
    },
    aboutText: {
      fontSize: 15,
      lineHeight: 20,
      textAlign: 'center',
      color: extendedColors.aboutTextColor,
    },
    statsSection: {
      width: '100%',
      borderRadius: 12,
      padding: 20,
      marginBottom: 20,
      backgroundColor: extendedColors.statsSectionBackground,
    },
    statItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 12,
    },
    statLabel: {
      fontSize: 16,
      fontWeight: '500',
      color: extendedColors.statLabelColor,
    },
    statValue: {
      fontSize: 16,
      fontWeight: 'bold',
      color: extendedColors.statValueColor,
    },
    additionalInfo: {
      width: '100%',
      gap: 12,
    },
    infoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    infoText: {
      fontSize: 15,
      color: extendedColors.infoTextColor,
    },
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    loadingText: {
      fontSize: 16,
      color: extendedColors.text,
    },
    errorContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    errorText: {
      fontSize: 16,
      color: extendedColors.errorTextColor,
    },
    unclaimedSection: {
      width: '100%',
      borderRadius: 12,
      padding: 20,
      marginBottom: 20,
      borderWidth: 1,
      borderColor: extendedColors.unclaimedSectionBorderColor,
      backgroundColor: extendedColors.unclaimedSectionBackground,
    },
    unclaimedTitle: {
      fontSize: 18,
      fontWeight: 'bold',
      textAlign: 'center',
      marginBottom: 12,
      color: extendedColors.unclaimedTitleColor,
    },
    unclaimedRewards: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 16,
      marginBottom: 16,
    },
    unclaimedText: {
      fontSize: 16,
      fontWeight: 'bold',
      color: extendedColors.unclaimedTextColor,
    },
    claimButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 24,
      paddingVertical: 12,
      borderRadius: 25,
      gap: 8,
      backgroundColor: extendedColors.claimButtonBackground,
    },
    claimButtonText: {
      color: extendedColors.buttonText,
      fontWeight: 'bold',
      fontSize: 16,
    },
    keyBadgeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      width: '100%',
      marginBottom: 12,
    },
    keyBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 20,
    },
    keyBadgeText: {
      fontSize: 13,
      fontWeight: '600',
      color: extendedColors.buttonText,
    },
    addKeyText: {
      fontSize: 13,
      fontWeight: '600',
      color: extendedColors.button,
    },
    // Snaps / Posts / Reblogs tabs
    contentTabs: {
      flexDirection: 'row',
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: extendedColors.border,
      marginHorizontal: 16,
      marginTop: 8,
      marginBottom: 12,
    },
    contentTab: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 10,
      borderBottomWidth: 2,
      borderBottomColor: 'transparent',
    },
    contentTabSelected: { borderBottomColor: extendedColors.button },
    contentTabText: { fontSize: 15, fontWeight: '600', color: extendedColors.textSecondary },
    contentTabTextSelected: { color: extendedColors.text },
    hidden: { display: 'none' },
    // Posts / Reblogs list (ProfilePostList)
    postListRefresh: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-end',
      gap: 6,
      paddingVertical: 8,
      paddingHorizontal: 4,
    },
    postListRefreshText: { fontSize: 13, fontWeight: '600', color: extendedColors.button },
    postListStatus: { alignItems: 'center', paddingVertical: 20, gap: 8 },
    postListMessage: { fontSize: 14, textAlign: 'center', color: extendedColors.textSecondary },
    postListRetryText: { color: extendedColors.button, fontWeight: '600' },
    postListMore: {
      alignSelf: 'center',
      borderRadius: 20,
      paddingHorizontal: 18,
      paddingVertical: 9,
      marginVertical: 12,
      backgroundColor: extendedColors.button,
    },
    postListMoreText: { fontSize: 14, fontWeight: '600', color: extendedColors.buttonText },
    // What's new / Send feedback rows
    whatsNewRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 14,
      marginBottom: 8,
    },
    whatsNewText: { flex: 1, fontSize: 15, fontWeight: '600', color: extendedColors.text },
    whatsNewLabel: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
    whatsNewTitle: { fontSize: 15, fontWeight: '600', color: extendedColors.text },
    newBadge: { borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1, backgroundColor: extendedColors.button },
    newBadgeText: { fontSize: 11, fontWeight: '700', color: extendedColors.buttonText },
    whatsNewSetting: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: -8,
      marginBottom: 8,
      paddingLeft: 26,
    },
    whatsNewSettingText: { flex: 1, fontSize: 13, color: extendedColors.textSecondary },
    whatsNewVersion: { fontSize: 13, color: extendedColors.textSecondary },
    logoutSection: {
      width: '100%',
      marginTop: 20,
      marginBottom: 20,
      alignItems: 'center',
    },
    logoutButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 24,
      paddingVertical: 12,
      borderRadius: 25,
      gap: 8,
      width: '100%',
      backgroundColor: extendedColors.logoutButtonBackground,
    },
    logoutButtonText: {
      color: extendedColors.buttonText,
      fontWeight: 'bold',
      fontSize: 16,
    },
    // Snaps section styles
    snapsSection: {
      width: '100%',
      marginTop: 20,
    },
    snapsSectionTitle: {
      fontSize: 20,
      fontWeight: 'bold',
      marginBottom: 16,
      textAlign: 'center',
      color: extendedColors.snapsSectionTitleColor,
    },
    snapsSectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 16,
      position: 'relative',
    },
    refreshButton: {
      position: 'absolute',
      right: 0,
      padding: 8,
    },
    snapsLoadingContainer: {
      alignItems: 'center',
      padding: 40,
    },
    snapsLoadingText: {
      marginTop: 8,
      fontSize: 14,
      color: extendedColors.text,
    },
    snapsErrorContainer: {
      alignItems: 'center',
      padding: 40,
    },
    snapsErrorText: {
      marginTop: 8,
      fontSize: 14,
      textAlign: 'center',
      color: extendedColors.snapsErrorTextColor,
    },
    snapsEmptyContainer: {
      alignItems: 'center',
      padding: 40,
    },
    snapsEmptyText: {
      marginTop: 12,
      fontSize: 16,
      textAlign: 'center',
      color: extendedColors.snapsEmptyTextColor,
    },
    // Vertical feed styles (replacing horizontal bubble styles)
    verticalFeedContainer: {
      marginTop: 16,
    },
    // Load More button styles
    loadMoreButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 20,
      paddingVertical: 12,
      borderRadius: 25,
      gap: 8,
      marginTop: 16,
      marginBottom: 8,
      backgroundColor: extendedColors.loadMoreButtonBackground,
    },
    loadMoreButtonText: {
      fontSize: 14,
      fontWeight: '600',
      color: extendedColors.loadMoreButtonTextColor,
    },
    // Load snaps button styles
    loadSnapsButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 20,
      paddingVertical: 12,
      borderRadius: 25,
      gap: 8,
      marginBottom: 20,
      backgroundColor: extendedColors.loadSnapsButtonBackground,
    },
    loadSnapsButtonText: {
      fontSize: 16,
      fontWeight: 'bold',
      color: extendedColors.loadSnapsButtonTextColor,
    },
    retryButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 16,
      paddingVertical: 8,
      borderRadius: 20,
      marginTop: 12,
      backgroundColor: extendedColors.retryButtonBackground,
    },
    retryButtonText: {
      fontSize: 14,
      fontWeight: 'bold',
      color: extendedColors.retryButtonTextColor,
    },
    // Profile insights (content profile + curation score cards)
    insightsWrap: { width: '100%', gap: 10, marginBottom: 16 },
    insightCard: {
      borderWidth: 1,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      backgroundColor: extendedColors.insightCardBackground,
      borderColor: extendedColors.insightCardBorderColor,
    },
    insightCurationCard: { paddingVertical: 0 },
    insightHeading: {
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 1,
      marginBottom: 10,
      color: extendedColors.insightHeadingColor,
    },
    insightHeadingInline: { marginBottom: 0 },
    insightPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
    insightPill: {
      borderWidth: 1,
      borderRadius: 14,
      paddingHorizontal: 10,
      paddingVertical: 4,
      backgroundColor: extendedColors.insightPillBackground,
      borderColor: extendedColors.insightPillBorderColor,
    },
    insightPillText: { fontSize: 13, color: extendedColors.text },
    insightFacts: { fontSize: 12, lineHeight: 18, color: extendedColors.insightMutedTextColor },
    insightCurationHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12 },
    insightChip: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
    insightChipText: { fontSize: 12, fontWeight: '700' },
    insightSpacer: { flex: 1 },
    insightDetails: { paddingBottom: 12, gap: 10 },
    insightSubScore: { gap: 4 },
    insightSubScoreRow: { flexDirection: 'row', justifyContent: 'space-between' },
    insightSubScoreLabel: { fontSize: 12, color: extendedColors.insightMutedTextColor },
    insightSubScoreValue: { fontSize: 12, fontWeight: '700', color: extendedColors.text },
    insightTrack: {
      height: 6,
      borderRadius: 3,
      overflow: 'hidden',
      backgroundColor: extendedColors.insightTrackColor,
    },
    insightFill: { height: 6, borderRadius: 3 },
    insightMetrics: { flexDirection: 'row', justifyContent: 'space-around', marginTop: 4 },
    insightMetric: { alignItems: 'center' },
    insightMetricValue: { fontSize: 15, fontWeight: '700', color: extendedColors.text },
    insightMetricLabel: { fontSize: 11, color: extendedColors.insightMutedTextColor },
    insightLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
    insightLinkText: { fontSize: 13, fontWeight: '600', color: extendedColors.button },
  });
};
