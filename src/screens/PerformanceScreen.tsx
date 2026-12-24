import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card } from '../components/ui';
import { useI18n } from '../context/I18nContext';
import { useTheme } from '../context/ThemeContext';
import { loadRiderPerformanceAnalytics, loadRiderReviews } from '../lib/api';
import { setAppCurrency, useCurrencyConfig } from '../lib/currency';
import { formatMoney } from '../lib/orderStatus';
import type { RiderPerformanceAnalytics } from '../types';
import type { AppStackParamList } from '../navigation/types';
import { radii, shadows, spacing, typography } from '../theme';

const RANGES = ['today', 'yesterday', 'week', 'month', 'lifetime', 'custom'] as const;

export function PerformanceScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { t } = useI18n();
  const { colors } = useTheme();
  const currency = useCurrencyConfig();
  const [range, setRange] = useState<(typeof RANGES)[number]>('month');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [customRange, setCustomRange] = useState({ from: '', to: '' });
  const request = useRef(0);
  const [data, setData] = useState<RiderPerformanceAnalytics | null>(null);
  const [reviews, setReviews] = useState<Awaited<ReturnType<typeof loadRiderReviews>> | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    const current = ++request.current;
    if (range === 'custom' && (!customRange.from || !customRange.to)) {
      setRefreshing(false);
      return;
    }
    setRefreshing(true);
    setError('');
    try {
      const [next, reviewsPayload] = await Promise.all([
        loadRiderPerformanceAnalytics({
          range,
          from: range === 'custom' ? customRange.from : undefined,
          to: range === 'custom' ? customRange.to : undefined,
        }),
        loadRiderReviews(1, 20).catch(() => null),
      ]);
      if (request.current !== current) return;
      setAppCurrency(next.currencyConfig ?? next.currencyCode ?? next.currency ?? 'PKR');
      setData(next);
      if (reviewsPayload) setReviews(reviewsPayload);
    } catch (err) {
      if (request.current === current) setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      if (request.current === current) setRefreshing(false);
    }
  }, [range, customRange, t]);

  useFocusEffect(useCallback(() => {
    void refresh();
    return () => { request.current += 1; };
  }, [refresh]));

  const rangeLabel = useMemo(() => ({
    today: 'Today', yesterday: 'Yesterday', week: 'Last 7 days', month: 'This month', lifetime: 'Lifetime', custom: 'Custom',
  })[range], [range]);

  const metrics = data ? [
    { label: 'Completed deliveries', value: String(data.completedDeliveries) },
    {
      label: 'Average delivery time',
      value: data.averageDeliveryTimeLabel || 'No valid timestamps',
    },
    {
      label: 'Customer rating',
      value: data.customerRatingStatus === 'available'
        ? `${data.customerRating?.toFixed(1)} / 5 (${data.customerRatingCount ?? 0})`
        : 'No ratings yet',
    },
    {
      label: 'Acceptance rate',
      value: data.acceptanceStatus === 'available' && data.acceptanceRate != null
        ? `${data.acceptanceRate.toFixed(1)}%`
        : 'No eligible offers yet',
    },
    {
      label: 'Failed delivery rate',
      value: data.failedDeliveryRate == null ? 'No eligible deliveries' : `${data.failedDeliveryRate.toFixed(1)}%`,
    },
    {
      label: 'Associated delivery fees',
      value: formatMoney(data.monthlyEarnings.amount),
    },
    ...(data.monthlyEarnings.netEarnings == null ? [] : [
      { label: 'Ledger earnings', value: formatMoney(data.monthlyEarnings.netEarnings) },
      { label: 'Pending payout', value: formatMoney(data.monthlyEarnings.pendingPayout ?? 0) },
      { label: 'Paid', value: formatMoney(data.monthlyEarnings.paidAmount ?? 0) },
    ]),
  ] : [];

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Text style={{ color: colors.primary, fontSize: 18, fontWeight: '700' }}>←</Text>
        </Pressable>
        <Text style={[typography.title, { color: colors.text, flex: 1, textAlign: 'center' }]}>Performance</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={{ padding: spacing.xl, paddingBottom: 120 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
      >
        <Text style={{ color: colors.textSecondary, marginBottom: 10 }}>Range: {rangeLabel}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.chips}>
            {RANGES.map((item) => (
              <Pressable
                key={item}
                style={[styles.chip, {
                  backgroundColor: range === item ? colors.primary : colors.surface,
                  borderColor: range === item ? colors.primary : colors.border,
                }]}
                onPress={() => setRange(item)}
              >
                <Text style={{ color: range === item ? '#fff' : colors.textSecondary, fontWeight: '700', textTransform: 'capitalize' }}>{item}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>

        {range === 'custom' ? (
          <Card style={{ marginTop: 12, backgroundColor: colors.surface }}>
            <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: '700' }}>From (YYYY-MM-DD)</Text>
            <TextInput value={from} onChangeText={setFrom} placeholder="2026-12-01" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
            <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: '700', marginTop: 8 }}>To (YYYY-MM-DD)</Text>
            <TextInput value={to} onChangeText={setTo} placeholder="2026-12-31" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
            <Pressable style={[styles.apply, { backgroundColor: colors.primary }]} onPress={() => setCustomRange({ from, to })}>
              <Text style={{ color: '#fff', fontWeight: '800' }}>Apply range</Text>
            </Pressable>
          </Card>
        ) : null}

        {error ? <Text style={{ color: colors.danger, marginTop: 12, fontWeight: '700' }}>{error}</Text> : null}

        {data ? (
          <>
            <View style={styles.grid}>
              {metrics.map((metric) => (
                <View key={metric.label} style={[styles.metric, shadows.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <Text style={{ color: colors.textSecondary, fontSize: 11, fontWeight: '700' }}>{metric.label}</Text>
                  <Text style={{ color: colors.text, fontSize: 16, fontWeight: '800', marginTop: 6 }}>{metric.value}</Text>
                </View>
              ))}
            </View>

            <Card style={{ marginTop: 12, backgroundColor: colors.surface }}>
              <Text style={{ color: colors.text, fontWeight: '800' }}>Calculation notes</Text>
              {data.customerRatingStatus !== 'available' ? (
                <Text style={{ color: colors.textSecondary, marginTop: 6 }}>{data.customerRatingReason}</Text>
              ) : null}
              {data.acceptanceStatus !== 'available' ? (
                <Text style={{ color: colors.textSecondary, marginTop: 6 }}>{data.acceptanceReason}</Text>
              ) : null}
              <Text style={{ color: colors.textSecondary, marginTop: 6 }}>{data.failedDeliveryFormula}</Text>
              <Text style={{ color: colors.textSecondary, marginTop: 6 }}>{data.monthlyEarnings.payoutNote}</Text>
              {data.validDurationCount === 0 ? (
                <Text style={{ color: colors.textSecondary, marginTop: 6 }}>Average delivery time excludes completed orders missing or having invalid pickup/delivery timestamps.</Text>
              ) : null}
            </Card>

            <Text style={[typography.subtitle, { color: colors.textSecondary, marginTop: 16, marginBottom: 8 }]}>
              Customer reviews
            </Text>
            {!reviews || reviews.items.length === 0 ? (
              <Card style={{ backgroundColor: colors.surface }}>
                <Text style={{ color: colors.textSecondary }}>No customer reviews yet.</Text>
              </Card>
            ) : (
              reviews.items.map((rev) => (
                <Card key={rev.id} style={{ marginBottom: 8, backgroundColor: colors.surface }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ color: colors.text, fontWeight: '800' }}>{rev.orderNumber}</Text>
                    <Text style={{ color: colors.primary, fontWeight: '800' }}>{rev.rating.toFixed(1)} / 5</Text>
                  </View>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>
                    {rev.customerName} · {new Date(rev.createdAt).toLocaleString()}
                  </Text>
                  {rev.comment ? (
                    <Text style={{ color: colors.text, marginTop: 6 }}>{rev.comment}</Text>
                  ) : null}
                </Card>
              ))
            )}
          </>
        ) : !error ? (
          <Card style={{ marginTop: 12, backgroundColor: colors.surface }}>
            <Text style={{ color: colors.textSecondary }}>Loading performance analytics…</Text>
          </Card>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { height: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.xl },
  backBtn: { width: 40, paddingVertical: 8 },
  chips: { flexDirection: 'row', gap: 8 },
  chip: { borderWidth: 1, borderRadius: radii.pill, paddingHorizontal: 12, paddingVertical: 8 },
  input: { marginTop: 6, borderWidth: 1, borderRadius: radii.sm, paddingHorizontal: 10, paddingVertical: 10 },
  apply: { marginTop: 10, borderRadius: radii.sm, alignItems: 'center', paddingVertical: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  metric: { width: '48%', flexGrow: 1, borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth, padding: 14 },
});
