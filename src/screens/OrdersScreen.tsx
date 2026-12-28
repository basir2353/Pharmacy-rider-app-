import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useRoute, type RouteProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { CompositeNavigationProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '../components/Icon';
import { PrimaryButton, StatusBadge } from '../components/ui';
import { useI18n } from '../context/I18nContext';
import { useTheme } from '../context/ThemeContext';
import { loadRiderOrders } from '../lib/api';
import { useCurrencyConfig } from '../lib/currency';
import {
  formatMoney,
  isActiveOrder,
  isCompleted,
  isInProgress,
  statusBadge,
} from '../lib/orderStatus';
import type { RiderOrder } from '../types';
import { radii, shadows, spacing, typography } from '../theme';
import { EMERALD, FadeIn, GOLD, PageHeader } from '../components/premium';
import type { AppStackParamList, MainTabParamList } from '../navigation/types';

type Nav = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'Orders'>,
  NativeStackNavigationProp<AppStackParamList>
>;

type Filter = 'all' | 'progress' | 'completed';

export function OrdersScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<MainTabParamList, 'Orders'>>();
  const { t } = useI18n();
  const { colors } = useTheme();
  useCurrencyConfig(); // re-render money labels when admin changes currency
  const [orders, setOrders] = useState<RiderOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>(route.params?.filter || 'all');

  const refresh = useCallback(async (soft = false) => {
    if (soft) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const rows = await loadRiderOrders({ includeCompleted: true });
      setOrders(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      if (route.params?.filter) setFilter(route.params.filter);
      void refresh();
    }, [refresh, route.params?.filter]),
  );

  const counts = useMemo(
    () => ({
      // All = open assigned work only. Delivered orders belong under Completed.
      all: orders.filter(isActiveOrder).length,
      progress: orders.filter(isInProgress).length,
      completed: orders.filter(isCompleted).length,
    }),
    [orders],
  );

  const visible = useMemo(() => {
    if (filter === 'progress') return orders.filter(isInProgress);
    if (filter === 'completed') return orders.filter(isCompleted);
    return orders.filter(isActiveOrder);
  }, [orders, filter]);

  const tabs: [Filter, string, number][] = [
    ['all', t('orders.all'), counts.all],
    ['progress', t('orders.inProgress'), counts.progress],
    ['completed', t('orders.completed'), counts.completed],
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <PageHeader title={t('orders.title')} onBack={() => navigation.navigate('Home')}>
        <View style={styles.segment}>
          {tabs.map(([id, label, count]) => (
            <Pressable key={id} onPress={() => setFilter(id)} style={[styles.tab, filter === id && styles.tabOn]}>
              <Text style={[styles.count, { color: filter === id ? EMERALD : '#FFFFFF' }]}>{count}</Text>
              <Text style={[styles.tabText, { color: filter === id ? EMERALD : '#F7EFD9' }]} numberOfLines={1}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </PageHeader>

      <FlatList
        data={visible}
        keyExtractor={(item) => item.number}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh(true)} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <View style={[styles.emptyIcon, { backgroundColor: colors.primarySoft }]}>
              <Icon name="cube" size="hero" color={colors.primary} />
            </View>
            <Text style={{ textAlign: 'center', color: colors.textSecondary }}>
              {loading ? t('common.loading') : error || t('orders.empty')}
            </Text>
          </View>
        }
        renderItem={({ item, index }) => (
          <FadeIn index={index}>
            <Pressable
              style={[styles.card, shadows.card, { backgroundColor: colors.surface }]}
              onPress={() => navigation.navigate('OrderDetail', { number: item.number })}
            >
              <View style={styles.between}>
                <Text style={[styles.id, { color: colors.text }]} numberOfLines={1}>{item.number}</Text>
                <StatusBadge {...statusBadge(item.status, colors, t)} />
              </View>
              <View style={styles.address}>
                <Icon name="map-marker" size="sm" color={GOLD} />
                <Text style={{ flex: 1, color: colors.textSecondary, fontSize: 13 }} numberOfLines={2}>
                  {item.addressLine || item.storeAddress || t('orders.addressPending')}
                </Text>
              </View>
              {item.deliveryDistanceKm != null ? (
                <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 6 }}>
                  {t('orders.distance')}: {item.deliveryDistanceKm.toFixed(1)} km
                </Text>
              ) : null}
              <View style={[styles.footer, { borderTopColor: colors.border }]}>
                <Text style={[styles.price, { color: colors.text }]}>{formatMoney(item.total)}</Text>
                <View style={styles.view}>
                  <Text style={styles.viewText}>{t('orders.viewDetails')}</Text>
                </View>
              </View>
            </Pressable>
          </FadeIn>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  segment: { flexDirection: 'row', gap: 8, marginTop: 18 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.1)' },
  tabOn: { backgroundColor: GOLD },
  count: { fontSize: 20, fontWeight: '800' },
  tabText: { fontSize: 11, fontWeight: '700' },
  empty: { alignItems: 'center', marginTop: 56, gap: 16, paddingHorizontal: 30 },
  emptyIcon: { width: 110, height: 110, borderRadius: 55, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 20, padding: 16, marginBottom: 12 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  id: { flex: 1, fontSize: 16, fontWeight: '800' },
  address: { flexDirection: 'row', gap: 8, marginTop: 10 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, paddingTop: 12, borderTopWidth: 1 },
  price: { fontSize: 18, fontWeight: '800' },
  view: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 14, backgroundColor: EMERALD },
  viewText: { color: GOLD, fontWeight: '800', fontSize: 12 },
});