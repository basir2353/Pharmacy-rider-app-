import { Animated } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { Icon, type FaName } from '../components/Icon';
import { EMERALD, GOLD, PageHeader } from '../components/premium';
import {
  endRiderBreak,
  endRiderShift,
  loadRiderShiftHistory,
  loadRiderShiftStatus,
  startRiderBreak,
  startRiderShift,
} from '../lib/api';
import { spacing, typography } from '../theme';

function formatDuration(ms: number) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function ShiftScreen() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const navigation = useNavigation();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState<Awaited<ReturnType<typeof loadRiderShiftStatus>> | null>(null);
  const [history, setHistory] = useState<Awaited<ReturnType<typeof loadRiderShiftHistory>>>([]);
  const [tick, setTick] = useState(0);

  const refresh = useCallback(async () => {
    setError('');
    try {
      const [next, hist] = await Promise.all([loadRiderShiftStatus(), loadRiderShiftHistory()]);
      setStatus(next);
      setHistory(hist);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load shift status');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!status?.current || status.current.status === 'completed') return undefined;
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [status?.current?.id, status?.current?.status]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await action();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Shift action failed');
    } finally {
      setBusy(false);
    }
  };

  const current = status?.current;
  const liveWorked =
    current && current.status !== 'completed'
      ? Math.max(
          0,
          Date.now() -
            new Date(current.startedAt).getTime() -
            current.totalBreakMs -
            (current.onBreak && current.breakStartedAt
              ? Date.now() - new Date(current.breakStartedAt).getTime()
              : 0),
        )
      : current?.workedMs || 0;

  void tick;

  const onDuty = Boolean(current) && !current?.onBreak;
  const pulse = React.useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!onDuty) { pulse.setValue(1); return undefined; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1.05, duration: 900, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [onDuty, pulse]);

  const sec = Math.floor(liveWorked / 1000);
  const timer = [Math.floor(sec / 3600), Math.floor((sec % 3600) / 60), sec % 60].map((n) => String(n).padStart(2, '0')).join(':');
  const label = !current ? 'Off duty' : current.onBreak ? 'On break' : 'On shift';

  const button = (text: string, icon: string, bg: string, fg: string, action: () => Promise<unknown>) => (
    <Pressable key={text} disabled={busy} onPress={() => void run(action)} style={[styles.button, { backgroundColor: bg, opacity: busy ? 0.6 : 1 }]}>
      <Icon name={icon as FaName} size="md" color={fg} />
      <Text style={{ color: fg, fontWeight: '800', fontSize: 15 }}>{text}</Text>
    </Pressable>
  );
  const card = [styles.card, { backgroundColor: colors.surface }];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} />}
    >
      <PageHeader title="Duty shift" onBack={() => navigation.goBack()}>
        <Animated.View style={[styles.dial, { borderColor: current?.onBreak ? colors.warning : GOLD, transform: [{ scale: pulse }] }]}>
          <Text style={styles.dialLabel}>{label.toUpperCase()}</Text>
          <Text style={styles.timer}>{timer}</Text>
          <Text style={styles.dialHint}>worked today</Text>
        </Animated.View>
      </PageHeader>

      <View style={styles.body}>
        {error ? <Text style={{ color: colors.danger, fontWeight: '700' }}>{error}</Text> : null}
        {current ? (
          <View style={styles.statRow}>
            {([['Started', new Date(current.startedAt).toLocaleTimeString()], ['Breaks', formatDuration(current.totalBreakMs)]] as const).map(([k, v]) => (
              <View key={k} style={[card, { flex: 1 }]}>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>{k}</Text>
                <Text style={{ color: colors.text, fontSize: 17, fontWeight: '800', marginTop: 4 }}>{v}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {!current
          ? button('Start shift', 'play', EMERALD, GOLD, () => startRiderShift())
          : [
              current.onBreak
                ? button('End break', 'play', EMERALD, GOLD, () => endRiderBreak())
                : button('Start break', 'pause', colors.warningSoft, colors.warning, () => startRiderBreak()),
              button('End shift', 'stop', colors.danger, '#FFFFFF', () => endRiderShift()),
            ]}

        <Text style={[styles.section, { color: colors.text }]}>Upcoming schedule</Text>
        {(status?.upcoming || []).length === 0 ? (
          <View style={card}><Text style={{ color: colors.textMuted }}>No upcoming admin schedules.</Text></View>
        ) : (
          status?.upcoming.map((row) => (
            <Pressable key={row.id} style={card} disabled={busy || Boolean(current)} onPress={() => void run(() => startRiderShift(row.id))}>
              <Text style={{ color: colors.text, fontWeight: '800' }}>
                {new Date(row.startsAt).toLocaleString()} to {new Date(row.endsAt).toLocaleTimeString()}
              </Text>
              {row.notes ? <Text style={{ color: colors.textMuted }}>{row.notes}</Text> : null}
              <Text style={{ color: colors.primary, marginTop: 4, fontSize: 12 }}>
                {current ? 'Finish current shift first' : 'Tap to start this schedule'}
              </Text>
            </Pressable>
          ))
        )}

        <Text style={[styles.section, { color: colors.text }]}>Shift history</Text>
        {history.slice(0, 12).map((row) => (
          <View key={row.id} style={[card, styles.history]}>
            <View style={styles.historyBar} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>{new Date(row.startedAt).toLocaleString()}</Text>
              <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 3 }}>
                {row.status} | break {formatDuration(row.totalBreakMs)}
              </Text>
            </View>
            <Text style={{ color: colors.primary, fontWeight: '800' }}>{formatDuration(row.workedMs)}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  dial: { alignSelf: 'center', width: 200, height: 200, borderRadius: 100, borderWidth: 6, alignItems: 'center', justifyContent: 'center', marginTop: 18, backgroundColor: 'rgba(255,255,255,0.07)' },
  dialLabel: { color: GOLD, fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  timer: { color: '#FFFFFF', fontSize: 32, fontWeight: '800', marginVertical: 4, fontVariant: ['tabular-nums'] },
  dialHint: { color: '#D6CBA8', fontSize: 11 },
  body: { padding: 16, gap: 12 },
  card: { padding: 16, borderRadius: 20, elevation: 3 },
  statRow: { flexDirection: 'row', gap: 12 },
  button: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10, paddingVertical: 17, borderRadius: 18 },
  section: { fontSize: 16, fontWeight: '800', marginTop: 8 },
  history: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  historyBar: { width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: GOLD },
});