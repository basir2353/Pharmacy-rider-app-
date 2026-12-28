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
import { Avatar, ConfirmDialog } from '../components/ui';
import { SosButton } from '../components/SosButton';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { useOnline, type AvailabilityMode } from '../context/OnlineContext';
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
import { shadows } from '../theme';
import { Animated, StatusBar } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { EMERALD, GOLD, Orbs } from '../components/premium';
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
  const { online, mode, setMode } = useOnline();
  useCurrencyConfig(); // re-render money labels when admin changes currency
  const [dash, setDash] = useState<RiderDashboard | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [offlineOpen, setOfflineOpen] = useState(false);
  const [breakOpen, setBreakOpen] = useState(false);
  const [pendingMode, setPendingMode] = useState<AvailabilityMode | null>(null);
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

  const requestMode = (next: AvailabilityMode) => {
    if (next === 'offline' && mode !== 'offline') {
      setPendingMode('offline');
      setOfflineOpen(true);
      return;
    }
    if (next === 'break' && mode !== 'break') {
      setPendingMode('break');
      setBreakOpen(true);
      return;
    }
    setMode(next);
  };

  const focused = useIsFocused();
  const intro = React.useRef(new Animated.Value(0)).current;
  const pulse = React.useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.timing(intro, { toValue: 1, duration: 600, useNativeDriver: true }).start();
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.3, duration: 800, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 800, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [intro, pulse]);
  const slide = { opacity: intro, transform: [{ translateY: intro.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) }] };

  const panel = [styles.panel, shadows.card, { backgroundColor: colors.surface }];
  const muted = { color: colors.textSecondary, fontSize: 12 };
  const strong = { color: colors.text, fontWeight: '800' as const };
  const dot = mode === 'break' ? colors.warning : online ? colors.online : colors.textMuted;
  const gpsShown = ['active', 'permission_denied', 'gps_disabled', 'network_error'].includes(gps.status);
  const gpsTitle = gps.status === 'active' ? t('gps.active') : gps.status === 'permission_denied' ? t('gps.permission') : gps.status === 'gps_disabled' ? t('gps.disabled') : t('gps.network');

  const stats: [string, string, string][] = [
    ['hourglass-half', t('home.pendingToday'), String(dash?.today.pendingCount ?? 0)],
    ['check-circle', t('home.deliveredToday'), String(dash?.today.deliveredCount ?? 0)],
    ['calendar-check', t('home.monthDelivered'), String(dash?.month.deliveredCount ?? 0)],
    ['trophy', t('home.lifetime'), String(dash?.lifetime.deliveredCount ?? 0)],
    ['wallet', t('home.monthFees'), formatMoney(dash?.month.associatedDeliveryFees ?? 0)],
    ['money-bill-wave', t('home.codHeld'), formatMoney(dash?.cod.heldAmount ?? 0)],
  ];
  const actions: [string, string, () => void][] = [
    ['cube', t('tabs.orders'), () => navigation.navigate('Orders')],
    ['coins', t('tabs.earnings'), () => navigation.navigate('Earnings')],
    ['compass', t('map.title'), () => navigation.navigate('Map')],
    ['clock', 'Shift', () => navigation.navigate('Shift')],
    ['route', 'Route', () => navigation.navigate('RouteOptimize')],
    ['history', t('home.history'), () => navigation.navigate('DeliveryHistory')],
    ['chart-bar', t('home.dailySummary'), () => navigation.navigate('DailySummary')],
    ['life-ring', t('home.support'), () => navigation.navigate('Support')],
  ];

  const orderCard = (key: string, number: string, right: string, line: string) => (
    <Pressable key={key} style={panel} onPress={() => navigation.navigate('OrderDetail', { number })}>
      <View style={styles.between}>
        <Text style={strong}>{number}</Text>
        <Text style={{ color: colors.primary, fontWeight: '800', textTransform: 'capitalize' }}>{right}</Text>
      </View>
      <Text style={[muted, { marginTop: 5 }]} numberOfLines={2}>{line}</Text>
    </Pressable>
  );

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
    >
      {focused ? <StatusBar barStyle="light-content" /> : null}
      <View style={[styles.hero, { paddingTop: insets.top + 14 }]}>
        <Orbs />
        <View style={styles.headerRow}>
          <View style={styles.ring}>
            <Avatar name={rider?.name || 'Rider'} uri={photo || undefined} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.hello}>{t('home.hello')}, {rider?.name?.split(' ')[0] || 'Rider'}</Text>
            <Text style={styles.store}>{rider?.storeName || 'Hera Pharmacy'}</Text>
          </View>
          <SosButton />
          <Pressable style={styles.bell} onPress={() => navigation.navigate('Notifications')}>
            <Icon name="bell" size="md" color={GOLD} />
            {unread > 0 ? (
              <View style={[styles.count, { backgroundColor: colors.danger }]}>
                <Text style={styles.countText}>{unread > 9 ? '9+' : unread}</Text>
              </View>
            ) : null}
          </Pressable>
        </View>
        <View style={styles.feeCard}>
          <Text style={styles.feeLabel}>{t('home.todayFees')}</Text>
          <Text style={styles.fee}>{formatMoney(dash?.today.associatedDeliveryFees ?? 0)}</Text>
          <Text style={styles.note}>{t('home.feesNote')}</Text>
          {dash && !dash.payoutRulesConfigured ? (
            <View style={styles.warn}>
              <Text style={styles.warnText}>Payout: {t('earnings.notConfigured')}</Text>
            </View>
          ) : null}
        </View>
      </View>

      <Animated.View style={[styles.body, slide]}>
        <View style={panel}>
          <View style={styles.statusRow}>
            <Animated.View style={[styles.dot, { backgroundColor: dot, opacity: online ? pulse : 1 }]} />
            <Text style={strong}>
              {mode === 'break' ? t('availability.break') : online ? t('availability.online') : t('availability.offline')}
            </Text>
          </View>
          <View style={[styles.segment, { backgroundColor: colors.background }]}>
            {(['online', 'break', 'offline'] as const).map((item) => (
              <Pressable key={item} onPress={() => requestMode(item)} style={[styles.option, mode === item && { backgroundColor: item === 'online' ? EMERALD : item === 'break' ? '#B45309' : '#4B5563' }]}>
                <Text style={{ fontSize: 12, fontWeight: '800', color: mode === item ? '#FFFFFF' : colors.textSecondary }}>
                  {t('availability.' + item as Parameters<typeof t>[0])}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {error ? <Text style={{ color: colors.danger, fontWeight: '600' }}>{error}</Text> : null}
        {gpsShown ? (
          <View style={[styles.panel, { backgroundColor: gps.status === 'active' ? colors.primarySoft : colors.warningSoft }]}>
            <Text style={strong}>{gpsTitle}</Text>
            <Text style={muted}>{gps.message}</Text>
          </View>
        ) : null}

        <View style={styles.grid}>
          {stats.map(([icon, label, value]) => (
            <View key={label} style={[panel, styles.stat]}>
              <View style={[styles.iconCircle, { backgroundColor: colors.primarySoft }]}>
                <Icon name={icon as FaName} size="md" color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[strong, { fontSize: 17 }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
                <Text style={[muted, { fontSize: 11 }]}>{label}</Text>
              </View>
            </View>
          ))}
        </View>

        <Text style={[styles.section, { color: colors.text }]}>{t('home.quickActions')}</Text>
        <View style={[panel, styles.actions]}>
          {actions.map(([icon, label, go]) => (
            <Pressable key={label} style={styles.action} onPress={go}>
              <View style={styles.actionCircle}>
                <Icon name={icon as FaName} size="lg" color={GOLD} />
              </View>
              <Text style={[styles.actionText, { color: colors.text }]} numberOfLines={2}>{label}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={[styles.section, { color: colors.text }]}>{t('home.active')}</Text>
        {(dash?.activeOrders || []).length === 0 ? (
          <View style={panel}><Text style={muted}>{t('home.noActive')}</Text></View>
        ) : (
          dash?.activeOrders.map((o) => orderCard(o.number, o.number, o.status.replace(/_/g, ' '), [o.customerName, o.addressLine].filter(Boolean).join(' | ')))
        )}

        <Text style={[styles.section, { color: colors.text }]}>{t('home.recent')}</Text>
        {(dash?.recentActivity || []).length === 0 ? (
          <View style={panel}><Text style={muted}>{t('home.noRecent')}</Text></View>
        ) : (
          dash?.recentActivity.map((o) => orderCard(o.number + o.deliveredAt, o.number, formatMoney(o.deliveryFee), o.customerName))
        )}
      </Animated.View>

      <ConfirmDialog
        visible={offlineOpen}
        title={t('home.goOfflineTitle')}
        message={t('home.goOfflineBody')}
        confirmLabel={t('home.goOfflineConfirm')}
        cancelLabel={t('home.stayOnline')}
        onCancel={() => { setOfflineOpen(false); setPendingMode(null); }}
        onConfirm={() => { setOfflineOpen(false); setMode(pendingMode || 'offline'); setPendingMode(null); }}
      />
      <ConfirmDialog
        visible={breakOpen}
        title={t('availability.onBreakTitle')}
        message={t('availability.onBreakBody')}
        confirmLabel={t('availability.break')}
        cancelLabel={t('profile.cancel')}
        onCancel={() => { setBreakOpen(false); setPendingMode(null); }}
        onConfirm={() => { setBreakOpen(false); setMode(pendingMode || 'break'); setPendingMode(null); }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: 20, paddingBottom: 48, overflow: 'hidden', backgroundColor: EMERALD, borderBottomLeftRadius: 34, borderBottomRightRadius: 34 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  ring: { padding: 2, borderRadius: 30, borderWidth: 2, borderColor: GOLD },
  hello: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  store: { color: '#EFE3C2', fontSize: 12, marginTop: 2 },
  bell: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.1)' },
  count: { position: 'absolute', top: 3, right: 3, minWidth: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  countText: { color: '#FFFFFF', fontSize: 9, fontWeight: '800' },
  feeCard: { marginTop: 18, padding: 16, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.10)' },
  feeLabel: { color: '#F7EFD9', fontSize: 13, fontWeight: '700' },
  fee: { color: '#FFFFFF', fontSize: 36, fontWeight: '800', marginTop: 4 },
  note: { color: '#EFE3C2', fontSize: 12, marginTop: 4, lineHeight: 17 },
  warn: { alignSelf: 'flex-start', marginTop: 10, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, backgroundColor: '#F5E6C4' },
  warnText: { color: '#92400E', fontSize: 11, fontWeight: '800' },
  body: { marginTop: -26, paddingHorizontal: 16, gap: 12 },
  panel: { padding: 14, borderRadius: 20 },
  between: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  segment: { flexDirection: 'row', padding: 4, borderRadius: 16 },
  option: { flex: 1, alignItems: 'center', paddingVertical: 11, borderRadius: 13 },
  optionOn: { backgroundColor: EMERALD },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { width: '47%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconCircle: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  section: { fontSize: 16, fontWeight: '800', marginTop: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 4, rowGap: 16 },
  action: { width: '25%', alignItems: 'center', gap: 6 },
  actionCircle: { width: 52, height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: EMERALD },
  actionText: { fontSize: 11, fontWeight: '700', textAlign: 'center', paddingHorizontal: 2 },
});