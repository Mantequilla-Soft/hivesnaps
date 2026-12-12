import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text } from 'react-native';
import { FontAwesome } from '@expo/vector-icons';
import type { WhisperState } from '../../hooks/useWhisper';
import { getTheme, palette } from '../../constants/Colors';
import { createDictateButtonStyles } from '../../styles/DictateButtonStyles';

interface DictateButtonProps {
  state: WhisperState;
  isDark: boolean;
  disabled?: boolean;
  onStart: () => void;
  onStop: () => void;
}

/** Starts and stops dictation, and shows how long it has been listening. */
export default function DictateButton({ state, isDark, disabled, onStart, onStop }: DictateButtonProps) {
  const styles = useMemo(() => createDictateButtonStyles(isDark), [isDark]);
  const theme = getTheme(isDark ? 'dark' : 'light');
  const recording = state === 'recording';
  const writing = state === 'transcribing';
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    setSeconds(0);
    if (!recording) return;
    const startedAt = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 500);
    return () => clearInterval(timer);
  }, [recording]);

  const elapsed = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <Pressable
      style={[styles.button, recording && styles.recording, disabled && styles.disabled]}
      onPress={recording ? onStop : onStart}
      disabled={disabled || writing}
      accessibilityRole='button'
      accessibilityLabel={recording ? 'Stop dictation' : writing ? 'Writing your words' : 'Dictate text'}
      accessibilityState={{ disabled: disabled || writing, busy: writing }}
    >
      {writing ? (
        <ActivityIndicator size='small' color={theme.button} />
      ) : (
        <FontAwesome
          name={recording ? 'stop' : 'commenting-o'}
          size={16}
          color={recording ? palette.white : theme.button}
        />
      )}
      <Text style={[styles.label, recording && styles.recordingLabel]}>
        {recording ? `Listening ${elapsed}` : writing ? 'Writing…' : 'Dictate'}
      </Text>
    </Pressable>
  );
}
