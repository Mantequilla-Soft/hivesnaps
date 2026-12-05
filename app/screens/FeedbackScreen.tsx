import React, { useMemo } from 'react';
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    Pressable,
    ScrollView,
    ActivityIndicator,
    KeyboardAvoidingView,
    Platform,
    Linking,
    Alert,
} from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FontAwesome } from '@expo/vector-icons';
import { useNavigation, useRouter } from 'expo-router';
import { usePreventRemove } from '@react-navigation/native';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../store/context';
import { useFeedbackForm } from '../../hooks/useFeedbackForm';
import { createFeedbackScreenStyles } from '../../styles/FeedbackScreenStyles';
import { FEEDBACK_MESSAGE_MAX, FEEDBACK_TITLE_MAX, type FeedbackCategory } from '../../services/feedbackService';

const CATEGORIES: { key: FeedbackCategory; label: string; icon: React.ComponentProps<typeof FontAwesome>['name'] }[] = [
    { key: 'bug', label: 'Bug', icon: 'bug' },
    { key: 'idea', label: 'Idea', icon: 'lightbulb-o' },
    { key: 'other', label: 'Other', icon: 'comment-o' },
];

/**
 * Send feedback (snapie.io's FeedbackModal): a bug, idea or anything else,
 * with an optional screenshot. It becomes a GitHub issue the team reads.
 */
const FeedbackScreen = (): React.JSX.Element => {
    const theme = useTheme();
    const styles = useMemo(() => createFeedbackScreenStyles(theme.isDark), [theme.isDark]);
    const router = useRouter();
    const navigation = useNavigation();
    const { currentUsername } = useAuth();
    const form = useFeedbackForm(currentUsername ?? null);
    const { category, setCategory, title, setTitle, body, setBody, screenshot, stage, error, sent, busy, dirty, canSend } = form;

    // Any way of leaving (Cancel, Android Back, the iOS swipe) asks before
    // throwing away an unsent note, and waits while one is being sent.
    usePreventRemove(!sent && (dirty || busy), ({ data }) => {
        if (busy) return;
        Alert.alert('Discard feedback?', 'Your note hasn’t been sent.', [
            { text: 'Keep writing', style: 'cancel' },
            { text: 'Discard', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
        ]);
    });

    const attach = async (): Promise<void> => {
        const result = await form.attach();
        if (!result.ok && result.problem) Alert.alert('Can’t attach that image', result.problem);
    };

    const close = (): void => {
        if (!busy) router.back();
    };

    const stageLabel = stage === 'uploading' ? 'Uploading screenshot…' : stage === 'sending' ? 'Sending…' : null;

    return (
        <SafeAreaView style={styles.container}>
            <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
                <View style={styles.header}>
                    <TouchableOpacity onPress={close} style={styles.headerButton} accessibilityRole="button" disabled={busy}>
                        <Text style={styles.headerButtonText}>{sent ? 'Done' : 'Cancel'}</Text>
                    </TouchableOpacity>
                    <Text style={styles.title}>Send feedback</Text>
                    {sent ? (
                        <View style={styles.headerButton} />
                    ) : (
                        <TouchableOpacity
                            onPress={form.send}
                            disabled={!canSend}
                            style={[
                                styles.sendButton,
                                !canSend && styles.sendButtonDisabled,
                            ]}
                            accessibilityRole="button"
                            accessibilityLabel="Send feedback"
                        >
                            {busy ? (
                                <ActivityIndicator size="small" color={theme.buttonText} />
                            ) : (
                                <Text style={styles.sendText}>Send</Text>
                            )}
                        </TouchableOpacity>
                    )}
                </View>

                {sent ? (
                    <View style={styles.sent}>
                        <FontAwesome name="check-circle" size={48} color={theme.success} />
                        <Text style={styles.sentTitle}>Thanks! We got it.</Text>
                        <Text style={styles.sentText}>
                            Your note is now an issue the team reads. You can follow it on GitHub.
                        </Text>
                        {sent.issueUrl ? (
                            <TouchableOpacity
                                onPress={() => Linking.openURL(sent.issueUrl!).catch(() => {})}
                                style={styles.linkButton}
                                accessibilityRole="link"
                            >
                                <Text style={styles.linkText}>View on GitHub</Text>
                                <FontAwesome name="external-link" size={12} color={theme.button} />
                            </TouchableOpacity>
                        ) : null}
                    </View>
                ) : (
                    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
                        <View style={styles.categories}>
                            {CATEGORIES.map((c) => {
                                const selected = c.key === category;
                                return (
                                    <Pressable
                                        key={c.key}
                                        onPress={() => setCategory(c.key)}
                                        disabled={busy}
                                        style={[
                                            styles.category,
                                            selected && styles.categorySelected,
                                        ]}
                                        accessibilityRole="button"
                                        accessibilityState={{ selected }}
                                    >
                                        <FontAwesome name={c.icon} size={14} color={selected ? theme.buttonText : theme.icon} />
                                        <Text style={[styles.categoryText, selected && styles.categoryTextSelected]}>{c.label}</Text>
                                    </Pressable>
                                );
                            })}
                        </View>

                        <TextInput
                            style={styles.input}
                            value={title}
                            onChangeText={setTitle}
                            placeholder={category === 'bug' ? 'What went wrong?' : category === 'idea' ? 'Your idea in a few words' : 'Title'}
                            placeholderTextColor={theme.placeholderText}
                            maxLength={FEEDBACK_TITLE_MAX}
                            editable={!busy}
                            accessibilityLabel="Title"
                        />
                        <TextInput
                            style={[styles.input, styles.message]}
                            value={body}
                            onChangeText={setBody}
                            placeholder={
                                category === 'bug'
                                    ? 'What did you do, what happened, and what did you expect?'
                                    : 'Tell us more'
                            }
                            placeholderTextColor={theme.placeholderText}
                            maxLength={FEEDBACK_MESSAGE_MAX}
                            multiline
                            textAlignVertical="top"
                            editable={!busy}
                            accessibilityLabel="Message"
                        />

                        {screenshot ? (
                            <View style={styles.preview}>
                                <ExpoImage source={{ uri: screenshot.uri }} style={styles.previewImage} contentFit="cover" />
                                <TouchableOpacity
                                    onPress={form.removeScreenshot}
                                    disabled={busy}
                                    style={styles.removeScreenshot}
                                    accessibilityRole="button"
                                    accessibilityLabel="Remove screenshot"
                                >
                                    <FontAwesome name="times-circle" size={22} color="#fff" />
                                </TouchableOpacity>
                            </View>
                        ) : (
                            <TouchableOpacity
                                onPress={attach}
                                disabled={busy}
                                style={styles.attach}
                                accessibilityRole="button"
                            >
                                <FontAwesome name="image" size={16} color={theme.icon} />
                                <Text style={styles.attachText}>Attach a screenshot (optional)</Text>
                            </TouchableOpacity>
                        )}

                        {stageLabel ? <Text style={styles.hint}>{stageLabel}</Text> : null}
                        {error ? <Text style={styles.error}>{error}</Text> : null}
                        <Text style={styles.hint}>
                            Your note becomes a public GitHub issue the team reads, with your username and app version.
                            Screenshots are uploaded publicly too, so leave out anything private.
                        </Text>
                    </ScrollView>
                )}
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
};

export default FeedbackScreen;

export const options = { headerShown: false };
