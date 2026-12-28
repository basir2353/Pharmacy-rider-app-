import React, { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card } from '../components/ui';
import { useI18n } from '../context/I18nContext';
import { useTheme } from '../context/ThemeContext';
import { Icon, type FaName } from '../components/Icon';
import { EMERALD, FadeIn, GOLD, GoldButton, PageHeader } from '../components/premium';
import { loadRiderDashboard, loadRiderEarnings, loadSystemCurrency } from '../lib/api';
import { setAppCurrency, useCurrencyConfig } from '../lib/currency';
import { formatMoney } from '../lib/orderStatus';
import { radii, shadows, spacing, typography } from '../theme';

export function DailySummaryScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { t } = useI18n();
  const { colors } = useTheme();
  useCurrencyConfig();
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [delivered, setDelivered] = useState(0);
  const [pending, setPending] = useState(0);
  const [fees, setFees] = useState(0);
  const [cod, setCod] = useState(0);
  const [trips, setTrips] = useState(0);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setError('');
    try {
      const [dash, earnings, systemCurrency] = await Promise.all([
        loadRiderDashboard(),
        loadRiderEarnings({ range: 'today' }),
        loadSystemCurrency().catch(() => null),
      ]);
      setAppCurrency(
        systemCurrency ??
          earnings.currencyConfig ??
          earnings.currencyCode ??
          earnings.currency ??
          dash.currencyConfig ??
          dash.currencyCode ??
          dash.currency ??
          'PKR',
      );
      setDelivered(dash.today.deliveredCount || 0);
      setPending(dash.today.pendingCount || 0);
      setFees(dash.today.associatedDeliveryFees || 0);
      setCod(dash.cod.heldAmount || 0);
      setTrips(earnings.deliveries?.length || dash.today.deliveredCount || 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setRefreshing(false);
    }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const total = delivered + pending;
  const percent = total ? Math.round((delivered / total) * 100) : 0;
  const card = [styles.card, { backgroundColor: colors.surface }];
  const stats: [string, string, string][] = [
    ['check-circle', t('summary.delivered'), String(delivered)],
    ['hourglass-half', t('summary.pending'), String(pending)],
    ['money-bill-wave', t('summary.cod'), formatMoney(cod)],
    ['motorcycle', 'Trips today', String(trips)],
  ];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
    >
      <PageHeader title={t('summary.title')} onBack={() => navigation.goBack()}>
        <Text style={styles.label}>{t('summary.fees')}</Text>
        <Text style={styles.value}>{formatMoney(fees)}</Text>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${percent}%` }]} />
        </View>
        <Text style={styles.note}>{delivered} of {total} deliveries completed ({percent}%)</Text>
      </PageHeader>

      <View style={styles.body}>
        {error ? <Text style={{ color: colors.danger, fontWeight: '700' }}>{error}</Text> : null}
        <View style={styles.grid}>
          {stats.map(([icon, label, value], i) => (
            <View key={label} style={styles.cell}>
              <FadeIn index={i}>
                <View style={card}>
                  <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}>
                    <Icon name={icon as FaName} size="md" color={colors.primary} />
                  </View>
                  <Text style={[styles.number, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{label}</Text>
                </View>
              </FadeIn>
            </View>
          ))}
        </View>
        <Text style={{ color: colors.textMuted, fontSize: 12, textAlign: 'center' }}>{t('summary.subtitle')}</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  label: { marginTop: 18, color: '#F7EFD9', fontSize: 12, fontWeight: '700' },
  value: { color: '#FFFFFF', fontSize: 38, fontWeight: '800' },
  track: { height: 8, marginTop: 14, borderRadius: 4, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.18)' },
  fill: { height: 8, backgroundColor: GOLD },
  note: { marginTop: 7, color: GOLD, fontSize: 12, fontWeight: '700' },
  body: { padding: 16, gap: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  cell: { width: '47%', flexGrow: 1 },
  card: { padding: 16, borderRadius: 20, elevation: 3 },
  icon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  number: { marginTop: 12, marginBottom: 2, fontSize: 22, fontWeight: '800' },
});