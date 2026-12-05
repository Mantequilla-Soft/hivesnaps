import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Modal, Pressable, Linking } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { FontAwesome } from '@expo/vector-icons';
import { useAccountBadges } from '../../../hooks/useAccountBadges';
import { badgePageUrl, type AccountBadge } from '../../../services/badgesService';
import { proxyImageUrl } from '../../../utils/proxyImageUrl';
import { createProfileScreenStyles } from '../../../styles/ProfileScreenStyles';

interface Props {
    username: string;
    colors: { textSecondary: string; buttonText: string };
    styles: ReturnType<typeof createProfileScreenStyles>;
}

/**
 * PeakD-style badge row (snapie.io's AccountBadges). A badge icon is
 * decorative, so one that fails to load is quietly dropped. Tap a badge for
 * its name and description, with a link to its PeakD page.
 */
export const AccountBadges: React.FC<Props> = ({ username, colors, styles }) => {
    const badges = useAccountBadges(username);
    const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
    const [selected, setSelected] = useState<AccountBadge | null>(null);

    const visible = badges.filter((b) => !failed.has(b.account));
    if (visible.length === 0) return null;

    return (
        <View style={styles.badgeRow} accessibilityLabel={`${visible.length} badges`}>
            {visible.map((badge) => (
                <TouchableOpacity
                    key={badge.account}
                    onPress={() => setSelected(badge)}
                    style={styles.badge}
                    accessibilityRole="button"
                    accessibilityLabel={badge.name}
                >
                    <ExpoImage
                        source={{ uri: proxyImageUrl(badge.image) }}
                        style={styles.badgeIcon}
                        contentFit="cover"
                        onError={() => setFailed((prev) => new Set(prev).add(badge.account))}
                    />
                </TouchableOpacity>
            ))}

            <Modal visible={selected !== null} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
                {/* Backdrop and card are not accessibility elements: otherwise
                    VoiceOver sees one "Close" element covering the card and
                    can't reach its contents. The close button handles that. */}
                <Pressable style={styles.badgeBackdrop} onPress={() => setSelected(null)} accessible={false}>
                    {selected && (
                        <Pressable style={styles.badgeCard} accessible={false}>
                            <TouchableOpacity
                                onPress={() => setSelected(null)}
                                style={styles.badgeClose}
                                hitSlop={10}
                                accessibilityRole="button"
                                accessibilityLabel="Close"
                            >
                                <FontAwesome name="times" size={18} color={colors.textSecondary} />
                            </TouchableOpacity>
                            <ExpoImage source={{ uri: proxyImageUrl(selected.image) }} style={styles.badgeCardIcon} contentFit="cover" />
                            <Text style={styles.badgeName}>{selected.name}</Text>
                            {selected.about ? (
                                <Text style={styles.badgeAbout}>{selected.about}</Text>
                            ) : null}
                            <TouchableOpacity
                                onPress={() => Linking.openURL(badgePageUrl(selected.account)).catch(() => {})}
                                style={styles.badgeLink}
                                accessibilityRole="link"
                            >
                                <Text style={styles.badgeLinkText}>View on PeakD</Text>
                                <FontAwesome name="external-link" size={12} color={colors.buttonText} />
                            </TouchableOpacity>
                        </Pressable>
                    )}
                </Pressable>
            </Modal>
        </View>
    );
};
