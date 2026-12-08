import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { communityAvatarUrl, formatMemberCount } from '../../../services/communityService';
import type { createCommunitiesScreenStyles } from '../../../styles/CommunitiesScreenStyles';
import { JoinCommunityButton } from './JoinCommunityButton';

interface Props {
  name: string;
  title: string;
  about?: string;
  subscribers?: number;
  /** e.g. "admin", shown on the Joined tab for roles above member. */
  role?: string;
  joined: boolean;
  pending: boolean;
  /** Join/Leave can't be pressed yet (membership still unknown). */
  joinDisabled?: boolean;
  /** Hidden when signed out: there's no one to join as. */
  showJoin: boolean;
  onPress: () => void;
  onToggleJoin: () => void;
  styles: ReturnType<typeof createCommunitiesScreenStyles>;
  spinnerColor: string;
}

const SHOWN_ROLES = new Set(['owner', 'admin', 'mod']);

function metaLine(subscribers?: number, role?: string): string {
  const parts: string[] = [];
  if (typeof subscribers === 'number') parts.push(`${formatMemberCount(subscribers)} members`);
  if (role && SHOWN_ROLES.has(role)) parts.push(role === 'mod' ? 'Moderator' : role[0].toUpperCase() + role.slice(1));
  return parts.join(' · ');
}

export const CommunityRow: React.FC<Props> = React.memo(
  ({ name, title, about, subscribers, role, joined, pending, joinDisabled, showJoin, onPress, onToggleJoin, styles, spinnerColor }) => {
    const meta = metaLine(subscribers, role);
    return (
      <TouchableOpacity style={styles.row} onPress={onPress} accessibilityRole="button" accessibilityLabel={`Open ${title}`}>
        <ExpoImage source={{ uri: communityAvatarUrl(name) }} style={styles.avatar} cachePolicy="memory-disk" />
        <View style={styles.rowBody}>
          <Text style={styles.rowTitle} numberOfLines={1}>{title}</Text>
          {about ? <Text style={styles.rowAbout} numberOfLines={2}>{about}</Text> : null}
          {meta ? <Text style={styles.rowMeta}>{meta}</Text> : null}
        </View>
        {showJoin && (
          <JoinCommunityButton
            joined={joined}
            pending={pending}
            disabled={joinDisabled}
            onPress={onToggleJoin}
            styles={styles}
            spinnerColor={spinnerColor}
            communityTitle={title}
          />
        )}
      </TouchableOpacity>
    );
  }
);
CommunityRow.displayName = 'CommunityRow';
