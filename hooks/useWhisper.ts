import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system/legacy';
import { transcribe, warmWhisperToken, WhisperError } from '../services/whisperService';

export type WhisperState = 'idle' | 'recording' | 'transcribing';

/** Long dictation is sent in pieces this long, so text shows up as you talk. */
const SEGMENT_MS = 45_000;
/** Shorter than this is a mis-tap. */
const MIN_SEGMENT_MS = 600;

const { HIGH_QUALITY } = Audio.RecordingOptionsPresets;
/** Speech only needs 16 kHz mono, which keeps uploads small. */
const SPEECH = { sampleRate: 16000, numberOfChannels: 1, bitRate: 32000 };
const RECORDING_OPTIONS: Audio.RecordingOptions = {
  ...HIGH_QUALITY,
  android: { ...HIGH_QUALITY.android, ...SPEECH },
  ios: { ...HIGH_QUALITY.ios, ...SPEECH },
};

interface Options {
  username: string | null;
  /** Called with each piece of text, in the order it was spoken. */
  onText: (text: string) => void;
  onError: (message: string) => void;
}

/**
 * Dictation: records the microphone and turns speech into text. Unlike
 * useAudioRecorder, the audio itself is never attached to the post, and is
 * deleted once it has been transcribed.
 */
export function useWhisper({ username, onText, onError }: Options) {
  const [state, setState] = useState<WhisperState>('idle');
  const alive = useRef(true);
  /** Set while a session runs; calling it ends the recording. */
  const endRecording = useRef<(() => void) | null>(null);
  const callbacks = useRef({ onText, onError });
  callbacks.current = { onText, onError };

  const stop = useCallback(() => endRecording.current?.(), []);

  const start = useCallback(async () => {
    if (endRecording.current) return;
    if (!username) {
      callbacks.current.onError('Log in to use dictation.');
      return;
    }

    let stopped = false;
    let wake = () => {};
    const end = () => {
      stopped = true;
      wake();
    };
    endRecording.current = end;

    let failed = false;
    const fail = (message: string) => {
      end();
      // One message per session, not one per piece.
      if (alive.current && !failed) callbacks.current.onError(message);
      failed = true;
    };

    // Pieces upload in parallel, but their text must land in spoken order.
    let delivered: Promise<void> = Promise.resolve();
    const deliver = (uri: string) => {
      const job = transcribe(username, uri).finally(() =>
        FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {})
      );
      job.catch(() => {}); // handled below, maybe after an earlier piece
      delivered = delivered.then(async () => {
        try {
          const text = await job;
          if (alive.current && text) callbacks.current.onText(text);
        } catch (e) {
          fail(e instanceof WhisperError ? e.message : 'Dictation failed. Please try again.');
        }
      });
    };

    try {
      const { granted } = await Audio.requestPermissionsAsync();
      if (!granted) {
        fail('Allow microphone access in Settings to use dictation.');
      } else if (!stopped) {
        warmWhisperToken(username);
        await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
      }

      while (!stopped) {
        const { recording } = await Audio.Recording.createAsync(RECORDING_OPTIONS);
        if (alive.current) setState('recording');
        const startedAt = Date.now();
        if (!stopped) {
          await new Promise<void>(resolve => {
            const timer = setTimeout(resolve, SEGMENT_MS);
            wake = () => {
              clearTimeout(timer);
              resolve();
            };
          });
        }
        const length = Date.now() - startedAt;
        if (stopped && alive.current) setState('transcribing');
        await recording.stopAndUnloadAsync();
        const uri = recording.getURI();
        if (!uri) continue;
        // Nobody is waiting for the text once the composer is closed.
        if (alive.current && length >= MIN_SEGMENT_MS) deliver(uri);
        else await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
      }
    } catch (e) {
      if (__DEV__) console.warn('[useWhisper] recording failed:', e);
      fail("Couldn't record. Please try again.");
    }

    // Back to normal playback (iOS plays through the earpiece while recording).
    await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true }).catch(() => {});
    if (alive.current) setState(s => (s === 'idle' ? s : 'transcribing'));
    await delivered;
    endRecording.current = null;
    if (alive.current) setState('idle');
  }, [username]);

  // Leaving the app ends the recording; what was said so far is still typed.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => {
      if (next === 'background') stop();
    });
    return () => subscription.remove();
  }, [stop]);

  // Closing the composer turns the microphone off and drops late text.
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stop();
    };
  }, [stop]);

  return { state, start, stop };
}
