import React, { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card } from '../components/ui';
import { useI18n } from '../context/I18nContext';
import { useTheme } from '../context/ThemeContext';
import { Icon, type FaName } from '../components/Icon';
import { EMERALD, FadeIn, GOLD, PageHeader } from '../components/premium';
import { loadRiderHistory } from '../lib/api';
import { useCurrencyConfig } from '../lib/currency';
import { formatMoney } from '../lib/orderStatus';
import type { RiderHistoryItem } from '../types';
import type { AppStackParamList } from '../navigation/types';
import type { AppColors } from '../theme';
import { radii, shadows, spacing, typography } from '../theme';
import type { TranslationKey } from '../i18n/translations';

const FILTERS: { id: string; labelKey: TranslationKey }[] = [
  { id: 'all', labelKey: 'history.all' },
  { id: 'delivered', labelKey: 'history.delivered' },
  { id: 'cancelled', labelKey: 'history.cancelled' },
  { id: 'rejected', labelKey: 'history.rejected' },
  { id: 'active', labelKey: 'history.active' },
];

export function DeliveryHistoryScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { t } = useI18n();
  const { colors } = useTheme();
  useCurrencyConfig();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [status, setStatus] = useState('all');
  const [items, setItems] = useState<RiderHistoryItem[]>([]);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setError('');
    try {
      const next = await loadRiderHistory({ status });
      setItems(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setRefreshing(false);
    }
  }, [status, t]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const delivered = items.filter((i) => i.status === 'delivered');
  const fees = delivered.reduce((sum, i) => sum + Number(i.deliveryFee || 0), 0);

  return (
    <View style={styles.screen}>
      <PageHeader title={t('history.title')} onBack={() => navigation.goBack()}>
        <View style={styles.stats}>
          {([[t('history.delivered'), String(delivered.length)], [t('history.fee'), formatMoney(fees)]] as const).map(([k, v]) => (
            <View key={k} style={styles.stat}>
              <Text style={styles.statValue}>{v}</Text>
              <Text style={styles.statLabel}>{k}</Text>
            </View>
          ))}
        </View>
      </PageHeader>

      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {FILTERS.map((f) => (
            <Pressable key={f.id} onPress={() => setStatus(f.id)} style={[styles.chip, status === f.id && styles.chipOn]}>
              <Text style={[styles.chipText, status === f.id && styles.chipTextOn]}>{t(f.labelKey)}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
      >
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {items.length === 0 ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <Icon name={'history' as FaName} size="hero" color={colors.primary} />
            </View>
            <Text style={{ color: colors.textSecondary }}>{t('history.empty')}</Text>
          </View>
        ) : (
          items.map((item, i) => (
            <FadeIn key={item.orderNumber + item.status + item.updatedAt} index={i}>
              <Pressable
                style={styles.card}
                onPress={() => {
                  if (item.status !== 'rejected') navigation.navigate('OrderDetail', { number: item.orderNumber });
                }}
              >
                <View style={styles.between}>
                  <Text style={styles.id}>{item.orderNumber}</Text>
                  <Text style={styles.pill}>{item.status.replace(/_/g, ' ')}</Text>
                </View>
                <Text style={styles.customer}>{item.customerName}</Text>
                <Text style={styles.meta} numberOfLines={2}>{item.addressLine || '-'}</Text>
                <View style={styles.footer}>
                  <Text style={styles.meta}>{new Date(item.deliveredAt || item.createdAt).toLocaleString()}</Text>
                  <Text style={styles.fee}>{formatMoney(item.deliveryFee)}</Text>
                </View>
                {item.reason ? <Text style={styles.reason}>{item.reason}</Text> : null}
              </Pressable>
            </FadeIn>
          ))
        )}
      </ScrollView>
    </View>
  );
}

function createStyles(colors: AppColors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    stats: { flexDirection: 'row', gap: 10, marginTop: 18 },
    stat: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.1)' },
    statValue: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
    statLabel: { color: GOLD, fontSize: 11, fontWeight: '700', marginTop: 2 },
    chips: { paddingHorizontal: 16, paddingVertical: 14, gap: 8 },
    chip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999, backgroundColor: colors.surface },
    chipOn: { backgroundColor: EMERALD },
    chipText: { fontSize: 12, fontWeight: '800', color: colors.textSecondary },
    chipTextOn: { color: GOLD },
    list: { paddingHorizontal: 16, paddingBottom: 40 },
    error: { color: colors.danger, marginBottom: 8, fontWeight: '700' },
    empty: { alignItems: 'center', gap: 14, marginTop: 50 },
    emptyIcon: { width: 110, height: 110, borderRadius: 55, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
    card: { padding: 16, marginBottom: 12, borderRadius: 20, backgroundColor: colors.surface, elevation: 3 },
    between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    id: { fontSize: 15, fontWeight: '800', color: colors.text },
    pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, overflow: 'hidden', backgroundColor: colors.primarySoft, color: colors.primary, fontSize: 11, fontWeight: '800', textTransform: 'capitalize' },
    customer: { marginTop: 8, color: colors.text, fontWeight: '700' },
    meta: { marginTop: 4, color: colors.textSecondary, fontSize: 12 },
    footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border },
    fee: { color: colors.primary, fontWeight: '800', fontSize: 15 },
    reason: { marginTop: 8, color: colors.warning, fontWeight: '700', fontSize: 12 },
  });
}