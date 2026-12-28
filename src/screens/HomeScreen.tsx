import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { CompositeNavigationProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type FaName } from '../components/Icon';
import { Avatar, Card } from '../components/ui';
import { SosButton } from '../components/SosButton';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { useOnline } from '../context/OnlineContext';
import { useTheme } from '../context/ThemeContext';
import { loadRiderDashboard, loadSystemCurrency, resolveMediaUrl } from '../lib/api';
import { setAppCurrency, useCurrencyConfig } from '../lib/currency';
import { formatMoney } from '../lib/orderStatus';
import {
  getGpsSnapshot,
  subscribeGps,
  type GpsSnapshot,
} from '../lib/riderGps';
import type { RiderDashboard } from '../types';
import { radii, shadows, spacing, typography } from '../theme';
import type { AppStackParamList, MainTabParamList } from '../navigation/types';

type HomeNav = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'Home'>,
  NativeStackNavigationProp<AppStackParamList>
>;

export function HomeScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<HomeNav>();
  const { rider } = useAuth();
  const { t } = useI18n();
  const { colors } = useTheme();
  const { online, mode } = useOnline();
  useCurrencyConfig(); // re-render money labels when admin changes currency
  const [dash, setDash] = useState<RiderDashboard | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [gps, setGps] = useState<GpsSnapshot>(getGpsSnapshot());

  useEffect(() => subscribeGps(setGps), []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setError('');
    try {
      const [next, systemCurrency] = await Promise.all([
        loadRiderDashboard(),
        loadSystemCurrency().catch(() => null),
      ]);
      setAppCurrency(
        systemCurrency ??
          next.currencyConfig ??
          next.currencyCode ??
          next.currency ??
          'PKR',
      );
      setDash(next);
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
  const photo = resolveMediaUrl(rider?.profilePhoto);
  const unread = dash?.unreadNotifications || 0;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 120 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
    >
      <View style={[styles.header, { paddingHorizontal: spacing.xl }]}>
        <View style={styles.headerLeft}>
          <Avatar name={rider?.name || 'Rider'} uri={photo || undefined} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.hello, { color: colors.text }]}>
              {t('home.hello')}, {rider?.name?.split(' ')[0] || 'Rider'}
            </Text>
            <Text style={[styles.riderId, { color: colors.textMuted }]}>
              {rider?.storeName || 'Hera Pharmacy'} Â·{' '}
              {mode === 'break'
                ? t('availability.break')
                : online
                  ? t('availability.online')
                  : t('availability.offline')}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <SosButton />
        <Pressable
          style={[styles.bell, { backgroundColor: colors.surface }, shadows.card]}
          onPress={() => navigation.navigate('Notifications')}
        >
          <Icon name="bell" size="md" color={colors.text} />
          {unread > 0 ? (
            <View style={[styles.badge, { backgroundColor: colors.danger }]}>
              <Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text>
            </View>
          ) : null}
        </Pressable>
        </View>
      </View>

      <View style={[styles.body, { paddingHorizontal: spacing.xl }]}>
        <Card style={{ marginBottom: 2, backgroundColor: colors.primarySoft }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontSize: 17, fontWeight: '800' }}>
                {mode === 'break' ? t('availability.break') : online ? t('availability.online') : t('availability.offline')}
              </Text>
              <Text style={{ color: colors.textSecondary, marginTop: 4, fontSize: 12 }}>
                {gps.status === 'active' ? t('gps.active') : gps.status === 'permission_denied' ? t('gps.permission') : gps.status === 'gps_disabled' ? t('gps.disabled') : gps.status === 'network_error' ? t('gps.network') : gps.message}
                {gps.lastSentAt ? ` · ${new Date(gps.lastSentAt).toLocaleTimeString()}` : ''}
              </Text>
            </View>
            <Pressable accessibilityRole="button" onPress={() => navigation.navigate('Shift')}
              style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: radii.pill, backgroundColor: colors.surface }}>
              <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 12 }}>{t('hub.shift')}</Text>
            </Pressable>
          </View>
        </Card>`r`n        {error ? <Text style={{ color: colors.danger, fontWeight: '600' }}>{error}</Text> : null}

        <Card style={{ marginBottom: 12, backgroundColor: colors.primarySoft }}>
          <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>{t('home.nextAction')}</Text>
          <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800', marginVertical: 6 }}>
            {dash?.activeOrders?.[0] ? `${t('home.reviewOrder')} ${dash.activeOrders[0].number}` : t('home.reviewRequests')}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => {
            const order = dash?.activeOrders?.[0];
            if (order) navigation.navigate('OrderDetail', { number: order.number });
            else navigation.navigate('Notifications');
          }}>
            <Text style={{ color: colors.primary, fontWeight: '700' }}>
              {dash?.activeOrders?.[0] ? t('home.openOrder') : t('home.viewRequests')} â†’
            </Text>
          </Pressable>
        </Card>

        <Card style={[styles.heroCard, { backgroundColor: colors.primary }]}>
          <Text style={styles.heroLabel}>{t('home.todayFees')}</Text>
          <Text style={styles.heroValue}>
            {formatMoney(dash?.today.associatedDeliveryFees ?? 0)}
          </Text>
          <Text style={styles.heroNote}>
            {t('home.feesNote')}
            {dash && !dash.payoutRulesConfigured ? ` Â· ${t('earnings.notConfigured')}` : ''}
          </Text>
        </Card>

        <View style={styles.statsGrid}>
          <Stat colors={colors} label={t('home.pendingToday')} value={String(dash?.today.pendingCount ?? 0)} />
          <Stat colors={colors} label={t('home.deliveredToday')} value={String(dash?.today.deliveredCount ?? 0)} />
          <Stat colors={colors} label={t('home.monthDelivered')} value={String(dash?.month.deliveredCount ?? 0)} />
          <Stat colors={colors} label={t('home.codHeld')} value={formatMoney(dash?.cod.heldAmount ?? 0)} hint={t('earnings.cod')} />
        </View>

        <Text style={[styles.section, { color: colors.textSecondary }]}>{t('home.quickActions')}</Text>
        <View style={styles.actions}>
          <Quick colors={colors} icon="cube" label={t('tabs.orders')} onPress={() => navigation.navigate('Orders')} />
          <Quick colors={colors} icon="coins" label={t('tabs.earnings')} onPress={() => navigation.navigate('Earnings')} />
          <Quick colors={colors} icon="route" label={t('hub.route')} onPress={() => navigation.navigate('RouteOptimize')} />
          <Quick colors={colors} icon="wallet" label={t('profile.cod')} onPress={() => navigation.navigate('CodCash')} />
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
          <Text style={[styles.section, { color: colors.textSecondary, marginTop: 0 }]}>{t('home.active')}</Text>
          <Pressable accessibilityRole="button" onPress={() => navigation.navigate('Orders')}>
            <Text style={{ color: colors.primary, fontWeight: '800' }}>{t('orders.viewDetails')} →</Text>
          </Pressable>
        </View>
        {(dash?.activeOrders || []).length === 0 ? (
          <Card style={{ backgroundColor: colors.surface }}>
            <Text style={{ color: colors.textSecondary }}>{t('home.noActive')}</Text>
          </Card>
        ) : (
          dash?.activeOrders.slice(0, 2).map((order) => (
            <Pressable
              key={order.number}
              onPress={() => navigation.navigate('OrderDetail', { number: order.number })}
            >
              <Card style={{ backgroundColor: colors.surface, marginBottom: 2 }}>
                <View style={styles.orderTop}>
                  <Text style={{ fontWeight: '800', color: colors.text }}>{order.number}</Text>
                  <Text style={{ color: colors.primary, fontWeight: '700', textTransform: 'capitalize' }}>
                    {order.status.replace(/_/g, ' ')}
                  </Text>
                </View>
                <Text style={{ color: colors.textSecondary, marginTop: 4, fontSize: 13 }}>
                  {order.customerName}
                </Text>
                <Text
                  style={{ color: colors.textSecondary, marginTop: 4, fontSize: 13 }}
                  numberOfLines={2}
                >
                  {order.addressLine || 'â€”'}
                </Text>
              </Card>
            </Pressable>
          ))
        )}

        <Text style={[styles.section, { color: colors.textSecondary }]}>{t('home.recent')}</Text>
        {(dash?.recentActivity || []).length === 0 ? (
          <Card style={{ backgroundColor: colors.surface }}>
            <Text style={{ color: colors.textSecondary }}>{t('home.noRecent')}</Text>
          </Card>
        ) : (
          dash?.recentActivity.map((order) => (
            <Pressable
              key={`${order.number}-${order.deliveredAt}`}
              onPress={() => navigation.navigate('OrderDetail', { number: order.number })}
            >
              <Card style={{ backgroundColor: colors.surface, marginBottom: 2 }}>
                <View style={styles.orderTop}>
                  <Text style={{ fontWeight: '800', color: colors.text }}>{order.number}</Text>
                  <Text style={{ fontWeight: '800', color: colors.primary }}>
                    {formatMoney(order.deliveryFee)}
                  </Text>
                </View>
                <Text style={{ color: colors.textSecondary, marginTop: 4, fontSize: 13 }}>
                  {order.customerName}
                  {order.deliveredAt ? ` Â· ${new Date(order.deliveredAt).toLocaleString()}` : ''}
                </Text>
              </Card>
            </Pressable>
          ))
        )}
      </View>

    </ScrollView>
  );
}

function Stat({
  colors,
  label,
  value,
  hint,
}: {
  colors: { surface: string; text: string; textSecondary: string; textMuted: string };
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <View style={[styles.stat, shadows.card, { backgroundColor: colors.surface }]}>
      <Text style={[styles.statValue, { color: colors.text }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: colors.textSecondary }]}>{label}</Text>
      {hint ? <Text style={{ marginTop: 2, color: colors.textMuted, fontSize: 10 }}>{hint}</Text> : null}
    </View>
  );
}

function Quick({
  colors,
  icon,
  label,
  onPress,
}: {
  colors: { surface: string; primary: string; text: string };
  icon: FaName;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={[styles.quick, shadows.card, { backgroundColor: colors.surface }]}
      onPress={onPress}
    >
      <Icon name={icon} size="lg" color={colors.primary} />
      <Text style={{ fontWeight: '700', color: colors.text, fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  hello: { ...typography.title, fontSize: 18 },
  riderId: { ...typography.caption, marginTop: 2 },
  bell: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  body: { marginTop: spacing.lg, gap: 12 },
  heroCard: { borderRadius: radii.lg, padding: spacing.lg },
  heroLabel: { color: 'rgba(255,255,255,0.85)', fontWeight: '700', fontSize: 12 },
  heroValue: { color: '#fff', fontSize: 32, fontWeight: '800', marginTop: 6 },
  heroNote: { color: 'rgba(255,255,255,0.8)', marginTop: 8, fontSize: 12, lineHeight: 17 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { width: '48%', flexGrow: 1, borderRadius: radii.md, padding: 14 },
  statValue: { fontSize: 18, fontWeight: '800' },
  statLabel: { marginTop: 4, fontSize: 12, fontWeight: '600' },
  section: { ...typography.subtitle, marginTop: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  quick: {
    width: '48%',
    flexGrow: 1,
    borderRadius: radii.md,
    paddingVertical: 16,
    alignItems: 'center',
    gap: 8,
  },
  orderTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
});