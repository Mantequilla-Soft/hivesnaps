import { StyleSheet } from 'react-native';
import { getTheme } from '../constants/Colors';

export const createPointsHistoryScreenStyles = (isDark: boolean) => {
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
    },
    headerTitle: { fontSize: 16, fontWeight: '700', color: theme.text },
    headerSpacer: { width: 18 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: theme.border,
      gap: 12,
    },
    iconWrap: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.bubble,
    },
    body: { flex: 1 },
    label: { fontSize: 15, color: theme.text },
    time: { fontSize: 12, marginTop: 2, color: theme.textSecondary },
    delta: { fontSize: 15, fontWeight: '700' },
    deltaPositive: { color: theme.success },
    deltaNegative: { color: theme.error },
    status: { marginTop: 40, alignItems: 'center', paddingHorizontal: 24 },
    message: { fontSize: 14, textAlign: 'center', padding: 24, color: theme.textSecondary },
    errorMessage: { color: theme.error },
    retryText: { color: theme.button, fontWeight: '600' },
    footer: { fontSize: 12, textAlign: 'center', paddingVertical: 16, color: theme.textSecondary },
  });
};
