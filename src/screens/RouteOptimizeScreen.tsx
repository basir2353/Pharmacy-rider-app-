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

import { Card, PrimaryButton } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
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
      const stopCount = payload.route.marketplacePlan?.stops.length || payload.route.stops.length;
      setMonitoring(stopCount > 0);
      setMonitorNote(
        reason === 'deviation'
          ? `Route recalculated after deviation · ${payload.route.distanceKm.toFixed(1)} km · ~${Math.round(payload.route.durationSec / 60)} min (not traffic-aware)`
          : stopCount
            ? 'Monitoring GPS for meaningful route deviation…'
            : 'No active stops — monitoring stopped.',
      );
      if (!stopCount) {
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
      if (routeRef.current) void refresh('resume');
      return () => {
        focusedRef.current = false;
        setMonitoring(false);
      };
    }, [refresh]),
  );

  const openNavigation = (app: 'maps' | 'waze', point: { lat: number; lng: number; address?: string }) => {
    const open = app === 'maps' ? openGoogleMapsNavigation : openWazeNavigation;
    void open(point).catch(() => setError('Could not open navigation. Check your map app and try again.'));
  };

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
      if (!current || !(current.marketplacePlan?.stops.length || current.stops.length)) {
        setMonitoring(false);
        return;
      }

      const plannedStops = current.marketplacePlan?.stops;
      const geometry = plannedStops?.length ? null : current.geometry?.coordinates ?? null;
      const stopPath: LatLng[] = (plannedStops?.length ? plannedStops : current.stops).map((s) => ({ lat: s.lat, lng: s.lng }));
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

  return (
    <ScrollView
      contentContainerStyle={[styles.screen, { paddingTop: insets.top + 12, backgroundColor: colors.background }]}
      refreshControl={<RefreshControl refreshing={busy} onRefresh={() => void refresh('manual')} />}
    >
      <Text style={[typography.title, { color: colors.text }]}>Smart route</Text>
      <Text style={[styles.sub, { color: colors.textMuted }]}>
        Review suggested pickup and delivery stops. Marketplace estimates use straight-line distance. Other routes
        may use the configured routing provider. GPS monitoring pauses when the trip ends.
      </Text>

      <PrimaryButton
        label={busy ? 'Optimizing…' : 'Optimize active deliveries'}
        disabled={busy}
        onPress={() => void refresh('manual')}
      />

      {error ? <Text style={{ color: colors.danger, marginTop: 10 }}>{error}</Text> : null}
      {busy && !route ? <ActivityIndicator style={{ marginTop: 16 }} color={colors.primary} /> : null}

      <Card style={[styles.card, { marginTop: 12 }]}>
        <Text style={{ color: colors.text, fontWeight: '800' }}>
          Auto-recalc: {monitoring ? 'ON' : 'OFF'}
        </Text>
        <Text style={{ color: colors.textMuted, marginTop: 4 }}>
          GPS: {gpsStatus.status}
          {gpsStatus.latitude != null
            ? ` · ${gpsStatus.latitude.toFixed(5)}, ${gpsStatus.longitude?.toFixed(5)}`
            : ''}
        </Text>
        {monitorNote ? (
          <Text style={{ color: colors.text, marginTop: 8 }}>{monitorNote}</Text>
        ) : null}
        {monitoring ? (
          <PrimaryButton
            label="Stop monitoring"
            disabled={busy}
            onPress={() => {
              setMonitoring(false);
              setMonitorNote('Monitoring stopped.');
            }}
          />
        ) : null}
      </Card>

      {route ? (
        <Card style={styles.card}>
          {route.marketplacePlan?.unavailableReason ? (
            <Text style={{ color: colors.danger }}>{route.marketplacePlan.unavailableReason}</Text>
          ) : null}
          {route.marketplacePlan?.stops.length ? (
            <>
              <Text style={{ color: colors.text, fontWeight: '800' }}>
                Pharmacy pickups and deliveries
              </Text>
              <Text style={{ color: colors.textMuted, marginTop: 4 }}>
                {route.marketplacePlan.distanceKm.toFixed(1)} km · ~{Math.round(route.marketplacePlan.durationSec / 60)} min
                {' '}· straight-line estimates, no live traffic
              </Text>
              {route.marketplacePlan.stops.map((stop) => (
                <View key={stop.id} style={[styles.stop, { borderColor: colors.border }]}>
                  <Text style={{ color: colors.text, fontWeight: '800' }}>
                    {stop.sequence}. {stop.kind === 'pickup' ? 'Pharmacy pickup' : 'Customer delivery'}
                    {stop.sequence === 1 ? ' · Next stop' : ''}
                  </Text>
                  <Text style={{ color: colors.textMuted }}>{stop.label}</Text>
                  <Text style={{ color: colors.textSecondary }}>
                    {stop.legKm.toFixed(1)} km from previous stop · ~{Math.round(stop.legSeconds / 60)} min
                  </Text>
                  <View style={styles.row}>
                    {stop.orderNumbers.map((number) => (
                      <Pressable key={number} onPress={() => navigation.navigate('OrderDetail', { number })}>
                        <Text style={{ color: colors.primary, fontWeight: '700' }}>{number}</Text>
                      </Pressable>
                    ))}
                    <Pressable accessibilityRole="button" onPress={() => openNavigation('maps', { lat: stop.lat, lng: stop.lng, address: stop.label })}>
                      <Text style={{ color: colors.primary, fontWeight: '700' }}>Maps</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" onPress={() => openNavigation('waze', { lat: stop.lat, lng: stop.lng, address: stop.label })}>
                      <Text style={{ color: colors.primary, fontWeight: '700' }}>Waze</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </>
          ) : (
          <>
          <Text style={{ color: colors.text, fontWeight: '800' }}>
            {route.distanceKm.toFixed(1)} km · ~{Math.round(route.durationSec / 60)} min
          </Text>
          <Text style={{ color: colors.textMuted, marginTop: 4 }}>
            Provider: {route.provider}
            {route.trafficAware ? ' · traffic-aware' : ' · no live traffic'}
          </Text>
          {route.warning ? (
            <Text style={{ color: colors.danger, marginTop: 8 }}>{route.warning}</Text>
          ) : null}

          {route.stops.map((stop) => (
            <View key={stop.orderNumber} style={[styles.stop, { borderColor: colors.border }]}>
              <Text style={{ color: colors.text, fontWeight: '800' }}>
                {stop.sequence}. {stop.orderNumber}
              </Text>
              <Text style={{ color: colors.textMuted }}>{stop.addressLine || 'Delivery stop'}</Text>
              <View style={styles.row}>
                <Pressable onPress={() => navigation.navigate('OrderDetail', { number: stop.orderNumber })}>
                  <Text style={{ color: colors.primary, fontWeight: '700' }}>Open order</Text>
                </Pressable>
                <Pressable
                  onPress={() =>
                    openGoogleMapsNavigation({
                      lat: stop.lat,
                      lng: stop.lng,
                      address: stop.orderNumber,
                    })
                  }
                >
                  <Text style={{ color: colors.primary, fontWeight: '700' }}>Maps</Text>
                </Pressable>
                <Pressable
                  onPress={() =>
                    openWazeNavigation({
                      lat: stop.lat,
                      lng: stop.lng,
                    })
                  }
                >
                  <Text style={{ color: colors.primary, fontWeight: '700' }}>Waze</Text>
                </Pressable>
              </View>
            </View>
          ))}
          </>
          )}
        </Card>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { padding: spacing.lg, paddingBottom: 40, gap: 10 },
  sub: { lineHeight: 20, marginBottom: 8 },
  card: { marginTop: 12, borderRadius: 18, padding: spacing.lg },
  stop: { borderTopWidth: 1, marginTop: 12, paddingTop: 12, gap: 4 },
  row: { flexDirection: 'row', gap: 16, marginTop: 8 },
});
