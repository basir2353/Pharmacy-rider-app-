import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { PrimaryButton } from '../components/ui';
import { useI18n } from '../context/I18nContext';
import { useTheme } from '../context/ThemeContext';
import { Icon, type FaName } from '../components/Icon';
import { EMERALD, GOLD, PageHeader } from '../components/premium';
import { loadRiderOrders } from '../lib/api';
import {
  getGpsSnapshot,
  pingRiderGpsNow,
  subscribeGps,
  type GpsSnapshot,
} from '../lib/riderGps';
import { isInProgress, statusBadge } from '../lib/orderStatus';
import type { RiderOrder } from '../types';
import type { AppColors } from '../theme';
import { spacing, typography } from '../theme';
import { leafletGooglePakistanTilesJs, PAKISTAN_MAP_CENTER } from '../lib/pakistanMaps';
import type { AppStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<AppStackParamList, 'Map'>;

function mapHtml(lat: number, lng: number, label: string, bg: string) {
  return `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<style>html,body,#map{margin:0;height:100%;background:${bg}} .pin{background:#0F8A6A;color:#fff;border-radius:12px;padding:4px 8px;font:12px sans-serif}</style>
</head><body><div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
const map = L.map('map').setView([${lat}, ${lng}], 14);
${leafletGooglePakistanTilesJs()}
L.marker([${lat}, ${lng}]).addTo(map).bindPopup(${JSON.stringify(label)});
</script></body></html>`;
}

export function MapScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [order, setOrder] = useState<RiderOrder | null>(null);
  const [gps, setGps] = useState<GpsSnapshot>(getGpsSnapshot());
  const [error, setError] = useState('');

  useEffect(() => subscribeGps(setGps), []);

  const refresh = useCallback(async () => {
    setError('');
    try {
      const rows = await loadRiderOrders();
      const active =
        rows.find((row) => row.status === 'out_for_delivery') ||
        rows.find(isInProgress) ||
        rows[0] ||
        null;
      setOrder(active);
      await pingRiderGpsNow(false);
      const snap = getGpsSnapshot();
      if (snap.status === 'permission_denied') setError(t('map.enableLocation'));
      else if (snap.status === 'gps_disabled') setError(t('gps.disabled'));
      else if (snap.status === 'network_error') setError(t('gps.network'));
      else if (!active) setError(t('map.noActive'));
      else setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const coords =
    gps.latitude != null && gps.longitude != null
      ? { latitude: gps.latitude, longitude: gps.longitude }
      : { ...PAKISTAN_MAP_CENTER };

  const badge = order ? statusBadge(order.status, colors, t) : null;
  const steps = [
    t('map.stepAssigned'),
    t('map.stepPicked'),
    t('map.stepOnWay'),
    t('map.stepDelivered'),
  ];

  const activeIndex = ['placed', 'preparing', 'out_for_delivery', 'delivered'].indexOf(order?.status ?? '');
  const icons = ['clipboard-check', 'box', 'motorcycle', 'flag-checkered'];

  return (
    <View style={styles.screen}>
      <PageHeader title={t('map.title')} onBack={() => navigation.goBack()} />
      <View style={styles.mapWrap}>
        <WebView
          originWhitelist={['*']}
          source={{ html: mapHtml(coords.latitude, coords.longitude, order?.number || t('map.you'), colors.primarySoft) }}
          style={{ flex: 1 }}
        />
        <Pressable style={styles.locate} onPress={() => void refresh()}>
          <Icon name={'crosshairs' as FaName} size="lg" color={GOLD} />
        </Pressable>
        {error ? <Text style={styles.alert}>{error}</Text> : null}
      </View>

      <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.handle} />
        <View style={styles.titleRow}>
          <Text style={styles.onWay}>
            {order ? (order.status === 'out_for_delivery' ? t('map.onWay') : badge?.label) : t('map.noActive')}
          </Text>
          {badge ? <Text style={[styles.pill, { color: badge.color, backgroundColor: badge.background }]}>{badge.label}</Text> : null}
        </View>
        <Text style={styles.address}>
          {order ? order.addressLine || order.storeAddress || t('order.address') : t('map.noActiveHint')}
        </Text>
        <View style={styles.stepper}>
          {steps.map((label, i) => (
            <View key={label} style={styles.step}>
              <View style={[styles.circle, i <= activeIndex && styles.circleOn]}>
                <Icon name={icons[i] as FaName} size="md" color={i <= activeIndex ? GOLD : colors.textMuted} />
              </View>
              <Text style={[styles.stepLabel, i <= activeIndex && { color: colors.text }]}>{label}</Text>
            </View>
          ))}
        </View>
        {order ? (
          <Pressable style={styles.cta} onPress={() => navigation.navigate('LiveTracking', { number: order.number })}>
            <Text style={styles.ctaText}>{t('map.openTracking')}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function createStyles(colors: AppColors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    mapWrap: { flex: 1, marginTop: -18, zIndex: -1 },
    locate: { position: 'absolute', right: 16, bottom: 36, width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: EMERALD, elevation: 6 },
    alert: { position: 'absolute', top: 30, left: 16, right: 16, padding: 12, borderRadius: 14, overflow: 'hidden', textAlign: 'center', fontWeight: '700', color: colors.text, backgroundColor: colors.warningSoft },
    sheet: { marginTop: -24, paddingHorizontal: 20, paddingTop: 10, borderTopLeftRadius: 30, borderTopRightRadius: 30, backgroundColor: colors.surface, elevation: 16 },
    handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, marginBottom: 14, backgroundColor: colors.border },
    titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    onWay: { flex: 1, fontSize: 18, fontWeight: '800', color: colors.text },
    pill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 20, overflow: 'hidden', fontSize: 11, fontWeight: '800' },
    address: { marginTop: 6, color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
    stepper: { flexDirection: 'row', marginVertical: 18 },
    step: { flex: 1, alignItems: 'center', gap: 6 },
    circle: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
    circleOn: { backgroundColor: EMERALD },
    stepLabel: { fontSize: 10, fontWeight: '700', textAlign: 'center', color: colors.textMuted },
    cta: { alignItems: 'center', paddingVertical: 16, borderRadius: 18, backgroundColor: GOLD },
    ctaText: { color: EMERALD, fontSize: 15, fontWeight: '800' },
  });
}