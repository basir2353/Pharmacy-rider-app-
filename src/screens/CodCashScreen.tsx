import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { launchImageLibrary } from 'react-native-image-picker';

import { Card, PrimaryButton } from '../components/ui';
import { useI18n } from '../context/I18nContext';
import { useTheme } from '../context/ThemeContext';
import {
  isTransportFailure,
  loadCodDiscrepancies,
  loadCodSubmissions,
  loadCodWallet,
  loadDailySettlementPreview,
  loadDailySettlements,
  reportCodDiscrepancy,
  submitCodCash,
  submitDailySettlement,
  type CodDailySettlementPreview,
  type CodDailySettlementRow,
  type CodDiscrepancyCategory,
  type CodDiscrepancyRow,
} from '../lib/api';
import { useCurrencyConfig } from '../lib/currency';
import { formatMoney } from '../lib/orderStatus';
import { codBusinessDate, matchesSettlementScope } from '../lib/codPresentation';
import type { AppColors } from '../theme';
import { radii, spacing, typography } from '../theme';
import type { AppStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<AppStackParamList, 'CodCash'>;

const DISCREPANCY_CATEGORIES: Array<{ value: CodDiscrepancyCategory; label: string }> = [
  { value: 'short_cash', label: 'Short cash' },
  { value: 'excess_cash', label: 'Excess cash' },
  { value: 'missing_collection', label: 'Missing collection' },
  { value: 'incorrect_amount', label: 'Incorrect amount' },
  { value: 'duplicate_tx', label: 'Duplicate tx' },
];

export function CodCashScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { colors } = useTheme();
  useCurrencyConfig();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState('');
  const [dataReady, setDataReady] = useState(false);
  const actionInFlight = useRef(false);
  const [unsubmittedTotal, setUnsubmittedTotal] = useState(0);
  const [totalCollected, setTotalCollected] = useState(0);
  const [submittedPending, setSubmittedPending] = useState(0);
  const [reconciledTotal, setReconciledTotal] = useState(0);
  const [eligible, setEligible] = useState<
    Array<{ orderNumber: string; collectedAmount: number; collectedAt: string; customerName: string; storeId: string; storeName: string }>
  >([]);
  const [stores, setStores] = useState<Array<{ id: string; name: string }>>([]);
  const [storeId, setStoreId] = useState('');
  const [businessDate, setBusinessDate] = useState('');
  const [businessDates, setBusinessDates] = useState<string[]>([]);
  const selectedStore = useRef('');
  const selectedDate = useRef('');
  const refreshVersion = useRef(0);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [submissions, setSubmissions] = useState<
    Array<{
      id: string;
      reference: string;
      amount: number;
      status: string;
      createdAt: string;
      orderNumbers: string[];
    }>
  >([]);
  const [settlementPreview, setSettlementPreview] = useState<CodDailySettlementPreview | null>(null);
  const [settlements, setSettlements] = useState<CodDailySettlementRow[]>([]);
  const [settlementNote, setSettlementNote] = useState('');
  const [discrepancies, setDiscrepancies] = useState<CodDiscrepancyRow[]>([]);
  const [discCategory, setDiscCategory] = useState<CodDiscrepancyCategory>('short_cash');
  const [discOrderNumber, setDiscOrderNumber] = useState('');
  const [discExplanation, setDiscExplanation] = useState('');
  const [discEvidence, setDiscEvidence] = useState<{ uri: string; type?: string; fileName?: string } | null>(null);

  const refresh = useCallback(async (preferredStore?: string, preferredDate?: string) => {
    const version = ++refreshVersion.current;
    setLoading(true);
    setDataReady(false);
    setError('');
    try {
      const warnings: string[] = [];
      const [wallet, history, settlementList, discList] = await Promise.all([
        loadCodWallet(),
        loadCodSubmissions(),
        loadDailySettlements().catch(() => {
          warnings.push('Settlement history could not be refreshed.');
          return [] as CodDailySettlementRow[];
        }),
        loadCodDiscrepancies().catch(() => {
          warnings.push('Discrepancies could not be refreshed.');
          return [] as CodDiscrepancyRow[];
        }),
      ]);
      const availableStores = wallet.stores ?? [];
      const requested = preferredStore ?? selectedStore.current;
      const nextStore = availableStores.some((s) => s.id === requested) ? requested : availableStores[0]?.id || '';
      const today = codBusinessDate(new Date());
      const dates = [...new Set([
        today,
        ...[...wallet.eligible, ...wallet.submitted].filter((r) => r.storeId === nextStore).map((r) => codBusinessDate(r.collectedAt)),
        ...settlementList.filter((r) => r.storeId === nextStore).map((r) => r.settlementDate),
      ])].sort().reverse();
      const requestedDate = preferredDate ?? selectedDate.current;
      const nextDate = dates.includes(requestedDate) ? requestedDate : today;
      let preview = nextStore ? await loadDailySettlementPreview(nextDate, nextStore).catch(() => {
        warnings.push('Settlement preview could not be refreshed.');
        return null;
      }) : null;
      if (preview && !matchesSettlementScope(preview, nextStore, nextDate)) {
        warnings.push('Settlement preview does not match the selected pharmacy and date.');
        preview = null;
      }
      if (version !== refreshVersion.current) return;
      if (selectedStore.current !== nextStore || selectedDate.current !== nextDate) setSettlementNote('');
      selectedStore.current = nextStore;
      selectedDate.current = nextDate;
      setStoreId(nextStore);
      setBusinessDate(nextDate);
      setBusinessDates(dates);
      setStores(availableStores);
      setUnsubmittedTotal(wallet.unsubmittedTotal);
      setTotalCollected(wallet.totalCollected ?? wallet.unsubmittedTotal);
      setSubmittedPending(wallet.submittedPending ?? 0);
      setReconciledTotal(wallet.reconciledTotal ?? 0);
      setEligible(wallet.eligible);
      setSubmissions(history);
      setSettlementPreview(preview);
      setSettlements(settlementList);
      setDiscrepancies(discList);
      setSelected({});
      setError(warnings.join(' '));
      setDataReady(true);
    } catch (err) {
      if (version === refreshVersion.current) setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      if (version === refreshVersion.current) setLoading(false);
    }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const selectedNumbers = eligible.filter((row) => row.storeId === storeId && codBusinessDate(row.collectedAt) === businessDate && selected[row.orderNumber]).map((row) => row.orderNumber);
  const selectedTotal = eligible
    .filter((row) => row.storeId === storeId && codBusinessDate(row.collectedAt) === businessDate && selected[row.orderNumber])
    .reduce((sum, row) => sum + row.collectedAmount, 0);

  const onSubmit = async () => {
    if (!selectedNumbers.length || actionInFlight.current) {
      if (!selectedNumbers.length) setError(t('cod.selectOne'));
      return;
    }
    actionInFlight.current = true;
    setActing(true);
    setError('');
    try {
      const submission = await submitCodCash(selectedNumbers);
      Alert.alert(
        t('cod.submitted'),
        `Reference ${String(submission.reference)} · ${formatMoney(Number(submission.amount))}`,
      );
      await refresh();
    } catch (err) {
      if (isTransportFailure(err)) {
        await refresh(storeId, businessDate);
        setError('Cash submission may have reached the server. Review submission history before trying again.');
      } else {
        setError(err instanceof Error ? err.message : t('common.error'));
      }
    } finally {
      actionInFlight.current = false;
      setActing(false);
    }
  };

  const onCloseSettlement = async () => {
    if (actionInFlight.current || !matchesSettlementScope(settlementPreview, storeId, businessDate) ||
      settlementPreview?.existingSettlement) return;
    actionInFlight.current = true;
    setActing(true);
    setError('');
    try {
      const s = await submitDailySettlement({
        date: businessDate,
        storeId,
        note: settlementNote.trim() || undefined,
      });
      setSettlementNote('');
      Alert.alert('Daily settlement submitted', `Reference ${s.reference} (${s.settlementDate})`);
      await refresh();
    } catch (err) {
      if (isTransportFailure(err)) {
        await refresh(storeId, businessDate);
        setError('Settlement submission may have reached the server. Review settlement history before trying again.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not submit daily settlement');
      }
    } finally {
      actionInFlight.current = false;
      setActing(false);
    }
  };

  const onReportDiscrepancy = async () => {
    if (actionInFlight.current) return;
    if (discExplanation.trim().length < 5) {
      setError('Enter a discrepancy explanation (at least 5 characters)');
      return;
    }
    actionInFlight.current = true;
    setActing(true);
    setError('');
    try {
      const created = await reportCodDiscrepancy({
        category: discCategory,
        explanation: discExplanation.trim(),
        orderNumber: discOrderNumber.trim() || undefined,
        storeId: storeId || undefined,
        evidence: discEvidence ?? undefined,
      });
      setDiscExplanation('');
      setDiscOrderNumber('');
      setDiscEvidence(null);
      Alert.alert('Discrepancy reported', `Reference ${created.reference}`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not report discrepancy');
    } finally {
      actionInFlight.current = false;
      setActing(false);
    }
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Text style={styles.backText}>←</Text>
        </Pressable>
        <Text style={styles.topTitle}>{t('cod.title')}</Text>
        <View style={{ width: 40 }} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : !dataReady ? (
        <View style={styles.center}>
          <Text style={styles.error}>{error || 'Cash information is unavailable.'}</Text>
          <PrimaryButton label="Retry" onPress={() => void refresh()} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: spacing.xl, paddingBottom: 40 }}>
          <Card style={[styles.block, { backgroundColor: colors.surface }]}>
            <Text style={styles.label}>{t('cod.unsubmitted')}</Text>
            <Text style={styles.total}>{formatMoney(unsubmittedTotal)}</Text>
            <Text style={styles.meta}>
              Collected: {formatMoney(totalCollected)} · Pending review: {formatMoney(submittedPending)} · Reconciled: {formatMoney(reconciledTotal)}
            </Text>
            <Text style={styles.meta}>{t('cod.meta')}</Text>
          </Card>

          {error ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`${error}. Retry`} onPress={() => void refresh(storeId, businessDate)}
              style={[styles.row, { borderColor: colors.danger, backgroundColor: colors.surface }]}>
              <Text style={styles.error}>{error} · Retry</Text>
            </Pressable>
          ) : null}

          <Text style={styles.section}>Pharmacy</Text>
          {stores.map((store) => (
            <Pressable accessibilityRole="button" accessibilityState={{ selected: storeId === store.id }} key={store.id} style={[styles.row, storeId === store.id && styles.rowOn]}
              onPress={() => void refresh(store.id)}>
              <Text style={styles.rowTitle}>{store.name}</Text>
            </Pressable>
          ))}
          <Text style={styles.section}>Business date</Text>
          {businessDates.map((date) => (
            <Pressable accessibilityRole="button" accessibilityState={{ selected: businessDate === date }} key={date} style={[styles.row, businessDate === date && styles.rowOn]}
              onPress={() => void refresh(storeId, date)}>
              <Text style={styles.rowTitle}>{date}</Text>
            </Pressable>
          ))}
          <Text style={styles.section}>{t('cod.eligible')}</Text>
          {eligible.filter((row) => row.storeId === storeId && codBusinessDate(row.collectedAt) === businessDate).length === 0 ? (
            <Text style={styles.meta}>{t('cod.noneEligible')}</Text>
          ) : (
            eligible.filter((row) => row.storeId === storeId && codBusinessDate(row.collectedAt) === businessDate).map((row) => {
              const on = Boolean(selected[row.orderNumber]);
              return (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  key={row.orderNumber}
                  style={[styles.row, on && styles.rowOn]}
                  onPress={() =>
                    setSelected((prev) => ({ ...prev, [row.orderNumber]: !prev[row.orderNumber] }))
                  }
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{row.orderNumber}</Text>
                    <Text style={styles.meta}>
                      {row.customerName} · {new Date(row.collectedAt).toLocaleString()}
                    </Text>
                  </View>
                  <Text style={styles.rowAmount}>{formatMoney(row.collectedAmount)}</Text>
                </Pressable>
              );
            })
          )}

          {eligible.some((row) => row.storeId === storeId && codBusinessDate(row.collectedAt) === businessDate) ? (
            <PrimaryButton
              label={
                acting
                  ? t('cod.submitting')
                  : `${t('cod.submit')} (${formatMoney(selectedTotal)})`
              }
              disabled={acting || !selectedNumbers.length}
              onPress={() => void onSubmit()}
              style={{ marginTop: spacing.md }}
            />
          ) : null}

          <Text style={[styles.section, { marginTop: spacing.xl }]}>{t('cod.history')}</Text>
          {submissions.length === 0 ? (
            <Text style={styles.meta}>{t('cod.noHistory')}</Text>
          ) : (
            submissions.map((row) => (
              <Card key={row.id} style={[styles.block, { backgroundColor: colors.surface }]}>
                <Text style={styles.rowTitle}>{row.reference}</Text>
                <Text style={styles.meta}>
                  {formatMoney(row.amount)} · {row.status} · {new Date(row.createdAt).toLocaleString()}
                </Text>
                <Text style={styles.meta}>{row.orderNumbers.join(', ')}</Text>
              </Card>
            ))
          )}

          {settlementPreview ? (
            <>
              <Text style={[styles.section, { marginTop: spacing.xl }]}>
                Daily settlement ({settlementPreview.settlementDate})
              </Text>
              <Card style={[styles.block, { backgroundColor: colors.surface }]}>
                <Text style={styles.meta}>
                  Orders: {settlementPreview.orderCount} · Expected: {formatMoney(settlementPreview.expectedCod)}
                </Text>
                <Text style={styles.meta}>
                  Collected: {formatMoney(settlementPreview.collectedCod)} · Submitted: {formatMoney(settlementPreview.submittedCash)}
                </Text>
                <Text style={styles.meta}>
                  Reconciled: {formatMoney(settlementPreview.reconciledCash)}
                </Text>
                <Text style={styles.meta}>
                  Remaining: {formatMoney(settlementPreview.remainingCash)} · Discrepancy: {formatMoney(settlementPreview.discrepancyTotal)}
                </Text>
                {settlementPreview.existingSettlement ? (
                  <Text style={[styles.rowTitle, { marginTop: 8 }]}>
                    Closed: {settlementPreview.existingSettlement.reference} ({settlementPreview.existingSettlement.status})
                  </Text>
                ) : (
                  <>
                    <TextInput
                      style={styles.input}
                      placeholder="Optional daily settlement note"
                      placeholderTextColor={colors.textSecondary}
                      value={settlementNote}
                      onChangeText={setSettlementNote}
                    />
                    <PrimaryButton
                      label={acting ? 'Submitting…' : 'Close & submit daily settlement'}
                      disabled={acting}
                      onPress={() => void onCloseSettlement()}
                    />
                  </>
                )}
              </Card>
            </>
          ) : null}

          {settlements.length > 0 ? (
            <>
              <Text style={styles.section}>Settlement history</Text>
              {settlements.slice(0, 5).map((s) => (
                <Card key={s.id} style={[styles.block, { backgroundColor: colors.surface }]}>
                  <Text style={styles.rowTitle}>{s.reference} · {s.settlementDate}</Text>
                  <Text style={styles.meta}>{s.storeName}</Text>
                  <Text style={styles.meta}>
                    Status: {s.status} · Collected {formatMoney(s.collectedCod)} · Remaining {formatMoney(s.remainingCash)}
                  </Text>
                  {s.reviewNote ? <Text style={styles.meta}>Admin note: {s.reviewNote}</Text> : null}
                </Card>
              ))}
            </>
          ) : null}

          <Text style={[styles.section, { marginTop: spacing.xl }]}>Report payment discrepancy</Text>
          <Card style={[styles.block, { backgroundColor: colors.surface }]}>
            <View style={styles.chipWrap}>
              {DISCREPANCY_CATEGORIES.map((cat) => {
                const active = discCategory === cat.value;
                return (
                  <Pressable
                    key={cat.value}
                    style={[styles.chip, active && styles.rowOn]}
                    onPress={() => setDiscCategory(cat.value)}
                  >
                    <Text style={styles.chipText}>{cat.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              style={styles.input}
              placeholder="Order number (optional)"
              placeholderTextColor={colors.textSecondary}
              value={discOrderNumber}
              onChangeText={setDiscOrderNumber}
            />
            <TextInput
              style={styles.input}
              placeholder="Explanation (required)"
              placeholderTextColor={colors.textSecondary}
              value={discExplanation}
              onChangeText={setDiscExplanation}
            />
            <PrimaryButton
              label={discEvidence ? 'Evidence attached (change)' : 'Attach evidence photo (optional)'}
              disabled={acting}
              onPress={() => {
                void launchImageLibrary({ mediaType: 'photo', selectionLimit: 1, quality: 0.8 }).then((res) => {
                  const asset = res.assets?.[0];
                  if (asset?.uri) {
                    setDiscEvidence({ uri: asset.uri, type: asset.type, fileName: asset.fileName });
                  }
                });
              }}
              style={{ marginBottom: 8, backgroundColor: colors.border }}
            />
            <PrimaryButton
              label={acting ? 'Submitting…' : 'Submit discrepancy'}
              disabled={acting || discExplanation.trim().length < 5}
              onPress={() => void onReportDiscrepancy()}
            />
          </Card>

          {discrepancies.length > 0 ? (
            <>
              <Text style={styles.section}>Reported discrepancies</Text>
              {discrepancies.slice(0, 5).map((d) => (
                <Card key={d.id} style={[styles.block, { backgroundColor: colors.surface }]}>
                  <Text style={styles.rowTitle}>
                    {d.reference} · {d.category.replace(/_/g, ' ')}
                  </Text>
                  <Text style={styles.meta}>
                    Status: {d.status}{d.orderNumber ? ` · ${d.orderNumber}` : ''}
                  </Text>
                  <Text style={styles.meta}>{d.explanation}</Text>
                  {d.adminNote ? <Text style={styles.meta}>Admin: {d.adminNote}</Text> : null}
                </Card>
              ))}
            </>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

function createStyles(colors: AppColors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.sm,
    },
    backBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    backText: { fontSize: 18, color: colors.text },
    topTitle: { ...typography.title, fontSize: 18, color: colors.text },
    block: { marginBottom: spacing.md },
    label: { ...typography.label, color: colors.textSecondary },
    total: { fontSize: 28, fontWeight: '800', color: colors.text, marginTop: 4 },
    meta: { color: colors.textSecondary, fontSize: 13, marginTop: 4, lineHeight: 18 },
    section: { ...typography.label, marginBottom: 8, marginTop: 8, color: colors.textSecondary },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 12,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      marginBottom: 8,
    },
    rowOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    rowTitle: { fontWeight: '800', color: colors.text },
    rowAmount: { fontWeight: '800', color: colors.text },
    error: { color: colors.danger, fontWeight: '700', marginBottom: 8 },
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.md,
      paddingHorizontal: 10,
      paddingVertical: 10,
      marginTop: 8,
      marginBottom: 8,
      color: colors.text,
      backgroundColor: colors.background,
    },
    chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
    chip: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: colors.border,
    },
    chipText: { fontSize: 12, fontWeight: '600', color: colors.text },
  });
}
