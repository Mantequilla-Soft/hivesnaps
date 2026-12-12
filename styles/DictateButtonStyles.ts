import { StyleSheet } from 'react-native';
import { getTheme, palette } from '../constants/Colors';

export const createDictateButtonStyles = (isDark: boolean) => {
  const theme = getTheme(isDark ? 'dark' : 'light');

  return StyleSheet.create({
    button: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minHeight: 36,
      paddingHorizontal: 14,
      borderRadius: 18,
      backgroundColor: theme.bubble,
    },
    recording: {
      backgroundColor: palette.error,
    },
    disabled: {
      opacity: 0.5,
    },
    label: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.text,
    },
    recordingLabel: {
      color: palette.white,
      fontVariant: ['tabular-nums'],
    },
  });
};
