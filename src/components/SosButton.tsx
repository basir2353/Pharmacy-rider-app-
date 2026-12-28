import React, { useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { sendRiderSupport } from '../lib/api';
import { ensureLocationPermission, getCurrentPosition } from '../lib/location';

async function readLocation() {
  try {
    if (!(await ensureLocationPermission())) return 'Location not available';
    const pos = await Promise.race([
      getCurrentPosition(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 8000)),
    ]);
    return `https://maps.google.com/?q=${pos.latitude},${pos.longitude}`;
  } catch {
    return 'Location not available';
  }
}

export function SosButton() {
  const { rider } = useAuth();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const phone = (rider?.storePhone || '').replace(/\s+/g, '');

  const send = async () => {
    setBusy(true);
    setResult('');
    try {
      const location = await readLocation();
      await sendRiderSupport({
        subject: 'SOS emergency',
        message: `SOS from ${rider?.name || 'rider'} (${rider?.phone || 'no phone'}). Location: ${location}`,
      });
      setResult('Alert sent. Call the pharmacy too if you can.');
    } catch {
      setResult('Alert could not be sent. Please call now.');
    } finally {
      setBusy(false);
    }
  };

  const call = (number: string) => {
    Linking.openURL(`tel:${number}`).catch(() => setResult(`Please dial ${number}`));
  };

  return (
    <>
      <Pressable style={s.sos} onPress={() => { setResult(''); setOpen(true); }}>
        <Text style={s.sosText}>SOS</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={s.backdrop}>
          <View style={[s.sheet, { backgroundColor: colors.surface }]}>
            <Text style={[s.title, { color: colors.text }]}>Emergency help</Text>
            <Pressable style={s.primary} disabled={busy} onPress={() => void send()}>
              {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.primaryText}>Send alert with my location</Text>}
            </Pressable>
            {phone ? (
              <Pressable style={s.outline} onPress={() => call(phone)}>
                <Text style={s.outlineText}>Call pharmacy</Text>
              </Pressable>
            ) : null}
            <Pressable style={s.outline} onPress={() => call('1122')}>
              <Text style={s.outlineText}>Call Rescue 1122</Text>
            </Pressable>
            {result ? <Text style={[s.result, { color: colors.text }]}>{result}</Text> : null}
            <Pressable onPress={() => setOpen(false)}>
              <Text style={[s.close, { color: colors.textSecondary }]}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  sos: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#DC2626', borderWidth: 2, borderColor: '#FFFFFF' },
  sosText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  backdrop: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { padding: 20, borderRadius: 24, gap: 12 },
  title: { fontSize: 20, fontWeight: '800', textAlign: 'center' },
  primary: { alignItems: 'center', paddingVertical: 15, borderRadius: 14, backgroundColor: '#B91C1C' },
  primaryText: { color: '#FFFFFF', fontWeight: '800' },
  outline: { alignItems: 'center', paddingVertical: 14, borderRadius: 14, borderWidth: 1.5, borderColor: '#B91C1C' },
  outlineText: { color: '#B91C1C', fontWeight: '800' },
  result: { textAlign: 'center', fontSize: 13, fontWeight: '700' },
  close: { textAlign: 'center', fontWeight: '700', paddingTop: 4 },
});