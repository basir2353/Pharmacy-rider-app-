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
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '../components/Icon';
import { EMERALD, GOLD } from '../components/premium';
import { StatusBar } from 'react-native';
import { useI18n } from '../context/I18nContext';
import { useTheme } from '../context/ThemeContext';
import { loadRiderNotifications, markRiderNotificationsRead } from '../lib/api';
import type { AppStackParamList } from '../navigation/types';
import type { RiderNotification } from '../types';
import { radii, shadows, spacing, typography } from '../theme';

function orderNumberFromItem(item: RiderNotification): string {
  const data = item.data || {};
  if (typeof data.orderNumber === 'string' && data.orderNumber.trim()) return data.orderNumber.trim();
  if (typeof data.number === 'string' && data.number.trim()) return data.number.trim();
  return '';
}

type ActivityFilter = 'all' | 'assignment' | 'pickup' | 'delivery' | 'cod' | 'gps' | 'other';

function activityFilter(item: RiderNotification): ActivityFilter {
  const type = (item.type || '').toLowerCase();
  const title = `${item.title} ${item.body}`.toLowerCase();
  if (type.includes('cod') || title.includes('cod') || title.includes('cash')) return 'cod';
  if (type.includes('gps') || title.includes('location') || title.includes('gps')) return 'gps';
  if (type.includes('pickup') || title.includes('pickup') || title.includes('picked')) return 'pickup';
  if (
    type.includes('deliver') ||
    title.includes('deliver') ||
    title.includes('otp') ||
    title.includes('proof')
  ) {
    return 'delivery';
  }
  if (
    type.includes('assign') ||
    title.includes('assign') ||
    title.includes('new delivery') ||
    title.includes('reassign')
  ) {
    return 'assignment';
  }
  return 'other';
}

export function NotificationsScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { t } = useI18n();
  const { colors } = useTheme();
  const [items, setItems] = useState<RiderNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<ActivityFilter>('all');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await loadRiderNotifications();
      setItems(payload.notifications || []);
      setUnread(payload.unreadCount || 0);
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

  const filtered = useMemo(() => {
    if (filter === 'all') return items;
    return items.filter((item) => activityFilter(item) === filter);
  }, [filter, items]);

  const openItem = async (item: RiderNotification) => {
    if (!item.read) {
      try {
        await markRiderNotificationsRead(false, [item.id]);
      } catch {
        /* still allow refresh */
      }
    }
    const orderNumber = orderNumberFromItem(item);
    if (orderNumber && item.orderAccessible === true) {
      navigation.navigate('OrderDetail', { number: orderNumber });
      return;
    }
    void refresh();
  };

  const filters: Array<{ key: ActivityFilter; label: string }> = [
    { key: 'all', label: `All (${items.length})` },
    { key: 'assignment', label: 'Assignments' },
    { key: 'pickup', label: 'Pickup' },
    { key: 'delivery', label: 'Delivery' },
    { key: 'cod', label: 'COD' },
    { key: 'gps', label: 'GPS' },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar barStyle="light-content" />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Pressable
          onPress={() => navigation.goBack()}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          style={styles.backBtn}
        >
          <Icon name={'arrow-left' as any} size="md" color={GOLD} />
        </Pressable>
        <Text style={[typography.title, { color: '#FFFFFF', fontSize: 20, flex: 1 }]}>
          Activity Center
        </Text>
        <Pressable
          onPress={() =>
            void markRiderNotificationsRead(true)
              .then(() => refresh())
              .catch((err) => setError(err instanceof Error ? err.message : t('common.error')))
          }
        >
          <Text style={{ color: GOLD, fontWeight: '700', fontSize: 12 }}>
            {t('notifications.markAll')} ({unread})
          </Text>
        </Pressable>
      </View>

      <Text style={[styles.hubIntro, { color: colors.textSecondary }]}>
        Your delivery, COD and GPS alerts.
      </Text>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterBar}
        contentContainerStyle={styles.filterRow}
      >
        {filters.map((entry) => (
          <Pressable
            key={entry.key}
            style={[
              styles.filterChip,
              { borderColor: colors.border, backgroundColor: colors.surface },
              filter === entry.key && { borderColor: EMERALD, backgroundColor: EMERALD },
            ]}
            onPress={() => setFilter(entry.key)}
          >
            <Text
              style={{
                color: filter === entry.key ? '#FFFFFF' : colors.textSecondary,
                fontWeight: '700',
                fontSize: 12,
              }}
            >
              {entry.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: spacing.xl, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <View style={[styles.emptyIcon, { backgroundColor: colors.primarySoft }]}>
              <Icon name="bell" size="hero" color={colors.primary} />
            </View>
            <Text style={{ textAlign: 'center', color: colors.textSecondary, fontWeight: '700' }}>
              {error || t('notifications.empty')}
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            style={[
              styles.card,
              shadows.card,
              { backgroundColor: colors.surface },
              !item.read && { borderWidth: 1, borderColor: colors.primary },
            ]}
            onPress={() => void openItem(item)}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primary, textTransform: 'uppercase' }}>
              {activityFilter(item)}
            </Text>
            <Text style={{ fontWeight: '800', color: colors.text, marginTop: 4 }}>{item.title}</Text>
            <Text style={{ marginTop: 4, color: colors.textSecondary, lineHeight: 18 }}>{item.body}</Text>
            <Text style={{ marginTop: 8, color: colors.textMuted, fontSize: 11 }}>
              {new Date(item.createdAt).toLocaleString()}
            </Text>
            {orderNumberFromItem(item) && item.orderAccessible === true ? (
              <Text style={{ marginTop: 8, color: colors.primary, fontWeight: '700', fontSize: 12 }}>
                {t('notifications.openOrder')} {orderNumberFromItem(item)}
              </Text>
            ) : orderNumberFromItem(item) ? (
              <Text style={{ marginTop: 8, color: colors.textMuted, fontSize: 11 }}>
                {t('notifications.notAssigned')}
              </Text>
            ) : null}
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 18, backgroundColor: EMERALD, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, marginBottom: 12 },
  backBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)' },
  hubIntro: {
    paddingHorizontal: spacing.xl,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: spacing.sm,
  },
  filterBar: { flexGrow: 0 },
  empty: { alignItems: 'center', gap: 14, marginTop: 64 },
  emptyIcon: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center' },
  filterRow: {
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    gap: 8,
    paddingBottom: spacing.sm,
  },
  filterChip: {
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  hubIntro: {
    paddingHorizontal: spacing.xl,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: spacing.sm,
  },
  filterRow: {
    paddingHorizontal: spacing.xl,
    gap: 8,
    paddingBottom: spacing.sm,
  },
  filterChip: {
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  card: {
    borderRadius: radii.lg,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
});
