import React, { useEffect, useMemo, useState } from 'react';
import {
    View,
    Text,
    TextInput,
    Pressable,
    ScrollView,
    ActivityIndicator,
    Alert,
    KeyboardAvoidingView,
    Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FontAwesome } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../store/context';
import { useWalletOperations } from '../../hooks/useWalletOperations';
import { usePointsSummary } from '../../hooks/usePointsSummary';
import { AuthCancelledError } from '../../services/LocalAuthService';
import {
    recordPendingPurchase,
    getPendingPurchaseTxids,
    resumePendingPurchases,
    verifyPointsPurchase,
    PurchaseResult,
} from '../../services/pointsService';
import {
    POINTS_PER_HBD,
    MIN_PURCHASE_HBD,
    MAX_PURCHASE_HBD,
    PURCHASE_PRESETS_HBD,
    POINTS_RECEIVING_ACCOUNT,
    PURCHASE_MEMO,
    hbdToPoints,
} from '../../utils/pointsConfig';
import { createBuyPointsScreenStyles } from '../../styles/BuyPointsScreenStyles';

type Stage = 'idle' | 'broadcasting' | 'verifying';

/** User-facing copy for a resolved (non-'unverified') purchase outcome. */
function describeResult(result: PurchaseResult): { title: string; message: string } {
    switch (result.status) {
        case 'credited':
            return {
                title: `+${result.pointsCredited.toLocaleString()} points!`,
                message: `New balance: ${result.balance.toLocaleString()} points.`,
            };
        case 'duplicate':
            return { title: 'Already credited', message: 'That transfer was already applied to your balance.' };
        case 'out_of_range':
            return {
                title: 'Amount out of range',
                message: `Purchases must be between ${MIN_PURCHASE_HBD} and ${MAX_PURCHASE_HBD} HBD.`,
            };
        default:
            return { title: '', message: '' };
    }
}

const BuyPointsScreen = (): React.JSX.Element => {
    const theme = useTheme();
    const styles = useMemo(() => createBuyPointsScreenStyles(theme.isDark), [theme.isDark]);
    const router = useRouter();
    const { currentUsername } = useAuth();
    const { summary } = usePointsSummary(currentUsername);
    const { transfer, checkStoredKeyAvailable } = useWalletOperations(currentUsername);

    const [hasStoredKey, setHasStoredKey] = useState<boolean | null>(null);
    const [activeKeyInput, setActiveKeyInput] = useState('');
    const [selectedPreset, setSelectedPreset] = useState<number | null>(PURCHASE_PRESETS_HBD[0] ?? null);
    const [customAmount, setCustomAmount] = useState('');
    const [stage, setStage] = useState<Stage>('idle');
    // Every txid still awaiting verification — a list, not a single slot, so
    // retrying never silently drops an earlier unverified purchase (real HBD
    // already sent) the moment another one is recorded.
    const [pendingTxids, setPendingTxids] = useState<string[]>([]);
    const [isResuming, setIsResuming] = useState(false);

    useEffect(() => {
        checkStoredKeyAvailable().then(setHasStoredKey);
    }, [checkStoredKeyAvailable]);

    const refreshPendingTxids = async (): Promise<void> => {
        if (!currentUsername) return;
        setPendingTxids(await getPendingPurchaseTxids(currentUsername));
    };

    // Resumes every purchase that broadcast successfully on a previous app
    // session (or earlier in this one) but never finished verifying (app
    // killed, network dropped, right after real HBD left the wallet).
    // Also used by the "Retry verification" action below.
    const resumeAndReport = async (): Promise<void> => {
        if (!currentUsername) return;
        setIsResuming(true);
        try {
            const results = await resumePendingPurchases(currentUsername);
            const resolved = results.filter(r => r.status !== 'unverified');
            if (resolved.length > 0) {
                const title = resolved.length === 1 ? describeResult(resolved[0]).title : 'Pending purchases resolved';
                const message = resolved.map(r => describeResult(r).message).join('\n');
                Alert.alert(title, message);
            }
        } finally {
            await refreshPendingTxids();
            setIsResuming(false);
        }
    };

    useEffect(() => {
        if (!currentUsername) return;
        let cancelled = false;
        (async () => {
            const existing = await getPendingPurchaseTxids(currentUsername);
            if (cancelled) return;
            setPendingTxids(existing);
            if (existing.length > 0) await resumeAndReport();
        })();
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentUsername]);

    const handleRetryVerification = (): void => { void resumeAndReport(); };

    const isBusy = stage !== 'idle' || isResuming;
    // A comma decimal (locale keyboards), trailing junk ("5abc"), or
    // scientific notation ("1e2") must never silently change what gets
    // transferred — parseFloat accepts all three. The 3-decimal cap also
    // keeps this preview equal to what toFixed(3) actually sends.
    const normalizedCustom = customAmount.trim().replace(',', '.');
    const hbdAmount = customAmount
        ? (/^\d+(\.\d{1,3})?$/.test(normalizedCustom) ? Number(normalizedCustom) : NaN)
        : selectedPreset ?? 0;
    const isValidAmount = Number.isFinite(hbdAmount) && hbdAmount >= MIN_PURCHASE_HBD && hbdAmount <= MAX_PURCHASE_HBD;
    const pointsPreview = useMemo(() => (isValidAmount ? hbdToPoints(hbdAmount) : 0), [isValidAmount, hbdAmount]);
    // Blocked while any purchase is still pending verification — letting a
    // new one through here is exactly how an earlier unverified txid used
    // to get buried.
    const canSubmit =
        isValidAmount && !isBusy && pendingTxids.length === 0 && hasStoredKey !== null && (hasStoredKey || activeKeyInput.trim().length > 0);

    const pickPreset = (hbd: number): void => {
        setSelectedPreset(hbd);
        setCustomAmount('');
    };

    const handleBuy = async (): Promise<void> => {
        if (!currentUsername || !isValidAmount || isBusy || pendingTxids.length > 0) return;

        setStage('broadcasting');
        // Tracked separately from `stage` so the catch block below can tell
        // "broadcast never happened, safe to say try again" apart from
        // "HBD already left the wallet, do not say try again".
        let broadcastTxid: string | null = null;
        // Whether recordPendingPurchase actually persisted — if it didn't
        // (a rare AsyncStorage failure), "tap Retry verification" is a false
        // promise: there's nothing in storage for that action to find. The
        // user must be told to save the txid themselves instead.
        let persisted = false;
        try {
            const txid = await transfer(
                POINTS_RECEIVING_ACCOUNT,
                hbdAmount.toFixed(3),
                'HBD',
                PURCHASE_MEMO,
                hasStoredKey ? undefined : activeKeyInput.trim()
            );
            broadcastTxid = txid;

            // Persisted BEFORE verification so a crash/kill between here and
            // the result below still leaves a record we can resume from.
            // Caught locally (not left to the outer catch) so a storage
            // failure still lets the immediate verification below run —
            // that's the one chance to resolve this without relying on
            // the pending-purchase record at all.
            try {
                await recordPendingPurchase(currentUsername, txid);
                persisted = true;
            } catch (persistErr) {
                console.error('[BuyPointsScreen] Failed to persist pending purchase — verifying immediately as a best effort:', persistErr);
            }
            await refreshPendingTxids();

            setStage('verifying');
            const result = await verifyPointsPurchase(currentUsername, txid);
            await refreshPendingTxids();

            if (result.status === 'unverified') {
                if (persisted) {
                    Alert.alert(
                        'Could not verify the transfer yet',
                        'Reopen this screen or tap Retry verification below to check again. If it never confirms, contact support with your transaction ID.'
                    );
                } else {
                    Alert.alert(
                        "Transfer sent — couldn't save for automatic retry",
                        `Your HBD transfer broadcast successfully (txid: ${txid}) but we couldn't verify it yet, and couldn't save it to check again automatically. Save this transaction ID and contact support if it doesn't appear in your balance soon.`
                    );
                }
            } else {
                const { title, message } = describeResult(result);
                Alert.alert(title, message);
                setCustomAmount('');
                setActiveKeyInput('');
            }
        } catch (err) {
            if (err instanceof AuthCancelledError) return;
            if (broadcastTxid && persisted) {
                // The transfer already broadcast — HBD already left the
                // wallet — so this must never read as "nothing happened,
                // try again" or it invites a second, separate payment.
                Alert.alert(
                    'Transfer sent — verification pending',
                    `Your HBD transfer broadcast successfully (txid: ${broadcastTxid}) but couldn't be verified yet. Do not pay again — tap Retry verification below to check again.`
                );
            } else if (broadcastTxid) {
                // Same situation, but nothing was saved to retry from —
                // "tap Retry verification" would be a false promise here.
                Alert.alert(
                    "Transfer sent — couldn't save for automatic retry",
                    `Your HBD transfer broadcast successfully (txid: ${broadcastTxid}) but verification failed and we couldn't save it to check again automatically. Do not pay again — save this transaction ID and contact support if it doesn't appear in your balance soon.`
                );
            } else {
                Alert.alert('Purchase failed', err instanceof Error ? err.message : 'Please try again.');
            }
        } finally {
            setStage('idle');
        }
    };

    return (
        <SafeAreaView style={styles.container} edges={['top']}>
            <View style={styles.header}>
                <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Go back">
                    <FontAwesome name="chevron-left" size={18} color={theme.text} />
                </Pressable>
                <Text style={styles.headerTitle}>Buy Points</Text>
                <View style={styles.headerSpacer} />
            </View>

            <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
                <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
                    <Text style={styles.subtitle}>
                        {POINTS_PER_HBD} points per HBD. Paid via a normal Hive transfer to @{POINTS_RECEIVING_ACCOUNT}.
                    </Text>
                    <Text style={styles.balanceText}>
                        Current balance: {summary ? summary.balance.toLocaleString() : '—'} points
                    </Text>

                    {pendingTxids.length > 0 && (
                        <View style={styles.noticeBox}>
                            <FontAwesome name="exclamation-triangle" size={14} color={theme.icon} />
                            <View style={styles.flex}>
                                <Text style={styles.noticeText}>
                                    {isResuming
                                        ? 'Confirming your transfer…'
                                        : `We couldn't confirm ${pendingTxids.length > 1 ? `${pendingTxids.length} recent transfers` : 'a recent transfer'} yet. Reopen this screen later, or retry now below. If HBD left your wallet and this doesn't clear, contact support with ${pendingTxids.length > 1 ? 'these transaction IDs' : 'this transaction ID'}: ${pendingTxids.join(', ')}.`}
                                </Text>
                                {!isResuming && (
                                    <Pressable onPress={handleRetryVerification} disabled={isBusy} accessibilityRole="button" accessibilityLabel="Retry verification">
                                        <Text style={styles.retryText}>Retry verification</Text>
                                    </Pressable>
                                )}
                            </View>
                        </View>
                    )}

                    <View style={styles.card}>
                        <Text style={styles.cardLabel}>AMOUNT (HBD)</Text>
                        <View style={styles.presetRow}>
                            {PURCHASE_PRESETS_HBD.map(hbd => {
                                const active = selectedPreset === hbd && !customAmount;
                                return (
                                    <Pressable
                                        key={hbd}
                                        onPress={() => pickPreset(hbd)}
                                        disabled={isBusy}
                                        style={[styles.presetButton, active && styles.presetButtonActive]}
                                    >
                                        <Text style={[styles.presetButtonText, active && styles.presetButtonTextActive]}>
                                            {hbd} HBD
                                        </Text>
                                    </Pressable>
                                );
                            })}
                        </View>

                        <TextInput
                            style={styles.input}
                            placeholder={`Custom amount (${MIN_PURCHASE_HBD}–${MAX_PURCHASE_HBD} HBD)`}
                            placeholderTextColor={theme.textSecondary}
                            value={customAmount}
                            onChangeText={text => { setCustomAmount(text); setSelectedPreset(null); }}
                            keyboardType="decimal-pad"
                            editable={!isBusy}
                        />

                        <View style={styles.previewRow}>
                            <View style={styles.previewLabel}>
                                <FontAwesome name="star" size={14} color={theme.icon} />
                                <Text style={styles.previewLabelText}>You&apos;ll receive</Text>
                            </View>
                            <Text style={styles.previewValue}>
                                {isValidAmount ? `${pointsPreview.toLocaleString()} points` : '—'}
                            </Text>
                        </View>

                        {hasStoredKey === false && (
                            <View style={styles.field}>
                                <Text style={styles.fieldLabel}>Active Key</Text>
                                <TextInput
                                    style={styles.keyInput}
                                    placeholder="5K..."
                                    placeholderTextColor={theme.textSecondary}
                                    value={activeKeyInput}
                                    onChangeText={setActiveKeyInput}
                                    secureTextEntry
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    editable={!isBusy}
                                />
                            </View>
                        )}
                        {hasStoredKey === true && (
                            <View style={styles.biometricNotice}>
                                <FontAwesome name="lock" size={14} color={theme.icon} />
                                <Text style={styles.biometricText}>Secured by biometrics</Text>
                            </View>
                        )}

                        <Pressable
                            style={[styles.buyButton, canSubmit && styles.buyButtonEnabled]}
                            onPress={handleBuy}
                            disabled={!canSubmit}
                        >
                            {isBusy ? (
                                <>
                                    <ActivityIndicator size="small" color={canSubmit ? theme.buttonText : theme.text} />
                                    <Text style={[styles.buyButtonText, canSubmit && styles.buyButtonTextEnabled]}>
                                        {stage === 'broadcasting' ? 'Waiting for approval…' : stage === 'verifying' ? 'Verifying…' : 'Confirming…'}
                                    </Text>
                                </>
                            ) : (
                                <Text style={[styles.buyButtonText, canSubmit && styles.buyButtonTextEnabled]}>
                                    Buy {isValidAmount ? pointsPreview.toLocaleString() : ''} Points
                                </Text>
                            )}
                        </Pressable>

                        <Text style={styles.disclaimer}>
                            Hive transfers can&apos;t be reversed — double-check the amount before confirming. Points are
                            non-refundable and can only be spent inside Snapie.
                        </Text>
                    </View>
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
};

export default BuyPointsScreen;

