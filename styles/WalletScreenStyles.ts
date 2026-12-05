import { StyleSheet } from 'react-native';
import { getTheme, palette } from '../constants/Colors';

export const createWalletScreenStyles = (isDark: boolean) => {
    const theme = getTheme(isDark ? 'dark' : 'light');

    return StyleSheet.create({
        safeArea: {
            flex: 1,
            backgroundColor: theme.background,
        },
        container: {
            flex: 1,
            backgroundColor: theme.background,
        },
        header: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 16,
            paddingVertical: 12,
            borderBottomWidth: 1,
            borderBottomColor: theme.border,
        },
        backButton: {
            padding: 8,
            marginRight: 8,
        },
        headerTitle: {
            fontSize: 20,
            fontWeight: 'bold',
            color: theme.text,
        },
        scroll: {
            flex: 1,
        },
        scrollContent: {
            padding: 16,
            paddingBottom: 40,
        },
        // Balance card
        balanceCard: {
            borderRadius: 16,
            padding: 20,
            marginBottom: 20,
            backgroundColor: theme.bubble,
        },
        balanceCardTitle: {
            fontSize: 13,
            fontWeight: '600',
            color: theme.textSecondary,
            marginBottom: 14,
            textTransform: 'uppercase',
            letterSpacing: 0.5,
        },
        balanceRow: {
            flexDirection: 'row',
            justifyContent: 'space-between',
        },
        balanceItem: {
            alignItems: 'center',
            flex: 1,
        },
        balanceValue: {
            fontSize: 20,
            fontWeight: 'bold',
            color: theme.text,
        },
        balanceLabel: {
            fontSize: 12,
            color: theme.textSecondary,
            marginTop: 4,
        },
        balanceDivider: {
            width: 1,
            backgroundColor: theme.border,
            marginHorizontal: 8,
        },
        // Action grid
        sectionTitle: {
            fontSize: 14,
            fontWeight: '600',
            color: theme.textSecondary,
            marginBottom: 12,
            textTransform: 'uppercase',
            letterSpacing: 0.5,
        },
        actionsGrid: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 20,
        },
        actionCard: {
            width: '47.5%',
            borderRadius: 12,
            padding: 16,
            backgroundColor: theme.bubble,
            alignItems: 'center',
            gap: 10,
        },
        actionIconWrap: {
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: theme.background,
            justifyContent: 'center',
            alignItems: 'center',
        },
        actionLabel: {
            fontSize: 14,
            fontWeight: '600',
            color: theme.text,
            textAlign: 'center',
        },
        actionSubLabel: {
            fontSize: 11,
            color: theme.textSecondary,
            textAlign: 'center',
            marginTop: -4,
        },
        // Power down status
        powerDownCard: {
            borderRadius: 12,
            padding: 16,
            marginBottom: 20,
            backgroundColor: theme.warningBoxBackground,
        },
        powerDownCardHeader: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            marginBottom: 6,
        },
        powerDownCardTitle: {
            fontSize: 14,
            fontWeight: '600',
            color: theme.text,
        },
        powerDownCardText: {
            fontSize: 13,
            color: theme.textSecondary,
            lineHeight: 18,
        },
        // Loading / error
        loadingContainer: {
            flex: 1,
            justifyContent: 'center',
            alignItems: 'center',
            padding: 40,
        },
        loadingText: {
            fontSize: 14,
            color: theme.textSecondary,
            marginTop: 12,
        },
        // Inline key input inside modals
        keyInputSection: {
            marginTop: 16,
        },
        keyInputLabel: {
            fontSize: 14,
            fontWeight: '600',
            color: theme.text,
            marginBottom: 6,
        },
        keyInputContainer: {
            borderWidth: 1,
            borderRadius: 8,
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderColor: theme.inputBorder,
            backgroundColor: theme.background,
        },
        keyInput: {
            fontSize: 14,
            minHeight: 40,
            color: theme.text,
        },
        biometricNotice: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            marginTop: 16,
            padding: 12,
            borderRadius: 8,
            backgroundColor: theme.infoBoxBackground,
        },
        biometricNoticeText: {
            fontSize: 13,
            color: theme.textSecondary,
            flex: 1,
        },
        // Inline layout bits of the screen
        refreshSpinner: { marginLeft: 'auto' },
        rewardsBannerWrap: { marginHorizontal: -12, marginTop: -8, marginBottom: 16 },
        balanceLabelRow: { flexDirection: 'row', alignItems: 'center' },
        // Savings and delegations cards
        sectionCard: { borderRadius: 16, padding: 20, marginBottom: 20, backgroundColor: theme.bubble },
        sectionCardTitle: { fontSize: 13, fontWeight: '600', letterSpacing: 0.5, color: theme.textSecondary },
        sectionCardMuted: { fontSize: 13, color: theme.textSecondary },
        sectionCardRetry: { color: theme.button, fontWeight: '600' },
        savingsHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
        savingsAprPill: {
            marginLeft: 'auto',
            borderRadius: 10,
            paddingHorizontal: 8,
            paddingVertical: 3,
            backgroundColor: theme.infoBoxBackground,
        },
        savingsAprText: { fontSize: 11, fontWeight: '600', color: theme.text },
        savingsBalances: { flexDirection: 'row' },
        savingsBalanceItem: { flex: 1, alignItems: 'center' },
        savingsValue: { fontSize: 20, fontWeight: 'bold', color: theme.text },
        savingsLabel: { fontSize: 12, marginTop: 4, color: theme.textSecondary },
        savingsDivider: { width: 1, marginHorizontal: 8, backgroundColor: theme.inputBorder },
        savingsInterest: { fontSize: 13, lineHeight: 18, marginTop: 14, color: theme.textSecondary },
        savingsInterestAmount: { color: theme.text, fontWeight: '600' },
        savingsCollect: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            borderWidth: 1,
            borderRadius: 8,
            paddingVertical: 8,
            marginTop: 12,
            borderColor: theme.button,
        },
        savingsCollectText: { fontSize: 14, fontWeight: '600', color: theme.button },
        savingsRetry: { marginTop: 14 },
        savingsWithdrawals: { marginTop: 14, gap: 8 },
        savingsSubTitle: { fontSize: 13, fontWeight: '600', color: theme.text },
        savingsWithdrawalRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            borderWidth: 1,
            borderRadius: 8,
            padding: 10,
            borderColor: theme.inputBorder,
        },
        savingsWithdrawalText: { flex: 1 },
        savingsWithdrawalAmount: { fontSize: 14, fontWeight: '600', color: theme.text },
        savingsWithdrawalMeta: { fontSize: 12, marginTop: 2, color: theme.textSecondary },
        savingsCancelText: { fontSize: 13, fontWeight: '600', color: theme.error },
        savingsButtons: { flexDirection: 'row', gap: 8, marginTop: 16 },
        savingsButton: { flex: 1, borderRadius: 8, paddingVertical: 10, alignItems: 'center', backgroundColor: theme.button },
        savingsButtonOutline: { backgroundColor: 'transparent', borderWidth: 1, borderColor: theme.buttonInactive },
        savingsButtonDisabled: { opacity: 0.5 },
        savingsButtonText: { fontSize: 14, fontWeight: '600', color: theme.buttonText },
        savingsButtonOutlineText: { color: theme.text },
        delegationsHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
        delegationsAdd: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 4 },
        delegationsAddText: { fontSize: 13, fontWeight: '700', color: theme.button },
        delegationsList: { gap: 8 },
        delegationRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            borderWidth: 1,
            borderRadius: 8,
            padding: 10,
            borderColor: theme.inputBorder,
        },
        delegationAvatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: theme.inputBorder },
        delegationName: { flex: 1, fontSize: 14, fontWeight: '500', color: theme.text },
        delegationHp: { fontSize: 14, fontWeight: '600', color: theme.text },
        delegationsReceived: { fontSize: 12, marginTop: 12, color: theme.textSecondary },
    });
};

export { palette };
