import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { FontAwesome } from '@expo/vector-icons';
import { TermInfo, type WalletColors } from './walletUi';
import { useAvatar } from '../../../hooks/useAvatar';
import type { OutgoingDelegation } from '../../../utils/wallet';
import type { createWalletScreenStyles } from '../../../styles/WalletScreenStyles';

type WalletStyles = ReturnType<typeof createWalletScreenStyles>;

interface DelegationsCardProps {
    colors: WalletColors;
    styles: WalletStyles;
    /** null when the list hasn't loaded yet. */
    delegations: OutgoingDelegation[] | null;
    /** The last attempt to load delegations failed. */
    loadFailed?: boolean;
    onRetry?: () => void;
    receivedHivePower: number;
    onAdd: () => void;
    onEdit: (d: OutgoingDelegation) => void;
}

const DelegationRow: React.FC<{ d: OutgoingDelegation; colors: WalletColors; styles: WalletStyles; onPress: () => void }> = ({ d, colors, styles, onPress }) => {
    const { avatarUrl } = useAvatar(d.delegatee);
    return (
        <Pressable
            style={({ pressed }) => [styles.delegationRow, { opacity: pressed ? 0.7 : 1 }]}
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={`Delegating ${d.hp.toFixed(3)} HP to ${d.delegatee}. Tap to change or remove.`}
        >
            <ExpoImage source={avatarUrl ? { uri: avatarUrl } : undefined} style={styles.delegationAvatar} />
            <Text style={styles.delegationName} numberOfLines={1}>
                @{d.delegatee}
            </Text>
            <Text style={styles.delegationHp}>{d.hp.toFixed(3)} HP</Text>
            <FontAwesome name="pencil" size={13} color={colors.textSecondary} />
        </Pressable>
    );
};

export const DelegationsCard: React.FC<DelegationsCardProps> = ({
    colors,
    styles,
    delegations,
    loadFailed,
    onRetry,
    receivedHivePower,
    onAdd,
    onEdit,
}) => (
    <View style={styles.sectionCard}>
        <View style={styles.delegationsHeader}>
            <Text style={styles.sectionCardTitle}>DELEGATIONS</Text>
            <TermInfo term="delegation" color={colors.textSecondary} size={13} />
            <Pressable onPress={onAdd} hitSlop={8} style={styles.delegationsAdd} accessibilityRole="button" accessibilityLabel="Delegate Hive Power">
                <FontAwesome name="plus" size={12} color={colors.button} />
                <Text style={styles.delegationsAddText}>Delegate</Text>
            </Pressable>
        </View>

        {delegations === null ? (
            loadFailed ? (
                <Pressable onPress={onRetry} accessibilityRole="button">
                    <Text style={styles.sectionCardMuted}>
                        Couldn’t load your delegations. <Text style={styles.sectionCardRetry}>Retry</Text>
                    </Text>
                </Pressable>
            ) : (
                <Text style={styles.sectionCardMuted}>Loading delegations…</Text>
            )
        ) : delegations.length === 0 ? (
            <Text style={styles.sectionCardMuted}>You aren’t delegating any Hive Power.</Text>
        ) : (
            <View style={styles.delegationsList}>
                {delegations.map((d) => (
                    <DelegationRow key={d.delegatee} d={d} colors={colors} styles={styles} onPress={() => onEdit(d)} />
                ))}
            </View>
        )}

        {receivedHivePower > 0 && (
            <Text style={styles.delegationsReceived}>
                Others delegate {receivedHivePower.toFixed(3)} HP to you.
            </Text>
        )}
    </View>
);
