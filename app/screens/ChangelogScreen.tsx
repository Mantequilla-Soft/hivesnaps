import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FontAwesome } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTheme } from '../../hooks/useTheme';
import { getAppVersion, loadChangelog, setLastSeenVersion } from '../../services/changelogService';
import { entriesForApp, type ChangelogEntry } from '../../utils/changelog';
import { ChangelogEntries } from '../components/changelog/ChangelogEntries';
import { createChangelogScreenStyles } from '../../styles/ChangelogScreenStyles';

/** Every version's notes up to the installed one. */
const ChangelogScreen = (): React.JSX.Element => {
    const theme = useTheme();
    const styles = useMemo(() => createChangelogScreenStyles(theme.isDark), [theme.isDark]);
    const router = useRouter();
    const appVersion = getAppVersion();
    const [entries, setEntries] = useState<ChangelogEntry[] | null>(null);

    // Opening the notes counts as seeing them: clears the "New" label on Profile.
    useEffect(() => {
        void setLastSeenVersion(appVersion);
    }, [appVersion]);

    useEffect(() => {
        let cancelled = false;
        loadChangelog().then((all) => {
            if (!cancelled) setEntries(entriesForApp(all, appVersion));
        });
        return () => {
            cancelled = true;
        };
    }, [appVersion]);

    return (
        <SafeAreaView style={styles.container} edges={['top']}>
            <View style={styles.header}>
                <TouchableOpacity onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Go back">
                    <FontAwesome name="chevron-left" size={18} color={theme.text} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>What’s new</Text>
                <View style={styles.headerSpacer} />
            </View>
            {entries === null ? (
                <ActivityIndicator style={styles.status} color={theme.icon} />
            ) : (
                <ScrollView contentContainerStyle={styles.content}>
                    {entries.length > 0 ? (
                        <ChangelogEntries entries={entries} colors={theme} />
                    ) : (
                        <Text style={styles.empty}>No release notes yet.</Text>
                    )}
                    <Text style={styles.footer}>You’re on HiveSnaps {appVersion}.</Text>
                </ScrollView>
            )}
        </SafeAreaView>
    );
};

export default ChangelogScreen;

export const options = { headerShown: false };
