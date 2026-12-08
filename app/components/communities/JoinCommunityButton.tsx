import React from 'react';
import { ActivityIndicator, Text, TouchableOpacity } from 'react-native';
import type { createCommunitiesScreenStyles } from '../../../styles/CommunitiesScreenStyles';

interface Props {
  joined: boolean;
  pending: boolean;
  /** Membership not known yet: shown, but can't be pressed. */
  disabled?: boolean;
  onPress: () => void;
  styles: ReturnType<typeof createCommunitiesScreenStyles>;
  /** Spinner color while a join/leave is broadcasting. */
  spinnerColor: string;
  communityTitle: string;
}

/** Join / Joined toggle, as on snapie.io's JoinCommunityButton. */
export const JoinCommunityButton: React.FC<Props> = ({
  joined,
  pending,
  disabled = false,
  onPress,
  styles,
  spinnerColor,
  communityTitle,
}) => (
  <TouchableOpacity
    style={[styles.joinButton, joined && styles.joinedButton, disabled && styles.joinButtonDisabled]}
    onPress={onPress}
    disabled={pending || disabled}
    accessibilityRole="button"
    accessibilityState={{ selected: joined, busy: pending, disabled }}
    accessibilityLabel={joined ? `Leave ${communityTitle}` : `Join ${communityTitle}`}
    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
  >
    {pending ? (
      <ActivityIndicator size="small" color={joined ? spinnerColor : styles.joinText.color} />
    ) : (
      <Text style={[styles.joinText, joined && styles.joinedText]}>{joined ? 'Joined' : 'Join'}</Text>
    )}
  </TouchableOpacity>
);
