import { StyleSheet } from 'react-native';
import { getTheme } from '../constants/Colors';

export const createChangelogScreenStyles = (isDark: boolean) => {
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
        status: { marginTop: 40 },
        content: { padding: 16, paddingBottom: 40 },
        empty: { fontSize: 14, textAlign: 'center', marginTop: 24, color: theme.textSecondary },
        footer: { fontSize: 12, textAlign: 'center', marginTop: 8, color: theme.textSecondary },
    });
};
