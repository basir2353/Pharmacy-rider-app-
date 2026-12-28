import React, { useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { loadSystemCurrency } from '../lib/api';
import { isOffline, subscribeOffline } from '../lib/netStatus';

export function OfflineBanner() {
  const offline = useSyncExternalStore(subscribeOffline, isOffline);
  const [busy, setBusy] = useState(false);
  if (!offline) return null;

  const retry = async () => {
    setBusy(true);
    await loadSystemCurrency().catch(() => undefined);
    setBusy(false);
  };

  return (
    <View style={s.bar}>
      <View style={{ flex: 1 }}>
        <Text style={s.title}>No connection</Text>
        <Text style={s.text}>Check your internet. We will keep trying.</Text>
      </View>
      <Pressable style={s.button} disabled={busy} onPress={() => void retry()}>
        {busy ? <ActivityIndicator color="#B91C1C" /> : <Text style={s.retry}>Retry</Text>}
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  bar: { position: 'absolute', left: 12, right: 12, bottom: 96, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: '#B91C1C', elevation: 10 },
  title: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  text: { color: '#FDE8E8', fontSize: 12, marginTop: 2 },
  button: { minWidth: 70, alignItems: 'center', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12, backgroundColor: '#FFFFFF' },
  retry: { color: '#B91C1C', fontSize: 13, fontWeight: '800' },
});