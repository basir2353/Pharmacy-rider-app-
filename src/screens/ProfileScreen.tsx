import { Switch } from 'react-native';
import React, { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type FaName } from '../components/Icon';
import { Avatar, Card, ConfirmDialog, OnlineToggle, PrimaryButton } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { useOnline, type AvailabilityMode } from '../context/OnlineContext';
import { useTheme } from '../context/ThemeContext';
import { EMERALD, FadeIn, GOLD, PageHeader, PInput } from '../components/premium';
import { resolveMediaUrl, setRiderAvailability } from '../lib/api';
import { getPushSetupStatus } from '../lib/pushNotifications';
import {
  getGpsSnapshot,
  pingRiderGpsNow,
  subscribeGps,
  type GpsSnapshot,
} from '../lib/riderGps';
import type { AppStackParamList } from '../navigation/types';
import { radii, spacing, typography } from '../theme';

export function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { rider, user, refreshProfile, signOut } = useAuth();
  const { t, language, setLanguage } = useI18n();
  const { colors, themeMode, setThemeMode, isDark } = useTheme();
  const { online, mode, setMode, setOnline } = useOnline();
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [offlineOpen, setOfflineOpen] = useState(false);
  const [breakOpen, setBreakOpen] = useState(false);
  const [pendingMode, setPendingMode] = useState<AvailabilityMode | null>(null);
  const [gps, setGps] = useState<GpsSnapshot>(getGpsSnapshot());
  const pushStatus = getPushSetupStatus();
  const [open, setOpen] = useState('contact');
  const photo = resolveMediaUrl(rider?.profilePhoto);
  const storePhone = rider?.storePhone || '';

  useEffect(() => {
    void refreshProfile().catch(() => undefined);
  }, [refreshProfile]);

  useEffect(() => subscribeGps(setGps), []);

  const pingGps = async () => {
    setBusy(true);
    setMsg('');
    try {
      // Manual ping uses the shared GPS loop (same POST /rider/location contract).
      await pingRiderGpsNow(true);
      const snap = getGpsSnapshot();
      if (snap.lastSentAt) {
        setMsg(`Location updated at ${new Date(snap.lastSentAt).toLocaleTimeString()}`);
      } else {
        setMsg(snap.message || 'GPS update failed');
      }
      // Do not flip availability — a manual GPS ping must not make an offline rider assignable.
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'GPS update failed');
    } finally {
      setBusy(false);
    }
  };

  const confirmLogout = async () => {
    setLoggingOut(true);
    try {
      // Go offline before token clear so auto-assign stops seeing this rider.
      try {
        await setRiderAvailability({ online: false, onBreak: false });
      } catch {
        /* still sign out locally */
      }
      await signOut();
      setLogoutOpen(false);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Could not log out');
      setLoggingOut(false);
    }
  };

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

  const card = [styles.card, { backgroundColor: colors.surface }];
  const strong = { color: colors.text, fontWeight: '800' as const };
  const muted = { color: colors.textSecondary, fontSize: 12 };
  const filled = [rider?.phone, rider?.email, rider?.address, rider?.vehicle, rider?.vehicleRegistration, rider?.emergencyContact, rider?.emergencyPhone, photo];
  const percent = Math.round((filled.filter(Boolean).length / filled.length) * 100);

  const menu: [string, string, () => void][] = [
    ['user-edit', t('profile.edit'), () => navigation.navigate('EditProfile')],
    ['business-time', 'Duty shift', () => navigation.navigate('Shift')],
    ['route', 'Smart route', () => navigation.navigate('RouteOptimize')],
    ['history', t('profile.history'), () => navigation.navigate('DeliveryHistory')],
    ['coins', t('profile.cod'), () => navigation.navigate('CodCash')],
    ['chart-bar', t('profile.dailySummary'), () => navigation.navigate('DailySummary')],
    ['bell', t('profile.notifications'), () => navigation.navigate('Notifications')],
    ['life-ring', t('profile.support'), () => navigation.navigate('Support')],
  ];

  const groups: [string, string, [string, string, string | undefined | null][]][] = [
    ['contact', 'Contact details', [
      ['phone', 'Phone', rider?.phone],
      ['envelope', 'Email', rider?.email || user?.email],
      ['map-marker', 'Address', rider?.address],
      ['ambulance', 'Emergency contact', [rider?.emergencyContact, rider?.emergencyPhone].filter(Boolean).join(' | ')],
    ]],
    ['vehicle', 'Vehicle and documents', [
      ['motorcycle', 'Vehicle', rider?.vehicle],
      ['id-card', 'Registration', rider?.vehicleRegistration],
      ['file-image', 'Documents', rider?.documents?.status?.replace(/_/g, ' ') || 'incomplete'],
    ]],
    ['store', 'Pharmacy', [
      ['store', 'Pharmacy', rider?.storeName],
      ['map-marker', 'Store address', rider?.storeAddress],
      ['phone', 'Store phone', storePhone],
      ['calendar', 'Joined', rider?.joinedAt ? new Date(rider.joinedAt).toLocaleDateString() : ''],
    ]],
    ['system', 'GPS and notifications', [
      ['crosshairs', 'Live GPS', gps.status.replace(/_/g, ' ')],
      ['bell', 'Push', pushStatus.permissionDenied ? 'Permission denied' : pushStatus.tokenRegistered ? 'Active' : 'In-app inbox only'],
    ]],
  ];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ paddingBottom: 40 }}>
      <PageHeader title={t('profile.title')}>
        <View style={styles.hero}>
          <View style={styles.heroRow}>
            <Pressable style={styles.ring} onPress={() => navigation.navigate('EditProfile')}>
              <Avatar name={rider?.name || 'Rider'} uri={photo || undefined} size={72} />
              <View style={styles.camera}>
                <Icon name={'camera' as FaName} size="sm" color={EMERALD} />
              </View>
            </Pressable>
            <View style={styles.heroInfo}>
              <Text style={styles.name} numberOfLines={1}>{rider?.name || 'Rider'}</Text>
              <Text style={styles.email} numberOfLines={1}>{user?.email || rider?.email || '-'}</Text>
              <View style={styles.badges}>
                <View style={[styles.chip, styles.chipSolid]}>
                  <Text style={[styles.chipText, { color: EMERALD }]}>{(rider?.approvalStatus || 'pending').replace(/_/g, ' ').toUpperCase()}</Text>
                </View>
                <View style={styles.chip}>
                  <Text style={styles.chipText}>{rider?.active ? 'ACTIVE' : 'INACTIVE'}</Text>
                </View>
              </View>
            </View>
          </View>
          <View style={styles.progress}>
            <View style={styles.progressTop}>
              <Text style={styles.progressText}>Profile {percent}% complete</Text>
              {percent < 100 ? (
                <Pressable style={styles.editBtn} onPress={() => navigation.navigate('EditProfile')}>
                  <Text style={styles.editText}>{t('profile.edit')}</Text>
                </Pressable>
              ) : null}
            </View>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${percent}%` }]} />
            </View>
          </View>
        </View>
      </PageHeader>

      <View style={styles.body}>
        <FadeIn>
          <View style={card}>
            <Text style={[strong, { marginBottom: 12 }]}>Availability</Text>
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
        </FadeIn>

        <FadeIn index={1}>
          <View style={[card, styles.grid]}>
            {menu.map(([icon, label, go]) => (
              <Pressable key={label} style={styles.tile} onPress={go}>
                <View style={styles.circle}>
                  <Icon name={icon as FaName} size="lg" color={GOLD} />
                </View>
                <Text style={[styles.tileText, { color: colors.text }]} numberOfLines={2}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </FadeIn>

        <Text style={[styles.heading, { color: colors.textMuted }]}>MY INFORMATION</Text>
        <View style={[styles.list, { backgroundColor: colors.surface }]}>
          {groups.map(([id, title, rows], i) => (
            <View key={id} style={i > 0 && [styles.line, { borderTopColor: colors.border }]}>
              <Pressable style={styles.item} onPress={() => setOpen(open === id ? '' : id)}>
                <View style={[styles.box, { backgroundColor: colors.primarySoft }]}>
                  <Icon name={({ contact: 'address-book', vehicle: 'motorcycle', store: 'store', system: 'crosshairs' } as Record<string, string>)[id] as FaName} size="md" color={colors.primary} />
                </View>
                <Text style={[styles.itemText, { color: colors.text }]}>{title}</Text>
                <Icon name={open === id ? 'chevron-up' : 'chevron-down'} size="sm" color={colors.textMuted} />
              </Pressable>
              {open === id ? (
                <View style={[styles.details, { backgroundColor: colors.background }]}>
                  {rows.map(([icon, label, value]) => (
                    <View key={label} style={styles.pair}>
                      <Text style={{ color: colors.textMuted, fontSize: 12 }}>{label}</Text>
                      <Text style={[styles.pairValue, { color: colors.text }]}>{value || '-'}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ))}
        </View>

        <Text style={[styles.heading, { color: colors.textMuted }]}>PREFERENCES</Text>
        <View style={[styles.list, { backgroundColor: colors.surface }]}>
          <View style={styles.item}>
            <View style={[styles.box, { backgroundColor: colors.primarySoft }]}>
              <Icon name={'moon' as FaName} size="md" color={colors.primary} />
            </View>
            <Text style={[styles.itemText, { color: colors.text }]}>{t('profile.themeDark')} mode</Text>
            <Switch value={isDark} onValueChange={(v) => setThemeMode(v ? 'dark' : 'light')} trackColor={{ false: '#D1D5DB', true: EMERALD }} thumbColor={isDark ? GOLD : '#FFFFFF'} />
          </View>
          <View style={[styles.item, styles.line, { borderTopColor: colors.border }]}>
            <View style={[styles.box, { backgroundColor: colors.primarySoft }]}>
              <Icon name={'globe' as FaName} size="md" color={colors.primary} />
            </View>
            <Text style={[styles.itemText, { color: colors.text }]}>{t('profile.language')}</Text>
            <View style={[styles.lang, { backgroundColor: colors.background }]}>
              {([['en', 'English'], ['ur', '\u0627\u0631\u062F\u0648']] as const).map(([id, label]) => (
                <Pressable key={id} onPress={() => setLanguage(id)} style={[styles.langOption, language === id && styles.optionOn]}>
                  <Text style={{ fontSize: 12, fontWeight: '800', color: language === id ? GOLD : colors.textSecondary }}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>

        <Text style={[styles.heading, { color: colors.textMuted }]}>QUICK HELP</Text>
        <View style={[styles.list, { backgroundColor: colors.surface }]}>
          {storePhone ? (
            <Pressable style={[styles.item, styles.line, { borderTopWidth: 0 }]} onPress={() => void Linking.openURL(`tel:${storePhone.replace(/\s+/g, '')}`)}>
              <View style={styles.boxDark}>
                <Icon name={'phone' as FaName} size="md" color={GOLD} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.itemText, { color: colors.text }]}>{t('profile.callPharmacy')}</Text>
                <Text style={muted}>{storePhone}</Text>
              </View>
              <Icon name={'chevron-right' as FaName} size="sm" color={colors.textMuted} />
            </Pressable>
          ) : null}
          <Pressable disabled={busy} style={[styles.item, styles.line, { borderTopColor: colors.border }]} onPress={() => void pingGps()}>
            <View style={styles.boxDark}>
              <Icon name={'crosshairs' as FaName} size="md" color={GOLD} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.itemText, { color: colors.text }]}>{t('profile.gpsPing')}</Text>
              <Text style={muted}>{busy ? t('common.loading') : msg || 'Share your current location'}</Text>
            </View>
            <Icon name={'chevron-right' as FaName} size="sm" color={colors.textMuted} />
          </Pressable>
        </View>

        <Pressable style={[styles.signOut, { backgroundColor: colors.surface }]} onPress={() => setLogoutOpen(true)}>
          <Icon name="sign-out-alt" size="md" color={colors.danger} />
          <Text style={{ color: colors.danger, fontWeight: '800', fontSize: 15 }}>{t('profile.logout')}</Text>
        </Pressable>
      </View>

      <ConfirmDialog visible={logoutOpen} title={t('profile.logoutTitle')} message={t('profile.logoutBody')} confirmLabel={t('profile.logout')} cancelLabel={t('profile.cancel')} destructive busy={loggingOut}
        onCancel={() => { if (!loggingOut) setLogoutOpen(false); }}
        onConfirm={() => void confirmLogout()} />
      <ConfirmDialog visible={offlineOpen} title={t('home.goOfflineTitle')} message={t('home.goOfflineBody')} confirmLabel={t('home.goOfflineConfirm')} cancelLabel={t('home.stayOnline')}
        onCancel={() => { setOfflineOpen(false); setPendingMode(null); }}
        onConfirm={() => { setOfflineOpen(false); setMode(pendingMode || 'offline'); setPendingMode(null); }} />
      <ConfirmDialog visible={breakOpen} title={t('availability.onBreakTitle')} message={t('availability.onBreakBody')} confirmLabel={t('availability.break')} cancelLabel={t('profile.cancel')}
        onCancel={() => { setBreakOpen(false); setPendingMode(null); }}
        onConfirm={() => { setBreakOpen(false); setMode(pendingMode || 'break'); setPendingMode(null); }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  hero: { marginTop: 14, gap: 16 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  heroInfo: { flex: 1 },
  ring: { padding: 3, borderRadius: 44, borderWidth: 2, borderColor: GOLD },
  camera: { position: 'absolute', right: -2, bottom: -2, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: GOLD },
  name: { color: '#FFFFFF', fontSize: 21, fontWeight: '800' },
  email: { color: '#EFE3C2', fontSize: 13, marginTop: 2 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.16)' },
  chipSolid: { backgroundColor: GOLD },
  chipText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  progress: { padding: 14, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.10)' },
  progressTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 10 },
  progressText: { flex: 1, color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  editBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: GOLD },
  editText: { color: EMERALD, fontSize: 12, fontWeight: '800' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.18)' },
  fill: { height: 8, borderRadius: 4, backgroundColor: GOLD },
  body: { padding: 16, gap: 12 },
  card: { padding: 16, borderRadius: 20, elevation: 3 },
  segment: { flexDirection: 'row', padding: 4, borderRadius: 16 },
  option: { flex: 1, alignItems: 'center', paddingVertical: 11, borderRadius: 13 },
  optionOn: { backgroundColor: EMERALD },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 4, rowGap: 16 },
  tile: { width: '25%', alignItems: 'center', gap: 6 },
  circle: { width: 52, height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: EMERALD },
  tileText: { fontSize: 11, fontWeight: '700', textAlign: 'center', paddingHorizontal: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  detail: { marginTop: 12, paddingTop: 12, borderTopWidth: 1 },
  small: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  call: { alignItems: 'center', paddingVertical: 16, borderRadius: 16, backgroundColor: EMERALD },
  callText: { color: GOLD, fontWeight: '800', fontSize: 15 },
  heading: { marginTop: 10, marginLeft: 6, fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  list: { paddingHorizontal: 14, borderRadius: 20, elevation: 2 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  itemText: { flex: 1, fontSize: 14, fontWeight: '700' },
  line: { borderTopWidth: 1 },
  box: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  boxDark: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: EMERALD },
  details: { marginBottom: 14, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 14 },
  pair: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 8 },
  pairValue: { flex: 1, textAlign: 'right', fontSize: 13, fontWeight: '700' },
  lang: { flexDirection: 'row', padding: 3, borderRadius: 12 },
  langOption: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 },
  signOut: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 14, paddingVertical: 16, borderRadius: 20, elevation: 2 },
  logout: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 15, borderRadius: 16, borderWidth: 1.5, marginTop: 12 },
});