import React, { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useTheme } from '../context/ThemeContext';
import { PrimaryButton } from '../components/ui';
import { Card } from '../components/ui';
import {
  acceptHandover, cancelHandover, loadHandoverRiders, loadParcelHandovers, loadRiderOrders, requestHandover,
  type ParcelHandover,
} from '../lib/api';
import type { RiderOrder } from '../types';
import type { AppStackParamList } from '../navigation/types';
import { radii, spacing, typography } from '../theme';

export function HandoversScreen() {
  const navigation = useNavigation<NavigationProp<AppStackParamList>>();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [handovers, setHandovers] = useState<ParcelHandover[]>([]);
  const [orders, setOrders] = useState<RiderOrder[]>([]);
  const [riders, setRiders] = useState<Awaited<ReturnType<typeof loadHandoverRiders>>>([]);
  const [order, setOrder] = useState('');
  const [target, setTarget] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const refresh = useCallback(async () => {
    const results = await Promise.allSettled([loadParcelHandovers(), loadRiderOrders(), loadHandoverRiders()]);
    if (results[0].status === 'fulfilled') setHandovers(results[0].value);
    if (results[1].status === 'fulfilled') setOrders(results[1].value.filter((row) => row.status === 'out_for_delivery'));
    if (results[2].status === 'fulfilled') setRiders(results[2].value);
    if (results.some((result) => result.status === 'rejected')) setError('Some handover information could not be loaded. Retry.');
  }, []);
  useFocusEffect(useCallback(() => { setError(''); void refresh(); }, [refresh]));
  const run = async (action: () => Promise<unknown>, afterSuccess?: () => void) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
      setOrder(''); setTarget(''); setReason('');
      afterSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Handover failed. Refresh before retrying.');
    } finally {
      await refresh();
      inFlight.current = false;
      setBusy(false);
    }
  };
  return <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={[styles.screen, { paddingTop: insets.top + spacing.lg }]}>
    <Text accessibilityRole="header" style={[typography.title, { color: colors.text }]}>Parcel handovers</Text>
    <Text style={{ color: colors.textSecondary, lineHeight: 20 }}>Review incoming and outgoing parcel transfers, then confirm custody actions.</Text>
    {error ? <View accessibilityRole="alert" style={[styles.error, { backgroundColor: colors.primarySoft, borderColor: colors.danger }]}><Text style={{ color: colors.danger, fontWeight: '700' }}>{error}</Text></View> : null}
    <PrimaryButton label="Refresh handovers" disabled={busy} onPress={() => { setError(''); void refresh(); }} />
    {handovers.length === 0 ? <Card><Text style={{ color: colors.textSecondary }}>No handovers found.</Text></Card> : null}
    <Text style={[typography.subtitle, { color: colors.text }]}>Incoming transfers</Text>
    {handovers.filter((row) => row.direction === 'incoming').map((row) => <Card key={row.id} style={styles.transferCard}>
      <Text style={{ color: colors.text, fontWeight: '700' }}>{row.parcel.order.store.name} · {row.parcel.order.number}</Text>
      <Text style={{ color: colors.textSecondary }}>Order {row.parcel.order.status.replace(/_/g, ' ')} · Parcel {row.parcel.state.replace(/_/g, ' ')} · Transfer {row.status}</Text>
      <Text style={{ color: colors.textSecondary }}>Current custodian · {row.parcel.currentRider?.name ?? 'Pharmacy / customer'}</Text>
      <Text style={{ color: colors.textSecondary }}>From {row.fromRider.name} → {row.toRider.name}</Text>
      <Text style={{ color: colors.textSecondary }}>{row.reason}</Text>
      <Text style={{ color: colors.textMuted }}>Requested {new Date(row.createdAt).toLocaleString()}</Text>
      <Text style={{ color: colors.textMuted }}>Sender confirmed {row.fromConfirmedAt ? new Date(row.fromConfirmedAt).toLocaleString() : '—'} · Receiver confirmed {row.toConfirmedAt ? new Date(row.toConfirmedAt).toLocaleString() : '—'}</Text>
      {row.canAccept ? <PrimaryButton label="Confirm receipt" disabled={busy} onPress={() =>
        Alert.alert('Confirm receipt', 'Confirm that you have received this parcel?', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Confirm', onPress: () => void run(() => acceptHandover(row.id), () =>
            navigation.navigate('OrderDetail', { number: row.parcel.order.number })) },
        ])} /> : null}
      {row.status === 'pending' ? <PrimaryButton label={row.canAccept ? 'Decline request' : 'Cancel request'} disabled={busy} onPress={() =>
        Alert.alert('End handover request', 'The sending rider will retain custody.', [
          { text: 'Keep request', style: 'cancel' },
          { text: 'Confirm', onPress: () => void run(() => cancelHandover(row.id)) },
        ])} /> : null}
    </Card>)}
    {!handovers.some((row) => row.direction === 'incoming') ? <Text style={{ color: colors.textMuted, paddingLeft: 2 }}>No incoming transfers.</Text> : null}
    <Text style={[typography.subtitle, { color: colors.text, marginTop: spacing.md }]}>Outgoing transfers</Text>
    {handovers.filter((row) => row.direction === 'outgoing').map((row) => <Card key={row.id} style={styles.transferCard}>
      <Text style={{ color: colors.text, fontWeight: '700' }}>{row.parcel.order.store.name} · {row.parcel.order.number}</Text>
      <Text style={{ color: colors.textSecondary }}>Order {row.parcel.order.status.replace(/_/g, ' ')} · Parcel {row.parcel.state.replace(/_/g, ' ')}</Text>
      <Text style={{ color: colors.textSecondary }}>Current custodian · {row.parcel.currentRider?.name ?? 'Pharmacy / customer'}</Text>
      <Text style={{ color: colors.textSecondary }}>To {row.toRider.name} · {row.status}</Text>
      <Text style={{ color: colors.textSecondary }}>{row.reason}</Text>
      <Text style={{ color: colors.textMuted }}>Requested {new Date(row.createdAt).toLocaleString()}</Text>
      <Text style={{ color: colors.textMuted }}>Sender confirmed {row.fromConfirmedAt ? new Date(row.fromConfirmedAt).toLocaleString() : '—'} · Receiver confirmed {row.toConfirmedAt ? new Date(row.toConfirmedAt).toLocaleString() : '—'}</Text>
      {row.status === 'pending' ? <PrimaryButton label="Cancel request" disabled={busy} onPress={() =>
        Alert.alert('Cancel handover request', 'You will retain custody of this parcel.', [
          { text: 'Keep request', style: 'cancel' },
          { text: 'Cancel request', style: 'destructive', onPress: () => void run(() => cancelHandover(row.id)) },
        ])} /> : null}
    </Card>)}
    {!handovers.some((row) => row.direction === 'outgoing') ? <Text style={{ color: colors.textMuted, paddingLeft: 2 }}>No outgoing transfers.</Text> : null}
    <Text style={[typography.subtitle, { color: colors.text, marginTop: spacing.md }]}>Transfer a parcel</Text>
    <Text style={{ color: colors.textSecondary }}>Select the parcel</Text>
    {orders.map((row) => <Pressable accessibilityRole="button" accessibilityState={{ selected: order === row.number }} key={row.number} onPress={() => setOrder(row.number)}
      style={[styles.selection, { backgroundColor: order === row.number ? colors.primarySoft : colors.surface, borderColor: order === row.number ? colors.primary : colors.border }]}>
      <Text style={{ color: order === row.number ? colors.primary : colors.text, fontWeight: order === row.number ? '800' : '600' }}>{row.number} · {row.storeName}</Text>
    </Pressable>)}
    <Text style={{ color: colors.textSecondary }}>Select the receiving rider</Text>
    {riders.map((row) => <Pressable accessibilityRole="button" accessibilityState={{ selected: target === row.id }} key={row.id} onPress={() => setTarget(row.id)}
      style={[styles.selection, { backgroundColor: target === row.id ? colors.primarySoft : colors.surface, borderColor: target === row.id ? colors.primary : colors.border }]}>
      <Text style={{ color: target === row.id ? colors.primary : colors.text, fontWeight: target === row.id ? '800' : '600' }}>{row.name} · {row.activeOrderCount} active orders</Text>
    </Pressable>)}
    <TextInput value={reason} onChangeText={setReason} placeholder="Transfer reason" placeholderTextColor={colors.textMuted}
      style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]} maxLength={500} />
    <PrimaryButton label="Confirm handover request" disabled={busy || !order || !target || reason.trim().length < 3}
      onPress={() => Alert.alert('Confirm handover', 'Confirm that you are handing over this parcel?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Confirm', onPress: () => void run(() => requestHandover(order, target, reason.trim())) },
      ])} />
  </ScrollView>;
}

const styles = StyleSheet.create({
  screen: { paddingHorizontal: spacing.xl, paddingBottom: 120, gap: spacing.md },
  error: { borderRadius: radii.md, padding: spacing.md, borderWidth: 1 },
  transferCard: { gap: 6, borderWidth: StyleSheet.hairlineWidth },
  selection: { borderWidth: 1, borderRadius: radii.md, minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.md },
  input: { borderWidth: 1, borderRadius: radii.md, minHeight: 50, paddingHorizontal: spacing.md },
});
