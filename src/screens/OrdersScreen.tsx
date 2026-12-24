import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
  statusBadge,
} from '../lib/orderStatus';
import { matchesOrderCategory, type OrderCategory } from '../lib/orderCategories';
import { relatedOrderProgress } from '../lib/relatedOrderProgress';
import type { RiderOrder } from '../types';
import { radii, shadows, spacing, typography } from '../theme';
import type { AppStackParamList, MainTabParamList } from '../navigation/types';

type Nav = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'Orders'>,
  NativeStackNavigationProp<AppStackParamList>
>;

type Filter = OrderCategory;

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

  const visible = useMemo(
    () => orders.filter((order) => matchesOrderCategory(order.status, filter)),
    [orders, filter],
  );
  const relatedProgress = useMemo(() => relatedOrderProgress(orders), [orders]);
  const categories: Array<{ id: Filter; label: string }> = [
    { id: 'all', label: t('orders.all') },
    { id: 'assigned', label: t('orders.assigned') },
    { id: 'pickup', label: t('orders.pickup') },
    { id: 'delivery', label: t('orders.delivery') },
    { id: 'completed', label: t('orders.completed') },
    { id: 'issues', label: t('orders.issues') },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top + 8 }}>
      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.navigate('Home')}
          style={[
            styles.backBtn,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
          accessibilityRole="button"
          accessibilityLabel={t('orders.backHome')}
          hitSlop={8}
        >
          <Text style={{ fontSize: 18, color: colors.text, fontWeight: '600' }}>←</Text>
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>{t('orders.title')}</Text>
        <View style={styles.headerSpacer} />
      </View>
      <Text style={[styles.intro, { color: colors.textSecondary }]}>Track each pharmacy parcel from assignment through pickup and delivery.</Text>

      {/* Fixed-height strip prevents pill stretch inside nested ScrollView */}
      <View style={styles.tabsWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.tabsScroll}
          contentContainerStyle={styles.tabsContent}
        >
          {categories.map((category) => (
            <Tab key={category.id} colors={colors}
              label={`${category.label} (${orders.filter((order) => matchesOrderCategory(order.status, category.id)).length})`}
              active={filter === category.id} onPress={() => setFilter(category.id)} />
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={visible}
        keyExtractor={(item) => item.number}
        contentContainerStyle={{ padding: spacing.xl, paddingBottom: 120 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void refresh(true)} />
        }
        ListEmptyComponent={loading ? (
          <View style={styles.stateCard}>
            <ActivityIndicator color={colors.primary} />
            <Text style={{ textAlign: 'center', color: colors.textSecondary, marginTop: 10 }}>{t('common.loading')}</Text>
          </View>
        ) : error ? (
          <View style={[styles.stateCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text accessibilityRole="alert" style={{ color: colors.danger, textAlign: 'center' }}>{error}</Text>
            <Pressable accessibilityRole="button" onPress={() => void refresh()} style={[styles.retry, { borderColor: colors.border }]}>
              <Text style={{ color: colors.primary, fontWeight: '800' }}>{t('chat.retry')}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={[styles.stateCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Icon name="box-open" size="xl" color={colors.textMuted} />
            <Text style={{ color: colors.textSecondary, textAlign: 'center', marginTop: 10 }}>{t('orders.empty')}</Text>
          </View>
        )}
        renderItem={({ item }) => {
          const badge = statusBadge(item.status, colors, t);
          const related = item.checkoutGroupId ? relatedProgress.get(item.checkoutGroupId) : undefined;
          return (
            <Pressable
              style={[styles.card, shadows.card, { backgroundColor: colors.surface }]}
              onPress={() => navigation.navigate('OrderDetail', { number: item.number })}
            >
              <View style={styles.idRow}>
                <Text style={[styles.orderId, { color: colors.text }]} numberOfLines={1}>
                  {item.number}
                </Text>
                <StatusBadge {...badge} />
              </View>
              {item.storeName || item.storeAddress ? (
                <Text style={[styles.meta, { color: colors.textSecondary }]}>
                  {t('orders.pharmacy')}: {item.storeName || item.storeAddress}
                  {item.storeName && item.storeAddress ? ` · ${item.storeAddress}` : ''}
                </Text>
              ) : null}
              {related && related.total > 1 ? (
                <Text style={[styles.meta, { color: colors.textSecondary }]}>
                  {t('orders.relatedLoaded')}: {related.delivered}/{related.total} {t('orders.completed')}
                </Text>
              ) : null}
              <View style={styles.addrRow}>
                <Icon name="map-marker" size="sm" color={colors.textMuted} />
                <Text style={[styles.meta, { flex: 1, color: colors.textSecondary }]} numberOfLines={2}>
                  {item.addressLine || item.storeAddress || t('orders.addressPending')}
                </Text>
              </View>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>
                {t('order.payment')}: {item.paymentLabel}
                {item.itemCount != null ? ` · ${t('orders.items')}: ${item.itemCount}` : ''}
              </Text>
              {item.cod?.isCod && item.cod.expectedAmount != null ? (
                <Text style={[styles.meta, { color: colors.text, fontWeight: '700' }]}>
                  {t('orders.cashDue')}: {formatMoney(item.cod.expectedAmount)}
                </Text>
              ) : null}
              {item.deliveryDistanceKm != null ? (
                <Text style={[styles.meta, { color: colors.textSecondary }]}>
                  {t('orders.distance')} · {item.deliveryDistanceKm.toFixed(1)} km
                </Text>
              ) : null}
              <View style={styles.cardFooter}>
                <Text style={[styles.price, { color: colors.text }]}>{formatMoney(item.total)}</Text>
                <PrimaryButton
                  label={t('orders.viewDetails')}
                  style={styles.detailsBtn}
                  onPress={() => navigation.navigate('OrderDetail', { number: item.number })}
                />
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

function Tab({
  colors,
  label,
  active,
  onPress,
}: {
  colors: {
    surface: string;
    border: string;
    primary: string;
    primarySoft: string;
    textSecondary: string;
  };
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.tab,
        {
          backgroundColor: active ? colors.primarySoft : colors.surface,
          borderColor: active ? colors.primary : colors.border,
        },
      ]}
    >
      <Text
        style={{
          fontSize: 12,
          fontWeight: active ? '800' : '600',
          color: active ? colors.primary : colors.textSecondary,
        }}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  headerSpacer: { width: 40 },
  title: { ...typography.title, flex: 1, textAlign: 'center', fontSize: 20 },
  tabsWrap: {
    height: 44,
    marginBottom: spacing.sm,
  },
  intro: { paddingHorizontal: spacing.xl, marginBottom: 8, fontSize: 13, lineHeight: 18 },
  stateCard: { marginTop: 32, marginHorizontal: spacing.xl, borderRadius: radii.lg, borderWidth: 1, padding: spacing.xl, alignItems: 'center', justifyContent: 'center', minHeight: 132 },
  retry: { borderWidth: 1, borderRadius: radii.pill, marginTop: 14, paddingHorizontal: 18, paddingVertical: 9 },
  tabsScroll: {
    flexGrow: 0,
  },
  tabsContent: {
    paddingHorizontal: spacing.xl,
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    height: 44,
  },
  tab: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  card: {
    borderRadius: radii.lg,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  idRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 6,
  },
  orderId: { flex: 1, fontWeight: '800', fontSize: 16 },
  meta: { fontSize: 12, marginTop: 2 },
  addrRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 2 },
  cardFooter: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    flexWrap: 'wrap',
  },
  price: { fontWeight: '800', fontSize: 16 },
  detailsBtn: { paddingVertical: 10, paddingHorizontal: 14, minWidth: 120, flexGrow: 1, maxWidth: '100%' },
});
