import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card, PrimaryButton } from '../components/ui';
import { Icon } from '../components/Icon';
import { EMERALD, GOLD } from '../components/premium';
import { StatusBar } from 'react-native';
import { useI18n } from '../context/I18nContext';
import { useTheme } from '../context/ThemeContext';
import { loadCodSubmissions, loadCodWallet, submitCodCash } from '../lib/api';
import { useCurrencyConfig } from '../lib/currency';
import { formatMoney } from '../lib/orderStatus';
import type { AppColors } from '../theme';
import { radii, spacing, typography } from '../theme';
import type { AppStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<AppStackParamList, 'CodCash'>;

export function CodCashScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { colors } = useTheme();
  useCurrencyConfig();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState('');
  const [unsubmittedTotal, setUnsubmittedTotal] = useState(0);
  const [eligible, setEligible] = useState<
    Array<{ orderNumber: string; collectedAmount: number; collectedAt: string; customerName: string }>
  >([]);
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

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [wallet, history] = await Promise.all([loadCodWallet(), loadCodSubmissions()]);
      setUnsubmittedTotal(wallet.unsubmittedTotal);
      setEligible(wallet.eligible);
      setSubmissions(history);
      setSelected({});
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const selectedNumbers = eligible.filter((row) => selected[row.orderNumber]).map((row) => row.orderNumber);
  const selectedTotal = eligible
    .filter((row) => selected[row.orderNumber])
    .reduce((sum, row) => sum + row.collectedAmount, 0);

  const onSubmit = async () => {
    if (!selectedNumbers.length) {
      setError(t('cod.selectOne'));
      return;
    }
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
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setActing(false);
    }
  };

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" />
      <View style={[styles.topBar, { paddingTop: insets.top + 12 }]}>
        <Pressable onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={8}>
          <Icon name={'arrow-left' as any} size="md" color={GOLD} />
        </Pressable>
        <Text style={styles.topTitle}>{t('cod.title')}</Text>
        <View style={{ width: 44 }} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: spacing.xl, paddingBottom: 40 }}>
          <View style={styles.balance}>
            <Icon name="coins" size="lg" color="#F5E6C4" />
            <Text style={styles.balanceLabel}>{t('cod.unsubmitted')}</Text>
            <Text style={styles.balanceTotal}>{formatMoney(unsubmittedTotal)}</Text>
            <Text style={styles.balanceMeta}>{t('cod.meta')}</Text>
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Text style={styles.section}>{t('cod.eligible')}</Text>
          {eligible.length === 0 ? (
            <View style={styles.empty}><Icon name="money-bill-wave" size="lg" color={colors.primary} /><Text style={styles.meta}>{t('cod.noneEligible')}</Text></View>
          ) : (
            eligible.map((row) => {
              const on = Boolean(selected[row.orderNumber]);
              return (
                <Pressable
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

          {eligible.length ? (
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
            <View style={styles.empty}><Icon name="history" size="lg" color={colors.primary} /><Text style={styles.meta}>{t('cod.noHistory')}</Text></View>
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
        </ScrollView>
      )}
    </View>
  );
}

function createStyles(colors: AppColors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    topBar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 18, backgroundColor: EMERALD, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, justifyContent: 'space-between' },
    backBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)' },
    backText: { color: '#FFFFFF', fontSize: 22, lineHeight: 26, fontWeight: '800' },
    topTitle: { ...typography.title, fontSize: 18, color: '#FFFFFF' },
    block: { marginBottom: spacing.md },
    balance: { padding: 20, borderRadius: 22, backgroundColor: EMERALD, marginBottom: 16, elevation: 4 },
    balanceLabel: { color: '#F5E6C4', fontSize: 13, fontWeight: '700', marginTop: 12 },
    balanceTotal: { color: '#FFFFFF', fontSize: 36, fontWeight: '800', marginTop: 2 },
    balanceMeta: { color: '#EFE3C2', fontSize: 12, lineHeight: 17, marginTop: 8 },
    empty: { alignItems: 'center', gap: 6, padding: 22, borderRadius: 18, backgroundColor: colors.surface, marginBottom: 8 },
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
  });
}
