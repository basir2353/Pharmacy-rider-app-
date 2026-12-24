import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '../components/Icon';
import { useTheme } from '../context/ThemeContext';
import { useI18n } from '../context/I18nContext';
import type { AppStackParamList } from '../navigation/types';
import { loadCodSubmissions, loadRiderHistory, loadRiderNotifications, loadRiderShiftHistory } from '../lib/api';
import { mergeRiderActivity, type ActivityEntry } from '../lib/activityFeed';
import { MORE_GROUPS } from '../lib/riderNavigation';
import type { TranslationKey } from '../i18n/translations';
import { Card } from '../components/ui';
import { radii, spacing } from '../theme';

function Hub({ title, subtitle, children }: { title: string; subtitle: string; children?: React.ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{subtitle}</Text>
      {children}
    </ScrollView>
  );
}

function RecentActivity() {
  const { colors } = useTheme();
  const { t } = useI18n();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const [entries, setEntries] = useState<ActivityEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [partial, setPartial] = useState(false);
  const request = useRef(0);
  const refresh = useCallback(() => {
    const version = ++request.current;
    setLoading(true);
    void Promise.allSettled([
      loadRiderHistory(), loadRiderShiftHistory(), loadCodSubmissions(), loadRiderNotifications(),
    ]).then(([deliveries, shifts, cash, notifications]) => {
      if (version !== request.current) return;
      setPartial([deliveries, shifts, cash, notifications].some((result) => result.status === 'rejected'));
      setEntries(mergeRiderActivity({
        deliveries: deliveries.status === 'fulfilled' ? deliveries.value : [],
        shifts: shifts.status === 'fulfilled' ? shifts.value : [],
        cash: cash.status === 'fulfilled' ? cash.value : [],
        notifications: notifications.status === 'fulfilled' ? notifications.value.notifications : [],
      }));
      setLoading(false);
    });
  }, []);
  useFocusEffect(useCallback(() => {
    refresh();
    return () => { request.current += 1; };
  }, [refresh]));
  const today = new Date().toDateString();
  const groups = [
    { title: 'Today', entries: entries.filter((entry) => new Date(entry.at).toDateString() === today) },
    { title: 'Earlier', entries: entries.filter((entry) => new Date(entry.at).toDateString() !== today) },
  ].filter((group) => group.entries.length > 0);
  const completedCount = entries.filter((entry) => isCompletedActivity(entry)).length;
  const destination = { delivery: 'DeliveryHistory', shift: 'Shift', cash: 'CodCash', notification: 'Notifications' } as const;
  const icon = { delivery: 'box', shift: 'clock', cash: 'wallet', notification: 'bell' } as const;

  return (
    <View style={styles.activityWrap}>
      <Card style={[styles.activitySummary, { backgroundColor: colors.primarySoft }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>RECENT RIDER ACTIVITY</Text>
          <Text style={{ color: colors.text, fontSize: 19, fontWeight: '800', marginTop: 4 }}>{`${entries.length} recent updates`}</Text>
        </View>
        <View style={[styles.summaryCount, { backgroundColor: colors.surface }]}>
          <Text style={{ color: colors.primary, fontSize: 18, fontWeight: '800', textAlign: 'center' }}>{completedCount}</Text>
          <Text style={{ color: colors.textMuted, fontSize: 10, textAlign: 'center' }}>completed</Text>
        </View>
      </Card>

      {partial ? (
        <View accessibilityRole="alert" style={[styles.partialBanner, { borderColor: colors.warning, backgroundColor: colors.warningSoft }]}>
          <Text style={{ color: colors.text, flex: 1, fontSize: 12 }}>Some activity sources did not load.</Text>
          <Pressable accessibilityRole="button" onPress={refresh} style={styles.retryButton}>
            <Text style={{ color: colors.primary, fontWeight: '800' }}>{t('chat.retry')}</Text>
          </Pressable>
        </View>
      ) : null}
      {loading ? (
        <Card style={styles.activityState}>
          <ActivityIndicator color={colors.primary} />
          <Text style={{ color: colors.textSecondary, marginTop: 10 }}>{t('common.loading')}</Text>
        </Card>
      ) : !entries.length ? (
        <Card style={styles.activityState}>
          <View style={[styles.emptyIcon, { backgroundColor: colors.primarySoft }]}><Icon name="history" color={colors.primary} size="lg" /></View>
          <Text style={{ color: colors.text, fontWeight: '800', marginTop: 10 }}>No recent activity</Text>
          <Text style={{ color: colors.textSecondary, marginTop: 4, textAlign: 'center' }}>{t('history.empty')}</Text>
          <Pressable accessibilityRole="button" onPress={refresh} style={styles.retryButton}>
            <Text style={{ color: colors.primary, fontWeight: '800' }}>Refresh activity</Text>
          </Pressable>
        </Card>
      ) : groups.map((group) => (
        <View key={group.title} style={styles.timelineGroup}>
          <View style={styles.dateHeading}>
            <Text style={[styles.groupTitle, { color: colors.text }]}>{group.title}</Text>
            <Text style={{ color: colors.textMuted, fontSize: 11 }}>{group.entries.length} {group.entries.length === 1 ? 'event' : 'events'}</Text>
          </View>
          {group.entries.map((entry, index) => {
            const done = isCompletedActivity(entry);
            const status = entry.kind === 'notification' ? 'Update' : entry.detail.replace(/_/g, ' ');
            return (
              <View key={entry.key} style={styles.timelineItem}>
                <View style={styles.timelineRail}>
                  <View style={[styles.timelineDot, { backgroundColor: done ? colors.primary : colors.warning }]} />
                  {index < group.entries.length - 1 ? <View style={[styles.timelineLine, { backgroundColor: colors.border }]} /> : null}
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={`${entry.title}. ${status}. ${new Date(entry.at).toLocaleString()}`}
                  style={({ pressed }) => [styles.eventCard, { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.78 : 1 }]}
                  onPress={() => navigation.navigate(destination[entry.kind])}>
                  <View style={[styles.eventIcon, { backgroundColor: done ? colors.primarySoft : colors.warningSoft }]}>
                    <Icon name={icon[entry.kind]} color={done ? colors.primary : colors.warning} size="md" />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={styles.eventTop}>
                      <Text style={[styles.eventTitle, { color: colors.text }]} numberOfLines={1}>{entry.title}</Text>
                      <View style={[styles.statusPill, { backgroundColor: done ? colors.primarySoft : colors.warningSoft }]}>
                        <Text style={{ color: done ? colors.primary : colors.warning, fontSize: 10, fontWeight: '800', textTransform: 'capitalize' }}>{status}</Text>
                      </View>
                    </View>
                    {entry.kind !== 'delivery' ? <Text style={[styles.detail, { color: colors.textSecondary }]} numberOfLines={2}>{entry.detail}</Text> : null}
                    <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 7 }}>
                      {group.title === 'Today'
                        ? new Date(entry.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
                        : new Date(entry.at).toLocaleString()}
                    </Text>
                  </View>
                  <Icon name="chevron-right" size="sm" color={colors.textMuted} />
                </Pressable>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function isCompletedActivity(entry: ActivityEntry) {
  if (entry.kind === 'notification') return false;
  const status = entry.detail.toLowerCase().replace(/_/g, ' ');
  return ['delivered', 'completed', 'approved', 'reconciled', 'paid', 'ended'].some((word) => status.includes(word));
}

export function ActivityScreen() {
  const { t } = useI18n();
  return <Hub title={t('tabs.activity')} subtitle={t('hub.activitySub')}><RecentActivity /></Hub>;
}

export function MoreScreen() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  return (
    <Hub title={t('tabs.more')} subtitle={t('hub.moreSub')}>
      {MORE_GROUPS.map((group) => (
        <View key={group.title} style={styles.group}>
          <Text style={[styles.groupTitle, { color: colors.textSecondary }]}>{group.title}</Text>
          <View style={[styles.list, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {group.items.map((item, index) => (
              <Pressable key={item.screen} accessibilityRole="button"
                accessibilityLabel={`${t(item.labelKey as TranslationKey)}. ${t(item.detailKey as TranslationKey)}`}
                onPress={() => item.screen === 'DeliveryHistory'
                  ? navigation.navigate('DeliveryHistory', { status: 'all' })
                  : navigation.navigate(item.screen)}
                style={({ pressed }) => [styles.row, {
                  borderTopColor: colors.border,
                  borderTopWidth: index ? StyleSheet.hairlineWidth : 0,
                  opacity: pressed ? 0.72 : 1,
                }]}>
                <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}>
                  <Icon name={item.icon} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: colors.text }]}>{t(item.labelKey as TranslationKey)}</Text>
                  <Text style={[styles.detail, { color: colors.textSecondary }]}>{t(item.detailKey as TranslationKey)}</Text>
                </View>
                <Icon name="chevron-right" size="sm" color={colors.textMuted} />
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </Hub>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 120 },
  title: { fontSize: 28, fontWeight: '800' },
  subtitle: { fontSize: 14, marginTop: 4, marginBottom: 8 },
  group: { marginTop: 16 },
  groupTitle: { fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.7, marginBottom: 8 },
  list: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 18, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12, minHeight: 72 },
  icon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 15, fontWeight: '700' },
  detail: { fontSize: 12, marginTop: 3, lineHeight: 17 },
  activityWrap: { gap: spacing.md, marginTop: spacing.sm },
  activitySummary: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  summaryCount: { minWidth: 68, borderRadius: radii.md, paddingHorizontal: 9, paddingVertical: 7 },
  partialBanner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1, borderRadius: radii.md, padding: spacing.md },
  retryButton: { borderRadius: radii.pill, paddingHorizontal: 12, paddingVertical: 8 },
  activityState: { alignItems: 'center', paddingVertical: spacing.xl },
  emptyIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 16 },
  timelineGroup: { gap: spacing.sm, marginTop: spacing.sm },
  dateHeading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 2 },
  timelineItem: { flexDirection: 'row', alignItems: 'stretch', gap: spacing.sm },
  timelineRail: { width: 18, alignItems: 'center' },
  timelineDot: { width: 10, height: 10, borderRadius: 5, marginTop: 18 },
  timelineLine: { width: 2, flex: 1, marginTop: 3, marginBottom: -spacing.sm },
  eventCard: { flex: 1, minHeight: 78, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: StyleSheet.hairlineWidth, borderRadius: radii.lg, padding: spacing.md },
  eventIcon: { width: 38, height: 38, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  eventTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs },
  eventTitle: { flex: 1, fontSize: 14, fontWeight: '800' },
  statusPill: { borderRadius: radii.pill, paddingHorizontal: 8, paddingVertical: 4 },
});
