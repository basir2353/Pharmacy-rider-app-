import React, { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card } from '../components/ui';
import { useI18n } from '../context/I18nContext';
import { useTheme } from '../context/ThemeContext';
import { loadRiderEarnings, loadSystemCurrency } from '../lib/api';
import { setAppCurrency, useCurrencyConfig } from '../lib/currency';
import { formatMoney } from '../lib/orderStatus';
import type { RiderEarnings } from '../types';
import { radii, shadows, spacing, typography } from '../theme';
import { EMERALD, FadeIn, GOLD, PageHeader } from '../components/premium';

export function EarningsScreen() {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { colors } = useTheme();
  const currency = useCurrencyConfig();
  const [range, setRange] = useState('month');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState<RiderEarnings | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const ranges = useMemo(
    () => [
      { id: 'today', label: t('earnings.today') },
      { id: 'yesterday', label: t('earnings.yesterday') },
      { id: 'week', label: t('earnings.week') },
      { id: 'month', label: t('earnings.month') },
      { id: 'lifetime', label: t('earnings.lifetime') },
      { id: 'custom', label: t('earnings.custom') },
    ],
    [t],
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setError('');
    try {
      const [next, systemCurrency] = await Promise.all([
        loadRiderEarnings({
          range,
          from: range === 'custom' ? from : undefined,
          to: range === 'custom' ? to : undefined,
        }),
        loadSystemCurrency().catch(() => null),
      ]);
      setAppCurrency(
        systemCurrency ??
          next.currencyConfig ??
          next.currencyCode ??
          next.currency ??
          'PKR',
      );
      setData(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setRefreshing(false);
    }
  }, [range, from, to, t]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const summary = useMemo(
    () => [
      { label: t('earnings.fees'), value: formatMoney(data?.associatedDeliveryFees ?? 0) },
      { label: t('earnings.bonuses'), value: data?.bonusesSupported ? formatMoney(data.bonuses) : 'N/A' },
      {
        label: t('earnings.deductions'),
        value: data?.deductionsSupported ? formatMoney(data.deductions) : 'N/A',
      },
      {
        label: t('earnings.net'),
        value: data?.netEarnings == null ? t('earnings.notConfigured') : formatMoney(data.netEarnings),
      },
      {
        label: t('earnings.pendingPayout'),
        value: data?.pendingPayout == null ? t('earnings.notConfigured') : formatMoney(data.pendingPayout),
      },
      {
        label: t('earnings.paid'),
        value: data?.paidAmount == null ? t('earnings.notConfigured') : formatMoney(data.paidAmount),
      },
      { label: t('earnings.cod'), value: formatMoney(data?.codCollectedOnTrips ?? 0) },
    ],
    [data, t, currency.code],
  );

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
    >
      <PageHeader title={t('earnings.title')}>
        <Text style={styles.heroLabel}>{t('earnings.fees')}</Text>
        <Text style={styles.heroValue}>{formatMoney(data?.associatedDeliveryFees ?? 0)}</Text>
        <Text style={styles.heroNote}>{t('earnings.deliveryFeesNote')}</Text>
      </PageHeader>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {ranges.map((item) => {
          const on = range === item.id;
          return (
            <Pressable key={item.id} onPress={() => setRange(item.id)} style={[styles.chip, { backgroundColor: on ? EMERALD : colors.surface }]}>
              <Text style={{ fontWeight: '800', fontSize: 12, color: on ? GOLD : colors.textSecondary }}>{item.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.body}>
        {range === 'custom' ? (
          <View style={[styles.card, shadows.card, { backgroundColor: colors.surface, gap: 8 }]}>
            {([['From (YYYY-MM-DD)', from, setFrom], ['To (YYYY-MM-DD)', to, setTo]] as const).map(([label, value, set]) => (
              <TextInput
                key={label}
                style={[styles.input, { color: colors.text, borderColor: colors.border }]}
                value={value}
                onChangeText={set}
                placeholder={label}
                placeholderTextColor={colors.textMuted}
              />
            ))}
            <Pressable style={styles.apply} onPress={() => void refresh()}>
              <Text style={{ color: GOLD, fontWeight: '800' }}>{t('earnings.apply')}</Text>
            </Pressable>
          </View>
        ) : null}

        {error ? <Text style={{ color: colors.danger, fontWeight: '600' }}>{error}</Text> : null}

        <FadeIn>
          <View style={styles.grid}>
            {summary.slice(1).map((row) => (
              <View key={row.label} style={[styles.metric, shadows.card, { backgroundColor: colors.surface }]}>
                <Text style={{ color: colors.textSecondary, fontSize: 11, fontWeight: '700' }}>{row.label}</Text>
                <Text style={{ marginTop: 6, fontSize: 17, fontWeight: '800', color: colors.text }}>{row.value}</Text>
              </View>
            ))}
          </View>
        </FadeIn>

        {data?.missingRequirements?.length ? (
          <View style={[styles.card, { backgroundColor: colors.warningSoft }]}>
            <Text style={{ color: colors.text, fontWeight: '800' }}>{t('earnings.missing')}</Text>
            {data.missingRequirements.map((item) => (
              <Text key={item} style={{ color: colors.textSecondary, marginTop: 4, fontSize: 13 }}>- {item}</Text>
            ))}
          </View>
        ) : null}

        <Text style={[styles.section, { color: colors.text }]}>{t('earnings.breakdown')}</Text>
        {(data?.deliveries || []).length === 0 ? (
          <View style={[styles.card, shadows.card, { backgroundColor: colors.surface }]}>
            <Text style={{ color: colors.textSecondary }}>{t('earnings.empty')}</Text>
          </View>
        ) : (
          data?.deliveries.map((row) => (
            <View key={row.orderNumber + row.deliveredAt} style={[styles.card, shadows.card, { backgroundColor: colors.surface }]}>
              <View style={styles.between}>
                <Text style={{ fontWeight: '800', color: colors.text }}>{row.orderNumber}</Text>
                <Text style={{ fontWeight: '800', color: colors.primary }}>{formatMoney(row.deliveryFee)}</Text>
              </View>
              <Text style={{ marginTop: 4, color: colors.textSecondary, fontSize: 12 }}>
                {row.customerName}
                {row.deliveredAt ? ' | ' + new Date(row.deliveredAt).toLocaleString() : ''}
              </Text>
              <Text style={{ marginTop: 4, color: colors.textMuted, fontSize: 12 }}>
                Fee status: {row.paymentStatus.replace(/_/g, ' ')} | COD {formatMoney(row.codCollected)}
              </Text>
            </View>
          ))
        )}
        <Text style={{ color: colors.textMuted, fontSize: 11, lineHeight: 16 }}>{data?.codNote || t('earnings.codNote')}</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  heroLabel: { marginTop: 18, color: '#F7EFD9', fontSize: 12, fontWeight: '700' },
  heroValue: { color: '#FFFFFF', fontSize: 38, fontWeight: '800' },
  heroNote: { color: '#D6CBA8', fontSize: 11, marginTop: 4, lineHeight: 16 },
  chips: { paddingHorizontal: 16, paddingVertical: 14, gap: 8 },
  chip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999 },
  body: { paddingHorizontal: 16, gap: 12 },
  card: { borderRadius: 20, padding: 16 },
  input: { borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10 },
  apply: { alignItems: 'center', paddingVertical: 13, borderRadius: 14, backgroundColor: EMERALD },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metric: { width: '47%', flexGrow: 1, borderRadius: 18, padding: 14 },
  section: { fontSize: 16, fontWeight: '800', marginTop: 8 },
  between: { flexDirection: 'row', justifyContent: 'space-between' },
});