import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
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

import { PrimaryButton } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { Icon, type FaName } from '../components/Icon';
import { EMERALD, FadeIn, GOLD, PageHeader } from '../components/premium';
import { optimizeRiderRoute } from '../lib/api';
import { getGpsSnapshot, subscribeGps, type GpsSnapshot } from '../lib/riderGps';
import { openGoogleMapsNavigation, openWazeNavigation } from '../lib/navigationLinks';
import {
  evaluateRouteDeviation,
  type LatLng,
} from '../lib/routeDeviation';
import type { AppStackParamList } from '../navigation/types';
import { spacing, typography } from '../theme';

type RoutePayload = Awaited<ReturnType<typeof optimizeRiderRoute>>['route'];

export function RouteOptimizeScreen() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [route, setRoute] = useState<RoutePayload | null>(null);
  const [monitorNote, setMonitorNote] = useState('');
  const [monitoring, setMonitoring] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<GpsSnapshot>(getGpsSnapshot());

  const lastRecalcAtMs = useRef(0);
  const consecutiveOffRoute = useRef(0);
  const lastSample = useRef<LatLng | null>(null);
  const recalcInFlight = useRef(false);
  const routeRef = useRef<RoutePayload | null>(null);
  const focusedRef = useRef(true);

  useEffect(() => {
    routeRef.current = route;
  }, [route]);

  const refresh = useCallback(async (reason: 'manual' | 'deviation' | 'resume' = 'manual') => {
    if (recalcInFlight.current) return;
    recalcInFlight.current = true;
    setBusy(true);
    if (reason === 'manual') setError('');
    try {
      const snap = getGpsSnapshot();
      if (snap.status === 'permission_denied' || snap.status === 'gps_disabled') {
        setMonitorNote(snap.message);
      }
      const payload = await optimizeRiderRoute({
        originLat: snap.latitude ?? undefined,
        originLng: snap.longitude ?? undefined,
      });
      setRoute(payload.route);
      routeRef.current = payload.route;
      lastRecalcAtMs.current = Date.now();
      consecutiveOffRoute.current = 0;
      if (snap.latitude != null && snap.longitude != null) {
        lastSample.current = { lat: snap.latitude, lng: snap.longitude };
      }
      setMonitoring(payload.route.stops.length > 0);
      setMonitorNote(
        reason === 'deviation'
          ? `Route recalculated after deviation · ${payload.route.distanceKm.toFixed(1)} km · ~${Math.round(payload.route.durationSec / 60)} min (not traffic-aware)`
          : payload.route.stops.length
            ? 'Monitoring GPS for meaningful route deviation…'
            : 'No active stops — monitoring stopped.',
      );
      if (!payload.route.stops.length) {
        setMonitoring(false);
      }
    } catch (err) {
      if (reason === 'manual') {
        setRoute(null);
        routeRef.current = null;
        setMonitoring(false);
      }
      setError(err instanceof Error ? err.message : 'Could not optimize route');
      setMonitorNote(
        reason === 'deviation'
          ? 'Deviation detected but recalculation failed — will retry after cooldown.'
          : '',
      );
    } finally {
      setBusy(false);
      recalcInFlight.current = false;
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      return () => {
        focusedRef.current = false;
        setMonitoring(false);
      };
    }, []),
  );

  useEffect(() => {
    const unsub = subscribeGps((snap) => {
      setGpsStatus(snap);
      if (!focusedRef.current || !monitoring) return;

      if (snap.status === 'no_active_delivery') {
        setMonitoring(false);
        setRoute(null);
        routeRef.current = null;
        setMonitorNote('Trip ended — deviation monitoring stopped.');
        return;
      }

      if (
        snap.status === 'permission_denied' ||
        snap.status === 'gps_disabled' ||
        snap.status === 'network_error' ||
        snap.status === 'error'
      ) {
        setMonitorNote(`GPS: ${snap.message}`);
        return;
      }

      if (snap.latitude == null || snap.longitude == null) return;
      const current = routeRef.current;
      if (!current?.stops?.length) {
        setMonitoring(false);
        return;
      }

      const geometry = current.geometry?.coordinates ?? null;
      const stopPath: LatLng[] = current.stops.map((s) => ({ lat: s.lat, lng: s.lng }));
      const decision = evaluateRouteDeviation({
        lat: snap.latitude,
        lng: snap.longitude,
        geometry,
        stopPath,
        lastRecalcAtMs: lastRecalcAtMs.current,
        consecutiveOffRoute: consecutiveOffRoute.current,
        lastSample: lastSample.current,
      });
      lastSample.current = { lat: snap.latitude, lng: snap.longitude };
      consecutiveOffRoute.current = decision.consecutiveOffRoute;

      if (decision.reason === 'ignored_jitter') return;

      if (decision.shouldRecalculate) {
        setMonitorNote(
          `Off route by ~${decision.distanceM} m — recalculating (not traffic-aware)…`,
        );
        void refresh('deviation');
        return;
      }

      if (decision.offRoute) {
        setMonitorNote(
          `Off route by ~${decision.distanceM} m (${decision.consecutiveOffRoute}/3 samples) — waiting to confirm…`,
        );
      } else if (decision.distanceM != null) {
        setMonitorNote(`On route · ~${decision.distanceM} m from path · monitoring…`);
      }
    });
    return unsub;
  }, [monitoring, refresh]);

  const stops = route?.stops ?? [];
  const card = [styles.card, { backgroundColor: colors.surface }];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={busy} onRefresh={() => void refresh('manual')} />}
    >
      <PageHeader title="Smart route" onBack={() => navigation.goBack()}>
        <View style={styles.stats}>
          {([['Distance', route ? route.distanceKm.toFixed(1) + ' km' : '--'], ['Time', route ? Math.round(route.durationSec / 60) + ' min' : '--'], ['Stops', String(stops.length)]] as const).map(([k, v]) => (
            <View key={k} style={styles.stat}>
              <Text style={styles.statValue}>{v}</Text>
              <Text style={styles.statLabel}>{k}</Text>
            </View>
          ))}
        </View>
      </PageHeader>

      <View style={styles.body}>
        <Pressable disabled={busy} onPress={() => void refresh('manual')} style={[styles.cta, { opacity: busy ? 0.6 : 1 }]}>
          {busy ? <ActivityIndicator color={EMERALD} /> : <Icon name={'route' as FaName} size="md" color={EMERALD} />}
          <Text style={styles.ctaText}>{busy ? 'Optimizing...' : 'Optimize active deliveries'}</Text>
        </Pressable>
        {error ? <Text style={{ color: colors.danger, fontWeight: '700' }}>{error}</Text> : null}

        <View style={card}>
          <View style={styles.row}>
            <View style={[styles.dot, { backgroundColor: monitoring ? colors.online : colors.textMuted }]} />
            <Text style={{ flex: 1, color: colors.text, fontWeight: '800' }}>Auto-recalculate {monitoring ? 'ON' : 'OFF'}</Text>
            {monitoring ? (
              <Pressable onPress={() => { setMonitoring(false); setMonitorNote('Monitoring stopped.'); }}>
                <Text style={{ color: colors.danger, fontWeight: '800' }}>Stop</Text>
              </Pressable>
            ) : null}
          </View>
          <Text style={[styles.muted, { color: colors.textMuted }]}>GPS: {gpsStatus.status.replace(/_/g, ' ')}</Text>
          {monitorNote ? <Text style={[styles.muted, { color: colors.textSecondary }]}>{monitorNote}</Text> : null}
          {route?.warning ? <Text style={[styles.muted, { color: colors.danger }]}>{route.warning}</Text> : null}
        </View>

        {stops.length === 0 ? (
          <View style={styles.empty}>
            <View style={[styles.emptyIcon, { backgroundColor: colors.primarySoft }]}>
              <Icon name={'route' as FaName} size="hero" color={colors.primary} />
            </View>
            <Text style={{ color: colors.textSecondary, textAlign: 'center' }}>Tap optimize to plan your stops. Live traffic is not included.</Text>
          </View>
        ) : (
          stops.map((stop, i) => (
            <FadeIn key={stop.orderNumber} index={i}>
              <View style={styles.timelineRow}>
                <View style={styles.rail}>
                  <View style={[styles.number, i === 0 && { backgroundColor: GOLD }]}>
                    <Text style={[styles.numberText, i === 0 && { color: EMERALD }]}>{stop.sequence}</Text>
                  </View>
                  {i < stops.length - 1 ? <View style={styles.line} /> : null}
                </View>
                <View style={[...card, { flex: 1 }, i === 0 && styles.next]}>
                  {i === 0 ? <Text style={styles.nextText}>NEXT STOP</Text> : null}
                  <Text style={{ color: colors.text, fontWeight: '800' }}>{stop.orderNumber}</Text>
                  <Text style={[styles.muted, { color: colors.textSecondary }]}>{stop.addressLine || 'Delivery stop'}</Text>
                  <View style={styles.buttons}>
                    <Pressable style={styles.button} onPress={() => navigation.navigate('OrderDetail', { number: stop.orderNumber })}>
                      <Text style={styles.buttonText}>Order</Text>
                    </Pressable>
                    <Pressable style={styles.button} onPress={() => openGoogleMapsNavigation({ lat: stop.lat, lng: stop.lng, address: stop.orderNumber })}>
                      <Text style={styles.buttonText}>Maps</Text>
                    </Pressable>
                    <Pressable style={styles.button} onPress={() => openWazeNavigation({ lat: stop.lat, lng: stop.lng })}>
                      <Text style={styles.buttonText}>Waze</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            </FadeIn>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: 8, marginTop: 18 },
  stat: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.1)' },
  statValue: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  statLabel: { color: GOLD, fontSize: 11, fontWeight: '700', marginTop: 2 },
  body: { padding: 16, gap: 12 },
  cta: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10, paddingVertical: 16, borderRadius: 18, backgroundColor: GOLD },
  ctaText: { color: EMERALD, fontWeight: '800', fontSize: 15 },
  card: { padding: 14, borderRadius: 20, elevation: 3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  muted: { fontSize: 12, marginTop: 5, lineHeight: 17 },
  empty: { alignItems: 'center', gap: 14, paddingHorizontal: 30, marginTop: 30 },
  emptyIcon: { width: 110, height: 110, borderRadius: 55, alignItems: 'center', justifyContent: 'center' },
  timelineRow: { flexDirection: 'row', gap: 10 },
  rail: { alignItems: 'center', width: 34 },
  number: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: EMERALD },
  numberText: { color: GOLD, fontWeight: '800' },
  line: { flex: 1, width: 2, backgroundColor: GOLD, marginVertical: 4 },
  next: { borderWidth: 2, borderColor: GOLD },
  nextText: { color: GOLD, fontSize: 10, fontWeight: '800', letterSpacing: 1.5, marginBottom: 4 },
  buttons: { flexDirection: 'row', gap: 8, marginTop: 12 },
  button: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 12, backgroundColor: EMERALD },
  buttonText: { color: GOLD, fontWeight: '800', fontSize: 12 },
});