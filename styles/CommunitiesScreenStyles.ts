import { StyleSheet } from 'react-native';
import { getTheme } from '../constants/Colors';

/**
 * Shared by CommunitiesScreen (the list) and CommunityScreen (one
 * community's page): header, rows, join button and status messages.
 */
export const createCommunitiesScreenStyles = (isDark: boolean) => {
  const theme = getTheme(isDark ? 'dark' : 'light');

  return StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: theme.border,
      gap: 12,
    },
    headerTitle: { flex: 1, fontSize: 16, fontWeight: '700', color: theme.text, textAlign: 'center' },
    headerSpacer: { width: 18 },

    // Joined / Explore tabs
    tabs: {
      flexDirection: 'row',
      borderBottomWidth: 1,
      borderBottomColor: theme.border,
    },
    tab: { flex: 1, alignItems: 'center', paddingVertical: 12 },
    tabActive: { borderBottomWidth: 2, borderBottomColor: theme.button },
    tabText: { fontSize: 15, fontWeight: '600', color: theme.textSecondary },
    tabTextActive: { color: theme.text },

    searchWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      margin: 12,
      paddingHorizontal: 12,
      borderRadius: 20,
      backgroundColor: theme.bubble,
      gap: 8,
    },
    searchInput: { flex: 1, paddingVertical: 9, fontSize: 15, color: theme.text },

    // Community row
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: theme.border,
      gap: 12,
    },
    avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: theme.bubble },
    rowBody: { flex: 1 },
    rowTitle: { fontSize: 15, fontWeight: '700', color: theme.text },
    rowAbout: { fontSize: 13, marginTop: 2, color: theme.textSecondary },
    rowMeta: { fontSize: 12, marginTop: 4, color: theme.textSecondary },

    // Join / Joined
    joinButton: {
      minWidth: 76,
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 16,
      backgroundColor: theme.button,
      borderWidth: 1,
      borderColor: theme.button,
    },
    joinedButton: { backgroundColor: 'transparent', borderColor: theme.border },
    joinText: { fontSize: 14, fontWeight: '700', color: theme.buttonText },
    joinedText: { color: theme.text },
    joinButtonDisabled: { opacity: 0.5 },

    // Community page header
    hero: { padding: 16, borderBottomWidth: 1, borderBottomColor: theme.border },
    heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    heroAvatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: theme.bubble },
    heroBody: { flex: 1 },
    heroTitle: { fontSize: 20, fontWeight: '800', color: theme.text },
    heroMeta: { fontSize: 13, marginTop: 4, color: theme.textSecondary },
    heroAbout: { fontSize: 15, marginTop: 12, lineHeight: 21, color: theme.text },
    sortRow: { flexDirection: 'row', gap: 8, marginTop: 16 },
    sortChip: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 16,
      backgroundColor: theme.buttonInactive,
      gap: 6,
    },
    sortChipActive: { backgroundColor: theme.button },
    sortChipText: { fontSize: 14, fontWeight: '600', color: theme.text },
    sortChipTextActive: { color: theme.buttonText },
    feedContent: { paddingBottom: 40 },
    feedFirstCard: { height: 12 },

    status: { marginTop: 40, alignItems: 'center', paddingHorizontal: 24 },
    message: { fontSize: 14, textAlign: 'center', padding: 24, color: theme.textSecondary },
    errorMessage: { color: theme.error },
    retryText: { color: theme.button, fontWeight: '600' },
    footer: { paddingVertical: 20, alignItems: 'center' },
  });
};
