import React, { useRef, useMemo, useEffect, useCallback, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  useColorScheme,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
  ActionSheetIOS,
  Modal,
} from 'react-native';
import { Image as ExpoImage } from 'expo-image';

// Action sheet button indices for the video source picker (iOS)
const VIDEO_SOURCE_CANCEL = 0;
const VIDEO_SOURCE_RECORD = 1;
const VIDEO_SOURCE_GALLERY = 2;
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { FontAwesome } from '@expo/vector-icons';
import { useSharedContent } from '../../hooks/useSharedContent';
import { useShare } from '../../context/ShareContext';
import { GifPickerModal } from '../../components/GifPickerModalV2';
import { SnapData } from '../../hooks/useConversationData';
import Preview from '../components/Preview';
import { useCompose } from '../../hooks/useCompose';
import AudioRecorderModal from '../components/AudioRecorderModal';
import AudioPreview from '../components/AudioPreview';
import ProgressBar from '../components/ProgressBar';
import { BeneficiariesEditor } from '../components/BeneficiariesEditor';
import MentionSuggestions from '../components/MentionSuggestions';
import DictateButton from '../components/DictateButton';
import { useMentions } from '../../hooks/useMentions';
import { useWhisper } from '../../hooks/useWhisper';
import { insertDictation } from '../../utils/insertDictation';
import { getTheme } from '../../constants/Colors';
import { styles } from './ComposeScreen.styles';

export default function ComposeScreen() {
  const colorScheme = useColorScheme() || 'light';
  const isDark = colorScheme === 'dark';
  const router = useRouter();
  const params = useLocalSearchParams<{
    mode?: 'compose' | 'reply' | 'edit' | 'blog';
    parentAuthor?: string;
    parentPermlink?: string;
    initialText?: string;
    resnapUrl?: string | string[];
  }>();

  // Extract params
  const mode = params.mode || 'compose';
  const parentAuthor = params.parentAuthor;
  const parentPermlink = params.parentPermlink;
  const initialText = params.initialText;

  // Share extension integration
  const { sharedContent, hasSharedContent, clearSharedContent } = useSharedContent();

  // ALL BUSINESS LOGIC NOW IN useCompose HOOK
  const compose = useCompose({
    mode,
    parentAuthor,
    parentPermlink,
    initialText,
    onSuccess: () => router.back(),
  });

  // UI-only refs
  const textInputRef = useRef<TextInput>(null);
  const [avatarError, setAvatarError] = useState(false);

  // Reset avatar error whenever the URL changes (e.g. avatarService resolves a new URL)
  useEffect(() => { setAvatarError(false); }, [compose.state.avatarUrl]);

  // Memoized colors based on theme from centralized Colors
  const colors = useMemo(() => {
    const theme = getTheme(isDark ? 'dark' : 'light');
    return {
      background: theme.background,
      text: theme.text,
      inputBg: theme.bubble,
      inputBorder: theme.inputBorder,
      button: theme.button,
      buttonText: theme.buttonText,
      buttonInactive: theme.buttonInactive,
      info: theme.textSecondary,
      warning: theme.warning,
      error: theme.error,
    };
  }, [isDark]);

  // Handle shared content when component mounts
  useEffect(() => {
    if (hasSharedContent && sharedContent) {
      console.log('📱 ComposeScreen received shared content:', sharedContent);

      switch (sharedContent.type) {
        case 'text':
        case 'url':
          if (typeof sharedContent.data === 'string') {
            compose.setText(compose.state.text ? `${compose.state.text}\n\n${sharedContent.data}` : sharedContent.data);
          }
          break;
        case 'image':
          if (typeof sharedContent.data === 'string') {
            compose.addImage();
          }
          break;
        case 'images':
          if (Array.isArray(sharedContent.data)) {
            compose.addImage();
          }
          break;
      }

      clearSharedContent();
    }
  }, [sharedContent, hasSharedContent, clearSharedContent]);

  // Handle resnap URL parameter
  useEffect(() => {
    if (params.resnapUrl) {
      const resnapUrl = Array.isArray(params.resnapUrl) ? params.resnapUrl[0] : params.resnapUrl;

      if (typeof resnapUrl === 'string') {
        const newText = resnapUrl + '\n\n';
        compose.setText(newText);

        const timeoutId = setTimeout(() => {
          textInputRef.current?.focus();
          const cursorPosition = newText.length;
          textInputRef.current?.setSelection(cursorPosition, cursorPosition);
        }, 100);

        return () => clearTimeout(timeoutId);
      }
    }
  }, [params.resnapUrl]);

  // UI event handlers - just delegate to compose hook
  const handleCancel = () => {
    if (compose.hasDraftContent) {
      Alert.alert(
        'Discard Post?',
        'Are you sure you want to discard this post?',
        [
          { text: 'Keep Editing', style: 'cancel' },
          {
            text: 'Discard',
            style: 'destructive',
            onPress: () => router.back(),
          },
        ]
      );
    } else {
      router.back();
    }
  };

  // Show source picker then delegate to the hook (no UI logic lives in the hook)
  const handleAddVideo = () => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: ['Cancel', 'Record Video', 'Choose from Library'], cancelButtonIndex: VIDEO_SOURCE_CANCEL },
        buttonIndex => {
          if (buttonIndex === VIDEO_SOURCE_RECORD) compose.video.addVideo('camera');
          else if (buttonIndex === VIDEO_SOURCE_GALLERY) compose.video.addVideo('gallery');
        }
      );
    } else {
      Alert.alert(
        'Add Video',
        'Choose a source',
        [
          { text: 'Record Video', onPress: () => compose.video.addVideo('camera') },
          { text: 'Choose from Library', onPress: () => compose.video.addVideo('gallery') },
          { text: 'Cancel', style: 'cancel' },
        ],
        { cancelable: true }
      );
    }
  };

  // Show confirmation then delegate to the hook
  const handleRemoveVideo = () => {
    const uploading = compose.video.uploading;
    Alert.alert(
      uploading ? 'Cancel Upload?' : 'Remove Video?',
      uploading
        ? 'Do you want to cancel this video upload?'
        : 'Remove the attached video from your snap?',
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: uploading ? 'Cancel Upload' : 'Remove',
          style: 'destructive',
          onPress: () => compose.video.remove(),
        },
      ]
    );
  };

  // Markdown formatting helpers
  const insertMarkdown = (before: string, after: string, placeholder: string) => {
    const { selectionStart, selectionEnd, text } = compose.state;
    const hasSelection = selectionStart !== selectionEnd;

    if (hasSelection) {
      const beforeText = text.substring(0, selectionStart);
      const selectedText = text.substring(selectionStart, selectionEnd);
      const afterText = text.substring(selectionEnd);
      const newText = beforeText + before + selectedText + after + afterText;
      compose.setText(newText);

      const newCursorPosition = selectionStart + before.length + selectedText.length + after.length;
      setTimeout(() => {
        textInputRef.current?.setNativeProps({
          selection: { start: newCursorPosition, end: newCursorPosition },
        });
      }, 10);
    } else {
      const beforeText = text.substring(0, selectionStart);
      const afterText = text.substring(selectionStart);
      const newText = beforeText + before + placeholder + after + afterText;
      compose.setText(newText);

      const placeholderStart = selectionStart + before.length;
      const placeholderEnd = placeholderStart + placeholder.length;
      setTimeout(() => {
        textInputRef.current?.setNativeProps({
          selection: { start: placeholderStart, end: placeholderEnd },
        });
      }, 10);
    }
  };

  const handleBold = () => insertMarkdown('**', '**', 'bold text');
  const handleItalic = () => insertMarkdown('*', '*', 'italic text');
  const handleUnderline = () => insertMarkdown('<u>', '</u>', 'underlined text');

  const handleSpoilerConfirm = () => {
    const buttonText = compose.state.spoilerButtonText.trim() || 'button text';
    const spoilerSyntax = `>! [${buttonText}] spoiler content`;

    const beforeText = compose.state.text.substring(0, compose.state.selectionStart);
    const afterText = compose.state.text.substring(compose.state.selectionStart);
    const newText = beforeText + spoilerSyntax + afterText;
    compose.setText(newText);

    const contentStart = compose.state.selectionStart + `>! [${buttonText}] `.length;
    const contentEnd = contentStart + 'spoiler content'.length;
    setTimeout(() => {
      textInputRef.current?.setNativeProps({
        selection: { start: contentStart, end: contentEnd },
      });
    }, 10);

    compose.closeSpoilerModal();
  };

  // @mention autocomplete for the main text box (snaps, replies, edits, blog body).
  const mentionCursor = compose.state.selectionStart === compose.state.selectionEnd ? compose.state.selectionEnd : -1;
  const mentions = useMentions(compose.state.text, mentionCursor);
  const handlePickMention = (name: string): void => {
    const result = mentions.pick(name);
    if (!result) return;
    // A programmatic change isn't limited by the input's maxLength.
    if (mode !== 'blog' && result.text.length > 280) {
      Alert.alert('Not enough room', `There isn't room for @${name} in this snap (280 characters max).`);
      return;
    }
    compose.setText(result.text);
    compose.setSelection(result.cursor, result.cursor);
    // Wait for the new text to reach the native input before moving the
    // cursor (an index past the old text is ignored on Android), as resnap does.
    setTimeout(() => {
      textInputRef.current?.focus();
      textInputRef.current?.setSelection(result.cursor, result.cursor);
    }, 100);
  };

  // Dictation. Text arrives seconds after it was spoken, so it goes where the
  // cursor is by then, or at the end if the text box hasn't been used yet.
  const textBoxUsed = useRef(false);
  // Two pieces can arrive before the next render, so the second builds on this.
  const textBox = useRef({ text: '', cursor: 0 });
  textBox.current = { text: compose.state.text, cursor: compose.state.selectionEnd };
  const handleDictatedText = (spoken: string): void => {
    const { text, cursor } = textBox.current;
    const result = insertDictation(
      text,
      textBoxUsed.current ? cursor : text.length,
      spoken,
      // A programmatic change isn't limited by the input's maxLength.
      mode === 'blog' ? undefined : 280
    );
    if (result.text !== text) {
      textBox.current = { text: result.text, cursor: result.cursor };
      compose.setText(result.text);
      compose.setSelection(result.cursor, result.cursor);
      setTimeout(() => textInputRef.current?.setSelection(result.cursor, result.cursor), 100);
    }
    if (result.leftOut) {
      dictation.stop();
      Alert.alert('Not enough room', `A snap holds 280 characters, so this was left out:\n\n${result.leftOut}`);
    }
  };
  const dictation = useWhisper({
    username: compose.state.currentUsername,
    onText: handleDictatedText,
    onError: message => Alert.alert('Dictation', message),
  });
  const dictating = dictation.state !== 'idle';
  // Words still on their way would be missing from the post.
  const canSubmit = compose.canSubmit && !dictating;

  const handleSelectionChange = (event: any) => {
    const { start, end } = event.nativeEvent.selection;
    compose.setSelection(start, end);
  };

  // Create preview SnapData from current compose state
  const createPreviewSnapData = (): SnapData => {
    let body = compose.state.text.trim();

    if (mode === 'blog' && compose.state.title.trim()) {
      body = `# ${compose.state.title.trim()}\n\n${body}`;
    }

    if (compose.state.images.length > 0) {
      compose.state.images.forEach((imageUrl, index) => {
        body += `\n![image${index + 1}](${imageUrl})`;
      });
    }
    if (compose.state.gifs.length > 0) {
      compose.state.gifs.forEach((gifUrl, index) => {
        body += `\n![gif${index + 1}](${gifUrl})`;
      });
    }
    if (compose.video.videoEmbedUrl) {
      body += `\n${compose.video.videoEmbedUrl}`;
    }

    return {
      author: compose.state.currentUsername || 'preview-user',
      avatarUrl: compose.state.avatarUrl || undefined,
      body: body,
      created: new Date().toISOString().slice(0, -1),
      voteCount: 0,
      replyCount: 0,
      payout: 0,
      permlink: `preview-${Date.now()}`,
      hasUpvoted: false,
      active_votes: [],
      json_metadata: undefined,
      posting_json_metadata: undefined,
      parent_author: undefined,
      parent_permlink: undefined,
      community: undefined,
    };
  };

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {/* Header */}
        <View
          style={[styles.header, { borderBottomColor: colors.inputBorder }]}
        >
          <TouchableOpacity onPress={handleCancel} style={styles.headerButton}>
            <Text style={[styles.headerButtonText, { color: colors.text }]}>
              Cancel
            </Text>
          </TouchableOpacity>

          <View style={styles.headerTitleContainer}>
            <Text style={[styles.headerTitle, { color: colors.text }]}>
              {mode === 'reply'
                ? 'Reply'
                : mode === 'edit'
                  ? 'Edit Snap'
                  : mode === 'blog'
                    ? 'New Blog Post'
                    : 'New Snap'}
            </Text>
            {mode === 'reply' && parentAuthor && parentAuthor !== 'peak.snaps' && (
              <Text style={[styles.headerSubtitle, { color: colors.info }]}>
                @{parentAuthor}
              </Text>
            )}
          </View>

          <TouchableOpacity
            onPress={compose.submit}
            disabled={!canSubmit}
            style={[
              styles.headerButton,
              styles.postButton,
              {
                backgroundColor: !canSubmit
                  ? colors.buttonInactive
                  : colors.button,
              },
            ]}
          >
            {compose.isSubmitting ? (
              <ActivityIndicator size='small' color={colors.buttonText} />
            ) : (
              <Text
                style={[styles.headerButtonText, { color: colors.buttonText }]}
              >
                {mode === 'edit' ? 'Save' : mode === 'blog' ? 'Publish' : 'Post'}
              </Text>
            )}
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {/* User info */}
          <View style={styles.userRow}>
            {compose.state.avatarUrl ? (
              <ExpoImage
                source={{ uri: avatarError
                  ? `https://images.hive.blog/u/${compose.state.currentUsername}/avatar/original`
                  : compose.state.avatarUrl
                }}
                style={styles.avatar}
                onError={() => setAvatarError(true)}
              />
            ) : (
              <View
                style={[styles.avatar, { backgroundColor: colors.inputBg }]}
              >
                <FontAwesome name='user' size={20} color={colors.info} />
              </View>
            )}
            <Text style={[styles.username, { color: colors.text }]}>
              {compose.state.currentUsername || 'Anonymous'}
            </Text>
          </View>

          {/* Title input (blog posts only) */}
          {mode === 'blog' && (
            <TextInput
              style={[
                styles.titleInput,
                {
                  backgroundColor: colors.background,
                  color: colors.text,
                  borderColor: colors.inputBorder,
                },
              ]}
              value={compose.state.title}
              onChangeText={compose.setTitle}
              placeholder='Title'
              placeholderTextColor={colors.info}
              maxLength={255}
            />
          )}

          <MentionSuggestions
            suggestions={mentions.suggestions}
            unknownMentions={mentions.unknownMentions}
            onPick={handlePickMention}
            colors={colors}
          />

          {/* Text input */}
          <TextInput
            ref={textInputRef}
            style={[
              styles.textInput,
              {
                backgroundColor: colors.background,
                color: colors.text,
                borderColor: colors.inputBorder,
              },
            ]}
            value={compose.state.text}
            onChangeText={compose.setText}
            onSelectionChange={handleSelectionChange}
            onFocus={() => { textBoxUsed.current = true; }}
            placeholder={mode === 'blog' ? 'Tell your story...' : "What's happening?"}
            placeholderTextColor={colors.info}
            multiline
            textAlignVertical='top'
            maxLength={mode === 'blog' ? undefined : 280}
          />

          {/* Dictation, and the character count (snaps only — blog posts have no hard cap) */}
          <View style={styles.charCountRow}>
            <DictateButton
              state={dictation.state}
              isDark={isDark}
              disabled={compose.isSubmitting}
              onStart={dictation.start}
              onStop={dictation.stop}
            />
            {mode !== 'blog' && (
              <Text
                style={[
                  styles.charCount,
                  {
                    color:
                      compose.state.text.length > 260
                        ? colors.error
                        : compose.state.text.length > 240
                          ? colors.warning
                          : colors.info,
                  },
                ]}
              >
                {compose.state.text.length}/280
              </Text>
            )}
          </View>

          {/* Tags input (blog posts only) */}
          {mode === 'blog' && (
            <>
              <TextInput
                style={[
                  styles.tagsInput,
                  {
                    backgroundColor: colors.background,
                    color: colors.text,
                    borderColor: colors.inputBorder,
                  },
                ]}
                value={compose.state.tags}
                onChangeText={compose.setTags}
                placeholder='Add tags (space separated)'
                placeholderTextColor={colors.info}
                autoCapitalize='none'
              />
              <Text style={[styles.tagsHint, { color: colors.info }]}>
                e.g. photography travel hive — posted to the HiveSnaps community
              </Text>
              <BeneficiariesEditor
                beneficiaries={compose.state.beneficiaries}
                snapieWeight={compose.snapieWeight}
                author={compose.state.currentUsername}
                onAdd={compose.addBeneficiary}
                onRemove={compose.removeBeneficiary}
                colors={colors}
              />
            </>
          )}

          {/* Images preview */}
          {compose.state.images.length > 0 && (
            <View style={styles.imagesContainer}>
              <View style={styles.imagesHeader}>
                <Text style={[styles.imagesCount, { color: colors.text }]}>
                  {compose.state.images.length} image{compose.state.images.length > 1 ? 's' : ''}
                </Text>
                <TouchableOpacity
                  style={[
                    styles.clearAllButton,
                    { backgroundColor: colors.buttonInactive },
                  ]}
                  onPress={compose.clearAllImages}
                >
                  <Text style={[styles.clearAllText, { color: colors.text }]}>
                    Clear All
                  </Text>
                </TouchableOpacity>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.imagesScrollView}
                contentContainerStyle={styles.imagesScrollContent}
              >
                {compose.state.images.map((imageUrl: string, index: number) => (
                  <View
                    key={`${imageUrl}-${index}`}
                    style={styles.imageContainer}
                  >
                    <ExpoImage
                      source={{ uri: imageUrl }}
                      style={styles.imagePreview}
                      contentFit='cover'
                    />
                    <TouchableOpacity
                      style={styles.removeImageButton}
                      onPress={() => compose.removeImage(index)}
                    >
                      <FontAwesome name='times' size={16} color='#fff' />
                    </TouchableOpacity>
                  </View>
                ))}
              </ScrollView>
            </View>
          )}

          {/* GIF Previews */}
          {compose.state.gifs.length > 0 && (
            <View style={styles.imagesContainer}>
              <View style={styles.imagesHeader}>
                <Text style={[styles.imagesCount, { color: colors.text }]}>
                  GIFs ({compose.state.gifs.length})
                </Text>
                {compose.state.gifs.length > 1 && (
                  <TouchableOpacity onPress={() => {
                    // Clear all gifs by removing them one by one
                    for (let i = compose.state.gifs.length - 1; i >= 0; i--) {
                      compose.removeGif(i);
                    }
                  }}>
                    <Text style={[styles.clearAllText, { color: colors.info }]}>
                      Clear All
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.imagesScrollView}
                contentContainerStyle={styles.imagesScrollContent}
              >
                {compose.state.gifs.map((gifUrl: string, index: number) => (
                  <View
                    key={`gif-${gifUrl}-${index}`}
                    style={styles.imageContainer}
                  >
                    <ExpoImage
                      source={{ uri: gifUrl }}
                      style={styles.imagePreview}
                      contentFit='cover'
                    />
                    <TouchableOpacity
                      style={styles.removeImageButton}
                      onPress={() => compose.removeGif(index)}
                    >
                      <FontAwesome name='times' size={16} color='#fff' />
                    </TouchableOpacity>
                    {/* GIF badge */}
                    <View style={styles.gifBadge}>
                      <Text style={styles.gifBadgeText}>GIF</Text>
                    </View>
                  </View>
                ))}
              </ScrollView>
            </View>
          )}

          {/* Video Preview */}
          {(compose.video.asset || compose.video.assetId || compose.video.uploading || compose.video.error) && (
            <View style={[styles.imagesContainer, { paddingVertical: 12 }]}>
              <View style={styles.imagesHeader}>
                <Text style={[styles.imagesCount, { color: colors.text }]}>
                  Video
                </Text>
                {!compose.video.uploading && (
                  <TouchableOpacity onPress={handleRemoveVideo}>
                    <Text style={[styles.clearAllText, { color: colors.info }]}>
                      Remove
                    </Text>
                  </TouchableOpacity>
                )}
              </View>

              <View style={{
                marginTop: 8,
                padding: 12,
                backgroundColor: colors.inputBg,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: compose.video.error ? '#ff3b30' : colors.inputBorder
              }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  {compose.video.thumbnail ? (
                    <ExpoImage
                      source={{ uri: compose.video.thumbnail.uri }}
                      style={{
                        width: 60,
                        height: 60,
                        borderRadius: 6,
                        marginRight: 12
                      }}
                      contentFit='cover'
                    />
                  ) : (
                    <View style={{
                      width: 60,
                      height: 60,
                      borderRadius: 6,
                      marginRight: 12,
                      backgroundColor: colors.inputBorder,
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <FontAwesome name="video-camera" size={24} color={colors.text} />
                    </View>
                  )}

                  <View style={{ flex: 1 }}>
                    <Text
                      style={{ color: colors.text, fontSize: 14, fontWeight: '500' }}
                      numberOfLines={1}
                    >
                      {compose.video.asset?.filename || 'Video'}
                    </Text>
                    <View style={{ flexDirection: 'row', marginTop: 4, flexWrap: 'wrap' }}>
                      {compose.video.asset?.sizeBytes && (
                        <View style={{
                          paddingHorizontal: 6,
                          paddingVertical: 2,
                          backgroundColor: colors.inputBorder,
                          borderRadius: 4,
                          marginRight: 6,
                          marginTop: 2
                        }}>
                          <Text style={{ color: colors.text, fontSize: 11 }}>
                            {(compose.video.asset.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                          </Text>
                        </View>
                      )}
                      {compose.video.asset?.durationMs && (
                        <View style={{
                          paddingHorizontal: 6,
                          paddingVertical: 2,
                          backgroundColor: colors.inputBorder,
                          borderRadius: 4,
                          marginTop: 2
                        }}>
                          <Text style={{ color: colors.text, fontSize: 11 }}>
                            {Math.floor(compose.video.asset.durationMs / 60000)}:{String(Math.floor((compose.video.asset.durationMs % 60000) / 1000)).padStart(2, '0')}
                          </Text>
                        </View>
                      )}
                    </View>
                  </View>
                </View>

                {compose.video.uploading && compose.video.uploadProgress && (
                  <ProgressBar
                    progress={compose.video.uploadProgress.percentage}
                    backgroundColor={colors.inputBorder}
                    fillColor={colors.button}
                    height={4}
                    borderRadius={2}
                    label="Uploading..."
                    showPercentage
                    textColor={colors.text}
                    style={{ marginTop: 12 }}
                  />
                )}

                {compose.video.error && (
                  <View style={{ marginTop: 12 }}>
                    <Text style={{ color: '#ff3b30', fontSize: 12, marginBottom: 8 }}>
                      {compose.video.error}
                    </Text>
                    <View style={{ flexDirection: 'row' }}>
                      <TouchableOpacity
                        onPress={compose.video.retry}
                        style={{
                          paddingHorizontal: 12,
                          paddingVertical: 6,
                          backgroundColor: colors.button,
                          borderRadius: 6,
                          marginRight: 8
                        }}
                      >
                        <Text style={{ color: '#fff', fontSize: 12, fontWeight: '500' }}>
                          Retry
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={handleRemoveVideo}
                        style={{
                          paddingHorizontal: 12,
                          paddingVertical: 6,
                          backgroundColor: colors.inputBorder,
                          borderRadius: 6
                        }}
                      >
                        <Text style={{ color: colors.text, fontSize: 12, fontWeight: '500' }}>
                          Remove
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                {compose.video.assetId && !compose.video.uploading && !compose.video.error && (
                  <View style={{ marginTop: 8 }}>
                    <Text style={{ color: '#34c759', fontSize: 12, fontWeight: '500' }}>
                      ✓ Video ready to post
                    </Text>
                  </View>
                )}
              </View>

              {(compose.video.asset || compose.video.assetId) && (
                <Text style={{
                  fontSize: 11,
                  color: colors.text,
                  opacity: 0.6,
                  marginTop: 8
                }}>
                  One video per snap
                </Text>
              )}
            </View>
          )}

          {/* Audio Preview */}
          {compose.state.audioEmbedUrl && (
            <AudioPreview
              isUploading={compose.state.audioUploading}
              onRemove={compose.removeAudio}
              durationSeconds={compose.state.audioDuration}
              colors={colors}
            />
          )}

          {/* Action buttons */}
          <View style={styles.actions}>
            {/* Markdown formatting toolbar */}
            <View style={styles.markdownToolbar}>
              <TouchableOpacity
                style={[
                  styles.markdownButton,
                  { backgroundColor: colors.inputBg },
                ]}
                onPress={handleBold}
              >
                <FontAwesome name='bold' size={16} color={colors.button} />
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.markdownButton,
                  { backgroundColor: colors.inputBg },
                ]}
                onPress={handleItalic}
              >
                <FontAwesome name='italic' size={16} color={colors.button} />
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.markdownButton,
                  { backgroundColor: colors.inputBg },
                ]}
                onPress={handleUnderline}
              >
                <FontAwesome name='underline' size={16} color={colors.button} />
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.markdownButton,
                  { backgroundColor: colors.inputBg },
                ]}
                onPress={compose.openSpoilerModal}
              >
                <FontAwesome name='eye-slash' size={16} color={colors.button} />
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.markdownButton,
                  { backgroundColor: colors.inputBg },
                ]}
                onPress={compose.openPreview}
                disabled={!compose.state.text.trim() && compose.state.images.length === 0 && compose.state.gifs.length === 0}
              >
                <FontAwesome
                  name='eye'
                  size={16}
                  color={(!compose.state.text.trim() && compose.state.images.length === 0 && compose.state.gifs.length === 0) ? colors.info : colors.button}
                />
              </TouchableOpacity>
            </View>

            {/* Image and GIF buttons */}
            <View style={styles.mediaButtons}>
              <View style={styles.mediaButtonWrapper}>
                <TouchableOpacity
                  style={[
                    styles.actionButton,
                    { backgroundColor: colors.inputBg },
                  ]}
                  onPress={compose.addImage}
                  disabled={compose.state.uploading || compose.state.images.length >= 10}
                >
                  {compose.state.uploading ? (
                    <ActivityIndicator size='small' color={colors.button} />
                  ) : (
                    <>
                      <FontAwesome
                        name='image'
                        size={20}
                        color={compose.state.images.length >= 10 ? colors.info : colors.button}
                      />
                      {compose.state.images.length > 0 && (
                        <View
                          style={[
                            styles.imageBadge,
                            { backgroundColor: colors.button },
                          ]}
                        >
                          <Text style={styles.imageBadgeText}>
                            {compose.state.images.length}
                          </Text>
                        </View>
                      )}
                    </>
                  )}
                </TouchableOpacity>
                <Text
                  style={[styles.buttonLabel, { color: compose.state.images.length >= 10 ? colors.info : colors.text }]}
                  accessibilityLabel={`${compose.state.images.length} images selected out of 10 maximum`}
                >
                  {compose.state.images.length}/10
                </Text>
              </View>

              <View style={styles.mediaButtonWrapper}>
                <TouchableOpacity
                  style={[
                    styles.actionButton,
                    { backgroundColor: colors.inputBg, marginLeft: 12 },
                  ]}
                  onPress={compose.gifPicker.openPicker}
                  disabled={compose.state.gifs.length >= 5}
                >
                  <Text
                    style={[
                      styles.gifButtonText,
                      { color: compose.state.gifs.length >= 5 ? colors.info : colors.button }
                    ]}
                  >
                    GIF
                  </Text>
                  {compose.state.gifs.length > 0 && (
                    <View
                      style={[
                        styles.imageBadge,
                        { backgroundColor: colors.button },
                      ]}
                    >
                      <Text style={styles.imageBadgeText}>{compose.state.gifs.length}</Text>
                    </View>
                  )}
                </TouchableOpacity>
                <Text
                  style={[styles.buttonLabel, { color: compose.state.gifs.length >= 5 ? colors.info : colors.text }]}
                  accessibilityLabel={`${compose.state.gifs.length} GIFs selected out of 5 maximum`}
                >
                  {compose.state.gifs.length}/5
                </Text>
              </View>

              <View style={styles.mediaButtonWrapper}>
                <TouchableOpacity
                  style={[
                    styles.actionButton,
                    { backgroundColor: colors.inputBg, marginLeft: 12 },
                  ]}
                  onPress={handleAddVideo}
                  disabled={compose.video.hasVideo || compose.video.uploading || dictating}
                >
                  <FontAwesome
                    name="video-camera"
                    size={20}
                    color={(compose.video.hasVideo || compose.video.uploading || dictating) ? colors.info : colors.button}
                  />
                  {compose.video.hasVideo && (
                    <View
                      style={[
                        styles.imageBadge,
                        { backgroundColor: colors.button },
                      ]}
                    >
                      <Text style={styles.imageBadgeText}>1</Text>
                    </View>
                  )}
                </TouchableOpacity>
                <Text
                  style={[styles.buttonLabel, { color: compose.video.hasVideo ? colors.info : colors.text }]}
                  accessibilityLabel={`${compose.video.hasVideo ? '1' : '0'} video selected out of 1 maximum`}
                >
                  {compose.video.hasVideo ? '1' : '0'}/1
                </Text>
              </View>

              <View style={styles.mediaButtonWrapper}>
                <TouchableOpacity
                  style={[
                    styles.actionButton,
                    { backgroundColor: colors.inputBg, marginLeft: 12 },
                  ]}
                  onPress={compose.openAudioRecorder}
                  disabled={compose.state.audioEmbedUrl !== null || compose.state.audioUploading || dictating}
                >
                  <FontAwesome
                    name="microphone"
                    size={20}
                    color={compose.state.audioEmbedUrl !== null || compose.state.audioUploading || dictating ? colors.info : colors.button}
                  />
                  {compose.state.audioEmbedUrl && (
                    <View
                      style={[
                        styles.imageBadge,
                        { backgroundColor: colors.button },
                      ]}
                    >
                      <Text style={styles.imageBadgeText}>♪</Text>
                    </View>
                  )}
                </TouchableOpacity>
                <Text
                  style={[styles.buttonLabel, { color: compose.state.audioEmbedUrl ? colors.info : colors.text }]}
                  accessibilityLabel={`${compose.state.audioEmbedUrl ? '1' : '0'} audio selected out of 1 maximum`}
                >
                  {compose.state.audioEmbedUrl ? '1' : '0'}/1
                </Text>
              </View>
            </View>

            {compose.state.images.length === 0 && !compose.state.uploading && (
              <Text
                style={[styles.hintText, { color: colors.info }]}
                accessibilityLabel="Tip: Select up to 10 images at once from gallery"
              >
                💡 Select up to 10 images at once from gallery
              </Text>
            )}
            {compose.state.images.length >= 10 && (
              <Text
                style={[styles.limitText, { color: colors.warning }]}
                accessibilityLabel="Warning: Maximum 10 images reached"
              >
                ⚠️ Maximum 10 images reached
              </Text>
            )}
            {compose.state.gifs.length >= 5 && (
              <Text
                style={[styles.limitText, { color: colors.warning }]}
                accessibilityLabel="Warning: Maximum 5 GIFs reached"
              >
                ⚠️ Maximum 5 GIFs reached
              </Text>
            )}
          </View>

          {/* Shared content indicator */}
          {hasSharedContent && (
            <View
              style={[
                styles.sharedIndicator,
                { backgroundColor: colors.inputBg },
              ]}
            >
              <FontAwesome name='share' size={16} color={colors.button} />
              <Text style={[styles.sharedText, { color: colors.info }]}>
                Content shared from another app
              </Text>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Professional GIF Picker Modal */}
      <GifPickerModal
        visible={compose.gifPicker.state.modalVisible}
        onClose={compose.gifPicker.closePicker}
        onSelectGif={compose.gifPicker.selectGif}
        searchQuery={compose.gifPicker.state.searchQuery}
        onSearchQueryChange={compose.gifPicker.setSearchQuery}
        onSearchSubmit={compose.gifPicker.searchGifs}
        gifResults={compose.gifPicker.state.results}
        loading={compose.gifPicker.state.loading}
        error={compose.gifPicker.state.error}
        colors={{
          background: colors.background,
          text: colors.text,
          inputBg: colors.inputBg,
          inputBorder: colors.inputBorder,
          button: colors.button,
        }}
      />

      {/* Audio Recorder Modal */}
      <AudioRecorderModal
        isVisible={compose.state.audioRecorderVisible}
        onClose={compose.closeAudioRecorder}
        onAudioRecorded={compose.handleAudioRecorded}
      />

      {/* Spoiler Modal */}
      <Modal
        visible={compose.state.spoilerModalVisible}
        transparent
        animationType='fade'
        onRequestClose={compose.closeSpoilerModal}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.spoilerModal,
              {
                backgroundColor: colors.background,
                borderColor: colors.inputBorder,
              },
            ]}
          >
            <Text style={[styles.spoilerModalTitle, { color: colors.text }]}>
              Add Spoiler
            </Text>

            <Text
              style={[styles.spoilerModalDescription, { color: colors.info }]}
            >
              Enter the text that will appear on the spoiler button:
            </Text>

            <TextInput
              style={[
                styles.spoilerInput,
                {
                  backgroundColor: colors.inputBg,
                  color: colors.text,
                  borderColor: colors.inputBorder,
                },
              ]}
              value={compose.state.spoilerButtonText}
              onChangeText={compose.setSpoilerButtonText}
              placeholder='button text'
              placeholderTextColor={colors.info}
              maxLength={50}
              autoFocus
            />

            <View style={styles.spoilerModalButtons}>
              <TouchableOpacity
                style={[
                  styles.spoilerModalButton,
                  { backgroundColor: colors.inputBg },
                ]}
                onPress={compose.closeSpoilerModal}
              >
                <Text
                  style={[
                    styles.spoilerModalButtonText,
                    { color: colors.text },
                  ]}
                >
                  Cancel
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.spoilerModalButton,
                  { backgroundColor: colors.button },
                ]}
                onPress={handleSpoilerConfirm}
              >
                <Text
                  style={[
                    styles.spoilerModalButtonText,
                    { color: colors.buttonText },
                  ]}
                >
                  Add Spoiler
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Preview Modal */}
      <Preview
        visible={compose.state.previewVisible}
        onClose={compose.closePreview}
        snapData={createPreviewSnapData()}
        currentUsername={compose.state.currentUsername}
        colors={{
          background: colors.background,
          text: colors.text,
          inputBorder: colors.inputBorder,
        }}
      />
    </SafeAreaView>
  );
}

