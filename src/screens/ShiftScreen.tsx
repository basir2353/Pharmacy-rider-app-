import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';

import { PrimaryButton } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  endRiderBreak,
  endRiderShift,
  loadRiderShiftHistory,
  loadRiderShiftHours,
  loadRiderShiftStatus,
  loadRiderDashboard,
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
  const focused = useIsFocused();
  const { refreshProfile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [status, setStatus] = useState<Awaited<ReturnType<typeof loadRiderShiftStatus>> | null>(null);
  const [history, setHistory] = useState<Awaited<ReturnType<typeof loadRiderShiftHistory>>>([]);
  const [hours, setHours] = useState<Awaited<ReturnType<typeof loadRiderShiftHours>> | null>(null);
  const [tick, setTick] = useState(0);
  const actionInFlight = useRef(false);
  const endPrompt = useRef(false);

  const refresh = useCallback(async () => {
    setError('');
    setRefreshFailed(false);
    try {
      const [next, hist, daily] = await Promise.allSettled([
        loadRiderShiftStatus(),
        loadRiderShiftHistory(),
        loadRiderShiftHours(),
      ]);
      if (next.status === 'fulfilled') setStatus(next.value);
      if (hist.status === 'fulfilled') setHistory(hist.value);
      if (daily.status === 'fulfilled') setHours(daily.value);
      const failed = [next, hist, daily].find((result) => result.status === 'rejected');
      if (failed?.status === 'rejected') {
        setRefreshFailed(true);
        setError(failed.reason instanceof Error ? failed.reason.message : 'Could not refresh all shift information');
      }
    } catch (err) {
      setRefreshFailed(true);
      setError(err instanceof Error ? err.message : 'Could not load shift status');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void refresh();
  }, [refresh]));

  const currentStatus = status?.current?.status;
  useEffect(() => {
    if (!focused || !currentStatus || currentStatus === 'completed') return undefined;
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [currentStatus, focused]);

  const run = async (action: () => Promise<unknown>) => {
    if (actionInFlight.current) return;
    actionInFlight.current = true;
    setBusy(true);
    setError('');
    setRefreshFailed(false);
    try {
      await action();
      // Shift/break actions change backend availability; sync Home/Profile toggle state.
      await Promise.all([
        refresh(),
        refreshProfile().catch(() => undefined),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Shift action failed');
    } finally {
      actionInFlight.current = false;
      setBusy(false);
    }
  };

  const confirmEnd = async () => {
    if (actionInFlight.current || endPrompt.current) return;
    endPrompt.current = true;
    setBusy(true);
    let warning = 'Active deliveries could not be checked. Review your orders before ending the shift.';
    try {
      const dashboard = await loadRiderDashboard();
      warning = dashboard.activeOrders.length
        ? `You have ${dashboard.activeOrders.length} active delivery assignment(s). Review them before ending your shift.`
        : 'End your current duty shift?';
    } catch {
      // Keep the warning when the current delivery count is unavailable.
    } finally {
      setBusy(false);
    }
    Alert.alert('End shift', warning, [
      { text: 'Cancel', style: 'cancel', onPress: () => { endPrompt.current = false; } },
      { text: 'End shift', onPress: () => {
        endPrompt.current = false;
        void run(() => endRiderShift());
      } },
    ], { cancelable: true, onDismiss: () => { endPrompt.current = false; } });
  };

  const current = status?.current;
  // Backend serializeShift already includes active break time in totalBreakMs/workedMs.
  const liveWorked =
    current && current.status !== 'completed'
      ? current.onBreak
        ? Math.max(0, current.workedMs)
        : Math.max(
            0,
            Date.now() - new Date(current.startedAt).getTime() - current.totalBreakMs,
          )
      : current?.workedMs || 0;

  void tick;

  return (
    <ScrollView
      contentContainerStyle={[styles.screen, { paddingTop: insets.top + 12, backgroundColor: colors.background }]}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} />}
    >
      <Text style={[typography.title, { color: colors.text }]}>Duty shift</Text>
      <Text style={[styles.sub, { color: colors.textMuted }]}>
        Start your shift to go online for assignments. Breaks pause auto-assign. State restores from the server after
        app restart.
      </Text>

      {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}
      {status && refreshFailed ? (
        <PrimaryButton label="Retry shift information" disabled={busy} onPress={() => void refresh()} />
      ) : null}

      {loading && !status ? (
        <ActivityIndicator color={colors.primary} />
      ) : !status ? (
        <PrimaryButton label="Retry shift status" onPress={() => void refresh()} />
      ) : (
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.label, { color: colors.textMuted }]}>Current status</Text>
          <Text style={[styles.value, { color: colors.text }]}>
            {!current
              ? 'Off duty'
              : current.onBreak
                ? 'On break'
                : current.status === 'active'
                  ? 'On shift'
                  : current.status}
          </Text>
          {current ? (
            <>
              <Text style={{ color: colors.textMuted, marginTop: 8 }}>
                Started {new Date(current.startedAt).toLocaleString()}
              </Text>
              <Text style={{ color: colors.textMuted }}>Worked {formatDuration(liveWorked)}</Text>
              <Text style={{ color: colors.textMuted }}>Breaks {formatDuration(current.totalBreakMs)}</Text>
            </>
          ) : null}

          <View style={styles.actions}>
            {!current ? (
              <PrimaryButton label="Start shift" disabled={busy} onPress={() => void run(() => startRiderShift())} />
            ) : (
              <>
                {current.onBreak ? (
                  <PrimaryButton label="End break" disabled={busy} onPress={() => void run(() => endRiderBreak())} />
                ) : (
                  <PrimaryButton
                    label="Start break"
                    disabled={busy}
                    onPress={() => void run(() => startRiderBreak())}
                  />
                )}
                <PrimaryButton
                  label="End shift"
                  disabled={busy}
                  onPress={() => void confirmEnd()}
                />
              </>
            )}
          </View>
        </View>
      )}

      {hours ? (
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.label, { color: colors.textMuted }]}>
            Today ({hours.timezone})
          </Text>
          <Text style={[styles.value, { color: colors.text, fontSize: 18 }]}>
            Worked {formatDuration(hours.today.workedMs)}
          </Text>
          <Text style={{ color: colors.textMuted }}>
            Breaks {formatDuration(hours.today.breakMs)} · {hours.today.shiftCount} shift
            {hours.today.shiftCount === 1 ? '' : 's'}
          </Text>
        </View>
      ) : null}

      <Text style={[styles.section, { color: colors.text }]}>Upcoming schedule</Text>
      {(status?.upcoming || []).length === 0 ? (
        <Text style={{ color: colors.textMuted }}>No upcoming admin schedules.</Text>
      ) : (
        status?.upcoming.map((row) => (
          <Pressable
            key={row.id}
            style={[styles.row, { borderColor: colors.border }]}
            disabled={busy || Boolean(current)}
            onPress={() => void run(() => startRiderShift(row.id))}
          >
            <Text style={{ color: colors.text, fontWeight: '700' }}>
              {new Date(row.startsAt).toLocaleString()} → {new Date(row.endsAt).toLocaleTimeString()}
            </Text>
            {row.notes ? <Text style={{ color: colors.textMuted }}>{row.notes}</Text> : null}
            <Text style={{ color: colors.primary, marginTop: 4 }}>
              {current ? 'Finish current shift first' : 'Tap to start this schedule'}
            </Text>
          </Pressable>
        ))
      )}

      <Text style={[styles.section, { color: colors.text }]}>Shift history</Text>
      {history.slice(0, 12).map((row) => (
        <View key={row.id} style={[styles.row, { borderColor: colors.border }]}>
          <Text style={{ color: colors.text }}>
            {new Date(row.startedAt).toLocaleString()}
            {row.endedAt ? ` → ${new Date(row.endedAt).toLocaleTimeString()}` : ''}
          </Text>
          <Text style={{ color: colors.textMuted }}>
            {row.status} · worked {formatDuration(row.workedMs)} · break {formatDuration(row.totalBreakMs)}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { padding: spacing.lg, paddingBottom: 40, gap: 10 },
  sub: { marginBottom: 8, lineHeight: 20 },
  card: { borderWidth: 1, borderRadius: 18, padding: spacing.lg, gap: 4 },
  label: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  value: { fontSize: 22, fontWeight: '800' },
  actions: { marginTop: 12, gap: 8 },
  section: { marginTop: 18, fontSize: 16, fontWeight: '800' },
  row: { borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 8 },
  error: { marginBottom: 8 },
});
