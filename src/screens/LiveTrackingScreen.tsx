import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { useI18n } from '../context/I18nContext';
import { useTheme } from '../context/ThemeContext';
import { loadRiderOrder, optimizeRiderRoute } from '../lib/api';
import {
  getGpsSnapshot,
  pingRiderGpsNow,
  subscribeGps,
  type GpsSnapshot,
} from '../lib/riderGps';
import { leafletGooglePakistanTilesJs, PAKISTAN_MAP_CENTER } from '../lib/pakistanMaps';
import { statusBadge } from '../lib/orderStatus';
import type { RiderOrder } from '../types';
import type { AppColors } from '../theme';
import { spacing, typography } from '../theme';
import type { AppStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<AppStackParamList, 'LiveTracking'>;

type RouteStop = {
  sequence: number;
  orderNumber: string;
  addressLine: string;
  lat: number;
  lng: number;
  status: string;
};

type RouteInfo = {
  provider: string;
  trafficAware: boolean;
  distanceKm: number;
  durationSec: number;
  geometry: { type: string; coordinates: Array<[number, number]> } | null;
  warning?: string;
  stops: RouteStop[];
};

const STALE_GPS_MS = 3 * 60 * 1000;

function buildMapHtml(input: {
  riderLat: number | null;
  riderLng: number | null;
  storeLat: number | null;
  storeLng: number | null;
  destLat: number | null;
  destLng: number | null;
  stops: RouteStop[];
  polyline: Array<[number, number]> | null;
  label: string;
  note: string;
  hasLiveGps: boolean;
}) {
  const hasRider = input.riderLat != null && input.riderLng != null && input.hasLiveGps;
  const hasStore = input.storeLat != null && input.storeLng != null;
  const hasDest = input.destLat != null && input.destLng != null;
  const centerLat = hasRider
    ? (input.riderLat as number)
    : hasDest
      ? (input.destLat as number)
      : hasStore
        ? (input.storeLat as number)
        : PAKISTAN_MAP_CENTER.latitude;
  const centerLng = hasRider
    ? (input.riderLng as number)
    : hasDest
      ? (input.destLng as number)
      : hasStore
        ? (input.storeLng as number)
        : PAKISTAN_MAP_CENTER.longitude;

  const stopMarkers = input.stops
    .map(
      (s) =>
        `L.marker([${s.lat},${s.lng}]).addTo(map).bindPopup(${JSON.stringify(
          `#${s.sequence} ${s.orderNumber}`,
        )}); bounds.push([${s.lat},${s.lng}]);`,
    )
    .join('\n');

  const polyJs =
    input.polyline && input.polyline.length > 1
      ? `const poly=${JSON.stringify(
          input.polyline.map(([lng, lat]) => [lat, lng]),
        )};
  L.polyline(poly,{color:'#0F8A6A',weight:4,opacity:0.85}).addTo(map);
  poly.forEach(function(p){ bounds.push(p); });`
      : '';

  return `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<style>
html,body,#map{margin:0;height:100%;}
.note{position:absolute;left:10px;right:10px;bottom:12px;z-index:500;background:rgba(15,30,28,.88);color:#fff;padding:10px 12px;border-radius:12px;font:600 12px/1.35 sans-serif}
</style>
</head><body><div id="map"></div>
<div id="destNote" class="note" style="display:none"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
(function(){
  const note=${JSON.stringify(input.note || '')};
  const noteEl=document.getElementById('destNote');
  if (note && noteEl) { noteEl.style.display='block'; noteEl.textContent=note; }
  const map=L.map('map').setView([${centerLat},${centerLng}],${hasRider || hasStore || hasDest ? 14 : 11});
  ${leafletGooglePakistanTilesJs()}
  const bounds=[];
  ${
    hasStore
      ? `const store=[${input.storeLat},${input.storeLng}];
  L.marker(store,{title:'Pharmacy'}).addTo(map).bindPopup('Pharmacy pickup');
  bounds.push(store);`
      : ''
  }
  ${
    hasDest && input.stops.length === 0
      ? `const dest=[${input.destLat},${input.destLng}];
  L.marker(dest).addTo(map).bindPopup('Customer delivery');
  bounds.push(dest);`
      : ''
  }
  ${stopMarkers}
  ${polyJs}
  ${
    hasRider
      ? `const rider=[${input.riderLat},${input.riderLng}];
  L.circleMarker(rider,{radius:10,color:'#0F8A6A',fillColor:'#17A589',fillOpacity:1}).addTo(map)
    .bindPopup(${JSON.stringify(input.label)});
  bounds.push(rider);`
      : ''
  }
  if (bounds.length > 1) map.fitBounds(L.latLngBounds(bounds).pad(0.25));
  else if (bounds.length === 1) map.setView(bounds[0], 15);
})();
</script></body></html>`;
}

function formatEta(sec: number | null) {
  if (sec == null || !Number.isFinite(sec) || sec <= 0) return null;
  const mins = Math.max(1, Math.round(sec / 60));
  if (mins < 60) return `~${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `~${h}h ${m}m` : `~${h}h`;
}

export function LiveTrackingScreen({ route, navigation }: Props) {
  const { number } = route.params;
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [order, setOrder] = useState<RiderOrder | null>(null);
  const [gps, setGps] = useState<GpsSnapshot>(getGpsSnapshot());
  const [error, setError] = useState('');
  const [routeInfo, setRouteInfo] = useState<RouteInfo | null>(null);
  const [routeError, setRouteError] = useState('');

  useEffect(() => subscribeGps(setGps), []);

  const refresh = useCallback(async () => {
    try {
      const detail = await loadRiderOrder(number);
      setOrder(detail);
      await pingRiderGpsNow(false);
      const snap = getGpsSnapshot();
      if (snap.status === 'permission_denied') {
        setError(t('map.enableLocation'));
      } else if (snap.status === 'gps_disabled') {
        setError(t('gps.disabled'));
      } else if (snap.status === 'network_error') {
        setError(t('gps.network'));
      } else if (snap.status === 'no_active_delivery') {
        setError(t('map.noActive'));
      } else {
        setError(snap.status === 'error' ? snap.message : '');
      }

      try {
        const originLat = snap.latitude ?? undefined;
        const originLng = snap.longitude ?? undefined;
        const optimized = await optimizeRiderRoute({
          orderNumbers: [number],
          originLat,
          originLng,
        });
        setRouteInfo(optimized.route);
        setRouteError(optimized.route.warning || '');
      } catch (routeErr) {
        setRouteInfo(null);
        setRouteError(
          routeErr instanceof Error
            ? routeErr.message
            : 'Route unavailable — showing map pins only',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    }
  }, [number, t]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      const id = setInterval(() => void refresh(), 20000);
      return () => clearInterval(id);
    }, [refresh]),
  );

  const gpsAgeMs =
    gps.lastSentAt != null ? Date.now() - new Date(gps.lastSentAt).getTime() : null;
  const gpsStale = gpsAgeMs != null && gpsAgeMs > STALE_GPS_MS;
  const hasLiveGps =
    gps.latitude != null &&
    gps.longitude != null &&
    (gps.status === 'active' || gps.status === 'network_error') &&
    !gpsStale;

  const storeLat =
    typeof order?.storeLatitude === 'number' && Number.isFinite(order.storeLatitude)
      ? order.storeLatitude
      : null;
  const storeLng =
    typeof order?.storeLongitude === 'number' && Number.isFinite(order.storeLongitude)
      ? order.storeLongitude
      : null;
  const destLat =
    typeof order?.deliveryLatitude === 'number' && Number.isFinite(order.deliveryLatitude)
      ? order.deliveryLatitude
      : routeInfo?.stops.find((s) => s.orderNumber === number)?.lat ?? null;
  const destLng =
    typeof order?.deliveryLongitude === 'number' && Number.isFinite(order.deliveryLongitude)
      ? order.deliveryLongitude
      : routeInfo?.stops.find((s) => s.orderNumber === number)?.lng ?? null;

  const polyline =
    routeInfo?.geometry?.coordinates && routeInfo.geometry.coordinates.length > 1
      ? routeInfo.geometry.coordinates
      : null;

  const mapNoteParts = [
    order?.addressLine ? `Deliver to: ${order.addressLine}` : null,
    hasLiveGps ? null : gpsStale ? 'GPS stale — waiting for a fresh fix' : 'Waiting for live GPS',
    destLat == null ? 'Destination GPS unavailable (not invented)' : null,
    routeInfo
      ? `${routeInfo.provider}${routeInfo.trafficAware ? '' : ' · not traffic-aware'}`
      : routeError || null,
  ].filter(Boolean);

  const mapHtml = buildMapHtml({
    riderLat: hasLiveGps ? gps.latitude : null,
    riderLng: hasLiveGps ? gps.longitude : null,
    storeLat,
    storeLng,
    destLat,
    destLng,
    stops: routeInfo?.stops || [],
    polyline,
    label: number,
    note: mapNoteParts.join(' · '),
    hasLiveGps,
  });

  const badge = order ? statusBadge(order.status, colors, t) : null;
  const activeIndex =
    order?.status === 'placed'
      ? 0
      : order?.status === 'preparing'
        ? 1
        : order?.status === 'out_for_delivery'
          ? 2
          : order?.status === 'delivered'
            ? 3
            : 0;

  const steps = [
    t('map.stepAssigned'),
    t('map.stepPicked'),
    t('map.stepOnWay'),
    t('map.stepDelivered'),
  ];

  const etaLabel = formatEta(routeInfo?.durationSec ?? null);
  const progressLabel =
    routeInfo && routeInfo.stops.length
      ? `Stop ${
          Math.max(
            1,
            routeInfo.stops.findIndex((s) => s.orderNumber === number) + 1,
          )
        } of ${routeInfo.stops.length}`
      : null;

  const gpsLabel = hasLiveGps
    ? `Live GPS · ${gps.latitude?.toFixed(5)}, ${gps.longitude?.toFixed(5)}${
        gps.lastSentAt ? ` · sent ${new Date(gps.lastSentAt).toLocaleTimeString()}` : ''
      }`
    : gpsStale
      ? `Stale GPS · last ${gps.lastSentAt ? new Date(gps.lastSentAt).toLocaleTimeString() : 'unknown'}`
      : gps.status === 'permission_denied'
        ? t('map.enableLocation')
        : gps.status === 'gps_disabled'
          ? t('gps.disabled')
          : gps.status === 'no_active_delivery'
            ? t('map.noActive')
            : error || gps.message || t('tracking.waitingGps');

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => navigation.goBack()} style={styles.back}>
          <Text style={[styles.backText, { color: colors.text }]}>←</Text>
        </Pressable>
        <Text style={styles.title}>{t('tracking.title')}</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.mapWrap}>
        <WebView
          key={`rider-map-${hasLiveGps}-${gps.latitude}-${gps.longitude}-${destLat}-${destLng}-${polyline?.length || 0}`}
          originWhitelist={['*']}
          source={{ html: mapHtml }}
          style={{ flex: 1 }}
        />
        <View style={styles.card}>
          <View style={styles.cardRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.onWay}>
                {order?.status === 'out_for_delivery'
                  ? t('map.onWay')
                  : badge?.label || t('tracking.title')}
              </Text>
              <Text style={styles.eta}>{order?.addressLine || t('tracking.destination')}</Text>
              {progressLabel || etaLabel ? (
                <Text style={styles.gpsMeta}>
                  {[progressLabel, etaLabel ? `ETA ${etaLabel}` : null, routeInfo ? `${routeInfo.distanceKm.toFixed(1)} km` : null]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              ) : null}
              <Text style={styles.gpsMeta}>{gpsLabel}</Text>
              {destLat == null || destLng == null ? (
                <Text style={styles.gpsMeta}>
                  Customer pin unavailable until delivery GPS exists on the order.
                </Text>
              ) : null}
              {storeLat == null || storeLng == null ? (
                <Text style={styles.gpsMeta}>
                  Pharmacy map pin unavailable until Backend includes store coordinates.
                </Text>
              ) : null}
              {routeError && !routeInfo ? <Text style={styles.gpsMeta}>{routeError}</Text> : null}
              {routeInfo && !routeInfo.trafficAware ? (
                <Text style={styles.gpsMeta}>
                  ETA from {routeInfo.provider} geometry / urban heuristic — not live traffic.
                </Text>
              ) : null}
            </View>
            {badge ? (
              <View style={[styles.pill, { backgroundColor: badge.background }]}>
                <Text style={{ color: badge.color, fontWeight: '800', fontSize: 11 }}>
                  {t('tracking.inProgress')}
                </Text>
              </View>
            ) : null}
          </View>
          {routeInfo?.stops?.length ? (
            <View style={styles.stopList}>
              {routeInfo.stops.map((s) => (
                <Text
                  key={s.orderNumber}
                  style={[
                    styles.stopRow,
                    s.orderNumber === number ? styles.stopRowOn : null,
                  ]}
                >
                  {s.sequence}. {s.orderNumber}
                  {s.orderNumber === number ? ' · current' : ''}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      </View>

      <View style={[styles.stepper, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        {steps.map((label, index) => {
          const on = index <= activeIndex;
          return (
            <View key={label} style={styles.step}>
              <View style={[styles.dot, on && styles.dotOn]} />
              <Text style={[styles.stepLabel, on && styles.stepLabelOn]}>{label}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function createStyles(colors: AppColors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.sm,
    },
    back: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    backText: { fontSize: 18 },
    title: { ...typography.title, fontSize: 18, color: colors.text },
    mapWrap: { flex: 1, marginHorizontal: spacing.lg, borderRadius: 20, overflow: 'hidden' },
    card: {
      position: 'absolute',
      left: 12,
      right: 12,
      top: 12,
      backgroundColor: colors.surface,
      borderRadius: 16,
      padding: 12,
      maxHeight: '55%',
    },
    cardRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
    onWay: { fontWeight: '800', color: colors.text, fontSize: 15 },
    eta: { marginTop: 4, color: colors.textSecondary, lineHeight: 18 },
    gpsMeta: { marginTop: 6, color: colors.textMuted, fontSize: 11, lineHeight: 15 },
    pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
    stopList: { marginTop: 8, gap: 2 },
    stopRow: { fontSize: 11, color: colors.textMuted },
    stopRowOn: { color: colors.text, fontWeight: '700' },
    stepper: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      gap: 6,
    },
    step: { flex: 1, alignItems: 'center', gap: 6 },
    dot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.border,
    },
    dotOn: { backgroundColor: colors.primary },
    stepLabel: { fontSize: 10, color: colors.textMuted, textAlign: 'center' },
    stepLabelOn: { color: colors.text, fontWeight: '700' },
  });
}
