import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { FontAwesome } from '@expo/vector-icons';
import { TermInfo, type WalletColors } from './walletUi';
import type { createWalletScreenStyles } from '../../../styles/WalletScreenStyles';
import type { SavingsWithdrawal } from '../../../utils/wallet';

interface SavingsCardProps {
    colors: WalletColors;
    styles: ReturnType<typeof createWalletScreenStyles>;
    savingsHive: number;
    savingsHbd: number;
    hbdInterestRate: number;
    pendingHbdInterest: number;
    nextInterestPayout: Date | null;
    /** null when the list hasn't loaded yet. */
    withdrawals: SavingsWithdrawal[] | null;
    /** The last attempt to load withdrawals failed. */
    loadFailed?: boolean;
    onRetry?: () => void;
    /** Interest is due and there's liquid HBD for the token deposit that triggers it. */
    canCollectInterest?: boolean;
    onCollectInterest?: () => void;
    onDeposit: () => void;
    onWithdraw: () => void;
    onCancelWithdrawal: (w: SavingsWithdrawal) => void;
}

const formatDate = (d: Date): string =>
    d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export const SavingsCard: React.FC<SavingsCardProps> = ({
    colors,
    styles,
    savingsHive,
    savingsHbd,
    hbdInterestRate,
    pendingHbdInterest,
    nextInterestPayout,
    withdrawals,
    loadFailed,
    onRetry,
    canCollectInterest,
    onCollectInterest,
    onDeposit,
    onWithdraw,
    onCancelWithdrawal,
}) => {
    const hasSavings = savingsHive > 0 || savingsHbd > 0;
    const payoutReady = nextInterestPayout ? nextInterestPayout.getTime() <= Date.now() : false;

    return (
        <View style={styles.sectionCard}>
            <View style={styles.savingsHeader}>
                <Text style={styles.sectionCardTitle}>SAVINGS</Text>
                <TermInfo term="savings" color={colors.textSecondary} size={13} />
                {hbdInterestRate > 0 && (
                    <View style={styles.savingsAprPill}>
                        <Text style={styles.savingsAprText}>
                            {hbdInterestRate.toFixed(hbdInterestRate % 1 ? 1 : 0)}% APR on HBD
                        </Text>
                    </View>
                )}
            </View>

            <View style={styles.savingsBalances}>
                <View style={styles.savingsBalanceItem}>
                    <Text style={styles.savingsValue}>{savingsHbd.toFixed(3)}</Text>
                    <Text style={styles.savingsLabel}>HBD</Text>
                </View>
                <View style={styles.savingsDivider} />
                <View style={styles.savingsBalanceItem}>
                    <Text style={styles.savingsValue}>{savingsHive.toFixed(3)}</Text>
                    <Text style={styles.savingsLabel}>HIVE</Text>
                </View>
            </View>

            {savingsHbd > 0 && (
                <Text style={styles.savingsInterest}>
                    Interest earned so far: <Text style={styles.savingsInterestAmount}>≈ {pendingHbdInterest.toFixed(3)} HBD</Text>
                    {nextInterestPayout
                        ? payoutReady
                            ? canCollectInterest
                                ? '. Ready to collect.'
                                : '. It’s paid with your next HBD savings deposit or withdrawal.'
                            : `. Paid out after ${formatDate(nextInterestPayout)}.`
                        : ''}
                </Text>
            )}

            {canCollectInterest && onCollectInterest && (
                <Pressable
                    style={({ pressed }) => [styles.savingsCollect, { opacity: pressed ? 0.7 : 1 }]}
                    onPress={onCollectInterest}
                    accessibilityRole="button"
                    accessibilityLabel={`Collect about ${pendingHbdInterest.toFixed(3)} HBD of savings interest`}
                >
                    <FontAwesome name="download" size={13} color={colors.button} />
                    <Text style={styles.savingsCollectText}>Collect interest</Text>
                </Pressable>
            )}

            {withdrawals === null && loadFailed && (
                <Pressable onPress={onRetry} style={styles.savingsRetry} accessibilityRole="button">
                    <Text style={styles.sectionCardMuted}>
                        Couldn’t load pending withdrawals. <Text style={styles.sectionCardRetry}>Retry</Text>
                    </Text>
                </Pressable>
            )}

            {withdrawals && withdrawals.length > 0 && (
                <View style={styles.savingsWithdrawals}>
                    <Text style={styles.savingsSubTitle}>Pending withdrawals</Text>
                    {withdrawals.map((w) => (
                        <View key={w.requestId} style={styles.savingsWithdrawalRow}>
                            <FontAwesome name="clock-o" size={14} color={colors.icon} />
                            <View style={styles.savingsWithdrawalText}>
                                <Text style={styles.savingsWithdrawalAmount}>
                                    {w.amount.toFixed(3)} {w.currency}
                                </Text>
                                <Text style={styles.savingsWithdrawalMeta}>
                                    {w.complete ? `Arrives ${formatDate(w.complete)}` : 'Pending'}
                                </Text>
                            </View>
                            <Pressable
                                onPress={() => onCancelWithdrawal(w)}
                                hitSlop={8}
                                accessibilityRole="button"
                                accessibilityLabel={`Cancel withdrawal of ${w.amount.toFixed(3)} ${w.currency}`}
                            >
                                <Text style={styles.savingsCancelText}>Cancel</Text>
                            </Pressable>
                        </View>
                    ))}
                </View>
            )}

            <View style={styles.savingsButtons}>
                <Pressable
                    style={styles.savingsButton}
                    onPress={onDeposit}
                    accessibilityRole="button"
                >
                    <Text style={styles.savingsButtonText}>Deposit</Text>
                </Pressable>
                <Pressable
                    style={[styles.savingsButton, styles.savingsButtonOutline, !hasSavings && styles.savingsButtonDisabled]}
                    onPress={onWithdraw}
                    disabled={!hasSavings}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !hasSavings }}
                >
                    <Text style={[styles.savingsButtonText, styles.savingsButtonOutlineText]}>Withdraw</Text>
                </Pressable>
            </View>
        </View>
    );
};
