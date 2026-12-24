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
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useI18n } from '../context/I18nContext';
import { useTheme } from '../context/ThemeContext';
import {
  loadRiderNotifications,
  loadRiderOffers,
  markRiderNotificationsRead,
  respondToRiderOffer,
} from '../lib/api';
import type { AppStackParamList } from '../navigation/types';
import type { RiderNotification } from '../types';
import { radii, shadows, spacing, typography } from '../theme';

/** Fix common UTF-8 mojibake already stored in notification bodies (e.g. â€” → —). */
function cleanNotificationText(value: string): string {
  return value
    .replace(/\u00e2\u20ac\u201d/g, '—')
    .replace(/â€”/g, '—')
    .replace(/â€“/g, '–')
    .replace(/â€™/g, "'")
    .replace(/â€œ|â€\x9d/g, '"')
    .trim();
}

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
  const [offers, setOffers] = useState<Awaited<ReturnType<typeof loadRiderOffers>>['offers']>([]);
  const [offerBusyId, setOfferBusyId] = useState<string | null>(null);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<ActivityFilter>('all');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [payload, offersPayload] = await Promise.all([
        loadRiderNotifications(),
        loadRiderOffers().catch(() => ({ summary: null, offers: [] })),
      ]);
      setItems(payload.notifications || []);
      setOffers(offersPayload.offers || []);
      setUnread(payload.unreadCount || 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  const handleOfferResponse = async (offerId: string, response: 'accepted' | 'rejected') => {
    if (offerBusyId) return;
    setOfferBusyId(offerId);
    setError('');
    try {
      await respondToRiderOffer(offerId, response);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not respond to offer');
    } finally {
      setOfferBusyId(null);
    }
  };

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
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top + 8 }}>
      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.goBack()}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          style={styles.backBtn}
        >
          <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 18 }}>←</Text>
        </Pressable>
        <Text style={[typography.title, { color: colors.text, fontSize: 20, flex: 1 }]}>
          Activity Center
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t('notifications.markAll')} (${unread})`}
          onPress={() =>
            void markRiderNotificationsRead(true)
              .then(() => refresh())
              .catch((err) => setError(err instanceof Error ? err.message : t('common.error')))
          }
        >
          <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12 }}>
            {t('notifications.markAll')} ({unread})
          </Text>
        </Pressable>
      </View>

      <Text style={[styles.hubIntro, { color: colors.textSecondary }]}>
        Assignment, pickup, delivery, COD and GPS alerts. Orders open only when assigned to you.
      </Text>
      {error && items.length ? <Text accessibilityRole="alert" style={{ color: colors.danger, paddingHorizontal: spacing.xl, marginBottom: spacing.sm, fontWeight: '600' }}>{error}</Text> : null}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterScroll}
        contentContainerStyle={styles.filterRow}
      >
        {filters.map((entry) => {
          const active = filter === entry.key;
          return (
            <Pressable
              key={entry.key}
              style={[
                styles.filterChip,
                { borderColor: colors.border, backgroundColor: colors.surface },
                active && { borderColor: colors.primary, backgroundColor: colors.primarySoft },
              ]}
              onPress={() => setFilter(entry.key)}
            >
              <Text
                style={{
                  color: active ? colors.primary : colors.textSecondary,
                  fontWeight: '700',
                  fontSize: 12,
                }}
              >
                {entry.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingTop: spacing.sm, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} />}
        ListHeaderComponent={
          offers.length > 0 ? (
            <View style={{ marginBottom: 12 }}>
              <Text style={{ fontWeight: '800', fontSize: 13, color: colors.textSecondary, marginBottom: 8, textTransform: 'uppercase' }}>
                Delivery Assignment Offers
              </Text>
              {offers.slice(0, 10).map((offer) => {
                const actionable = offer.status === 'pending' || offer.status === 'notified';
                const busy = offerBusyId === offer.id;
                return (
                  <View
                    key={offer.id}
                    style={[
                      styles.card,
                      shadows.card,
                      {
                        backgroundColor: colors.surface,
                        borderColor: actionable ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ fontWeight: '800', color: colors.text, fontSize: 15 }}>
                        {offer.orderNumber}
                      </Text>
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: '800',
                          color: actionable ? colors.primary : colors.textSecondary,
                          textTransform: 'uppercase',
                        }}
                      >
                        {offer.status}
                      </Text>
                    </View>
                    <Text style={{ marginTop: 4, color: colors.textSecondary, fontSize: 13 }}>
                      {offer.customerName} · {offer.addressLine || 'Delivery address'}
                    </Text>
                    <Text style={{ marginTop: 4, color: colors.textMuted, fontSize: 12 }}>
                      Expires: {new Date(offer.expiresAt).toLocaleString()}
                    </Text>
                    {actionable ? (
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                        <Pressable
                          disabled={busy}
                          onPress={() => void handleOfferResponse(offer.id, 'accepted')}
                          style={{
                            flex: 1,
                            backgroundColor: colors.primary,
                            paddingVertical: 10,
                            borderRadius: radii.sm,
                            alignItems: 'center',
                          }}
                        >
                          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>
                            {busy ? 'Working…' : 'Accept'}
                          </Text>
                        </Pressable>
                        <Pressable
                          disabled={busy}
                          onPress={() => void handleOfferResponse(offer.id, 'rejected')}
                          style={{
                            flex: 1,
                            backgroundColor: colors.surface,
                            borderWidth: 1,
                            borderColor: colors.border,
                            paddingVertical: 10,
                            borderRadius: radii.sm,
                            alignItems: 'center',
                          }}
                        >
                          <Text style={{ color: colors.danger, fontWeight: '800', fontSize: 13 }}>
                            Reject
                          </Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : undefined
        }
        ListEmptyComponent={loading ? (
          <View style={[styles.state, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <ActivityIndicator color={colors.primary} />
            <Text style={{ textAlign: 'center', color: colors.textSecondary, marginTop: 10 }}>{t('common.loading')}</Text>
          </View>
        ) : error ? (
          <Pressable accessibilityRole="button" onPress={() => void refresh()} style={[styles.state, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={{ textAlign: 'center', color: colors.danger }}>{error}</Text>
            <Text style={{ color: colors.primary, fontWeight: '800', marginTop: 10 }}>{t('chat.retry')}</Text>
          </Pressable>
        ) : (
          <View style={[styles.state, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={{ textAlign: 'center', color: colors.textMuted }}>{t('notifications.empty')}</Text>
          </View>
        )}
        renderItem={({ item }) => {
          const kind = activityFilter(item);
          const orderNumber = orderNumberFromItem(item);
          return (
            <Pressable
              style={[
                styles.card,
                shadows.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
                !item.read && { borderColor: colors.primary },
              ]}
              onPress={() => void openItem(item)}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: '700',
                  color: colors.primary,
                  textTransform: 'uppercase',
                  letterSpacing: 0.4,
                }}
              >
                {kind}
              </Text>
              <Text style={{ fontWeight: '800', color: colors.text, marginTop: 6, fontSize: 16 }}>
                {cleanNotificationText(item.title)}
              </Text>
              <Text style={{ marginTop: 6, color: colors.textSecondary, lineHeight: 20, fontSize: 13 }}>
                {cleanNotificationText(item.body)}
              </Text>
              <Text style={{ marginTop: 10, color: colors.textMuted, fontSize: 11 }}>
                {new Date(item.createdAt).toLocaleString()}
              </Text>
              {orderNumber && item.orderAccessible === true ? (
                <Text style={{ marginTop: 10, color: colors.primary, fontWeight: '700', fontSize: 13 }}>
                  {t('notifications.openOrder')} {orderNumber}
                </Text>
              ) : orderNumber ? (
                <Text style={{ marginTop: 10, color: colors.textMuted, fontSize: 11 }}>
                  {t('notifications.notAssigned')}
                </Text>
              ) : null}
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  backBtn: {
    paddingVertical: 4,
    paddingRight: 4,
  },
  hubIntro: {
    paddingHorizontal: spacing.xl,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: spacing.md,
  },
  filterScroll: {
    flexGrow: 0,
    marginBottom: spacing.sm,
  },
  filterRow: {
    paddingHorizontal: spacing.xl,
    paddingRight: spacing.xxl,
    gap: 8,
    alignItems: 'center',
  },
  filterChip: {
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  card: {
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  state: { marginHorizontal: spacing.xl, marginTop: 24, padding: spacing.xl, borderRadius: radii.lg, borderWidth: 1, alignItems: 'center' },
});
