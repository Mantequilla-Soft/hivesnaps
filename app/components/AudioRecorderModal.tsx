/**
 * Audio Recorder Modal
 * Records audio from microphone for audio snaps
 * Refactored to use useAudioRecorder hook and AudioButton component
 */

import React, { useEffect, useState } from 'react';
import {
    Modal,
    View,
    Text,
    TouchableOpacity,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { FontAwesome } from '@expo/vector-icons';
import { useAudioRecorder } from '../../hooks/useAudioRecorder';
import { checkUploadLimit } from '../../services/uploadLimits';
import AudioButton from './AudioButton';
import ProgressBar from './ProgressBar';
import { audioRecorderModalStyles as styles } from './AudioRecorderModal.styles';
import { useAppColors } from '../styles/colors';

interface AudioRecorderModalProps {
    isVisible: boolean;
    /** Whose 3Speak audio quota to check. */
    username: string | null;
    onClose: () => void;
    /** Uploads the recording; false keeps the recorder open so it isn't lost. */
    onAudioRecorded: (audioBlob: Blob, durationSeconds: number) => Promise<boolean>;
}

const AudioRecorderModal: React.FC<AudioRecorderModalProps> = ({
    isVisible,
    username,
    onClose,
    onAudioRecorded,
}) => {
    const colors = useAppColors();
    const recorder = useAudioRecorder();
    // Set when today's uploads are used up: say so before recording anything.
    const [limitMessage, setLimitMessage] = useState<string | null>(null);

    useEffect(() => {
        setLimitMessage(null);
        if (!isVisible) return;
        let current = true;
        void checkUploadLimit(username, 'audio').then(message => {
            if (current) setLimitMessage(message);
        });
        return () => {
            current = false;
        };
    }, [isVisible, username]);

    const handleUse = async () => {
        if (!recorder.audioBlob) return;
        recorder.setIsUploading(true);
        try {
            if (await onAudioRecorded(recorder.audioBlob, recorder.duration)) await handleClose();
        } catch (error) {
            console.error('[AudioRecorderModal] Error using audio:', error);
        } finally {
            recorder.setIsUploading(false);
        }
    };

    const handleClose = async () => {
        if (recorder.isRecording) {
            await recorder.stopRecording();
        }
        recorder.reset();
        onClose();
    };

    return (
        <Modal
            visible={isVisible}
            transparent
            animationType="slide"
            onRequestClose={recorder.isUploading ? undefined : handleClose}
        >
            {/* A Modal is outside the screen's safe area, so it needs its own provider. */}
            <SafeAreaProvider>
                <SafeAreaView
                    style={[styles.container, { backgroundColor: colors.background }]}
                    edges={['top', 'bottom']}
                >
                    {/* Header */}
                    <View style={[styles.header, { borderBottomColor: colors.border }]}>
                        <Text style={[styles.headerTitle, { color: colors.text }]}>
                            Record Audio Snap
                        </Text>
                        <TouchableOpacity
                            onPress={handleClose}
                            disabled={recorder.isUploading}
                            style={styles.closeButton}
                        >
                            <FontAwesome name="times" size={24} color={colors.placeholderText} />
                        </TouchableOpacity>
                    </View>

                    {/* Content */}
                    <View style={styles.content}>
                        {/* Timer Display */}
                        <View style={styles.timerSection}>
                            <Text style={[styles.timerText, { color: colors.text }]}>
                                {recorder.formatTime(recorder.duration)}
                            </Text>
                            <Text style={[styles.maxDurationText, { color: colors.placeholderText }]}>
                                Max: {recorder.formatTime(recorder.maxDuration)}
                            </Text>

                            {/* Progress Bar */}
                            <ProgressBar
                                progress={(recorder.duration / recorder.maxDuration) * 100}
                                backgroundColor={colors.border}
                                fillColor={
                                    recorder.duration >= recorder.maxDuration
                                        ? '#ff4444'
                                        : colors.icon
                                }
                                height={8}
                                borderRadius={4}
                                style={{ marginTop: 12 }}
                            />
                        </View>

                        {/* Controls */}
                        <View style={styles.controls}>
                            {limitMessage && !recorder.audioBlob && !recorder.isRecording && (
                                <Text
                                    accessibilityRole="alert"
                                    style={[styles.limitText, { color: colors.text, borderColor: colors.border }]}
                                >
                                    {limitMessage}
                                </Text>
                            )}

                            {!limitMessage && !recorder.audioBlob && !recorder.isRecording && (
                                <AudioButton
                                    onPress={recorder.startRecording}
                                    text="Start Recording"
                                    icon="microphone"
                                    iconSize={28}
                                    variant="danger"
                                    style={styles.fullWidthButton}
                                />
                            )}

                            {recorder.isRecording && (
                                <AudioButton
                                    onPress={recorder.stopRecording}
                                    text="Stop Recording"
                                    icon="stop"
                                    iconSize={28}
                                    variant="danger"
                                    style={styles.fullWidthButton}
                                />
                            )}

                            {recorder.audioBlob && (
                                <View style={styles.playbackControls}>
                                    <AudioButton
                                        onPress={recorder.togglePlayback}
                                        text={recorder.isPlaying ? 'Pause' : 'Play'}
                                        icon={recorder.isPlaying ? 'pause' : 'play'}
                                        variant="primary"
                                        disabled={recorder.isUploading}
                                        style={styles.playbackButton}
                                    />

                                    <AudioButton
                                        onPress={recorder.deleteRecording}
                                        text="Delete"
                                        icon="trash"
                                        variant="secondary"
                                        disabled={recorder.isUploading}
                                        style={styles.playbackButton}
                                    />
                                </View>
                            )}
                        </View>

                        {/* Status */}
                        {recorder.isRecording && (
                            <View style={styles.statusBadge}>
                                <View style={styles.recordingDot} />
                                <Text style={styles.statusText}>Recording...</Text>
                            </View>
                        )}

                        {recorder.audioBlob && !recorder.isRecording && (
                            <View style={styles.statusBadge}>
                                <FontAwesome name="check-circle" size={14} color="#4CAF50" />
                                <Text style={[styles.statusText, { color: '#4CAF50' }]}>
                                    Recording Complete
                                </Text>
                            </View>
                        )}
                    </View>

                    {/* Footer Buttons */}
                    <View style={[styles.footer, { borderTopColor: colors.border }]}>
                        <AudioButton
                            onPress={handleClose}
                            text="Cancel"
                            variant="ghost"
                            disabled={recorder.isUploading}
                            style={[styles.footerButton, styles.footerButtonLeft]}
                            textStyle={{ color: colors.placeholderText }}
                        />

                        <AudioButton
                            onPress={handleUse}
                            text="Use Audio"
                            variant="primary"
                            disabled={!recorder.audioBlob}
                            isLoading={recorder.isUploading}
                            style={[styles.footerButton, styles.footerButtonRight]}
                        />
                    </View>
                </SafeAreaView>
            </SafeAreaProvider>
        </Modal>
    );
};

export default AudioRecorderModal;
