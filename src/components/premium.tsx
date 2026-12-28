import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, StatusBar, StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';

import { useTheme } from '../context/ThemeContext';
import { Icon, type FaName } from './Icon';

export const EMERALD = '#06382C';
export const GOLD = '#F5E6C4';

let splashShown = false;
export function useSplashDelay() {
  const [show, setShow] = useState(!splashShown);
  useEffect(() => {
    const id = setTimeout(() => { splashShown = true; setShow(false); }, 1800);
    return () => clearTimeout(id);
  }, []);
  return show;
}

export function Orbs() {
  return (
    <>
      <View style={[k.orb, { top: -90, right: -70 }]} />
      <View style={[k.orb, { bottom: -120, left: -90 }]} />
    </>
  );
}

export function Badge({ size }: { size: number }) {
  const move = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(move, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(move, { toValue: 0, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [move]);
  const translateY = move.interpolate({ inputRange: [0, 1], outputRange: [1.5, -2.5] });
  const rotate = move.interpolate({ inputRange: [0, 1], outputRange: ['1deg', '-3deg'] });
  return (
    <View style={[k.badge, { width: size, height: size, borderRadius: size / 2 }]}>
      <Animated.View style={{ transform: [{ translateY }, { rotate }, { scale: 0.85 }] }}>
        <Icon name="motorcycle" size="hero" color={GOLD} />
      </Animated.View>
    </View>
  );
}

export function PremiumSplash() {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(a, { toValue: 1, duration: 900, useNativeDriver: true }).start();
  }, [a]);
  const scale = a.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] });
  return (
    <View style={k.splash}>
      <StatusBar barStyle="light-content" />
      <Orbs />
      <Animated.View style={{ alignItems: 'center', opacity: a, transform: [{ scale }] }}>
        <Badge size={132} />
        <Text style={k.brand}>HERA PHARMACY</Text>
        <View style={k.line} />
        <Text style={k.tag}>RIDER PARTNER</Text>
      </Animated.View>
      <ActivityIndicator color={GOLD} style={k.loader} />
    </View>
  );
}

export function PInput({ icon, right, ...props }: TextInputProps & { icon: string; right?: React.ReactNode }) {
  const { colors } = useTheme();
  const [focus, setFocus] = useState(false);
  return (
    <View style={[k.input, { backgroundColor: colors.background, borderColor: focus ? colors.primary : colors.border }]}>
      <View style={k.iconBox}>
        <Icon name={icon as FaName} size="md" color={focus ? colors.primary : colors.textMuted} />
      </View>
      <TextInput
        {...props}
        style={[k.text, { color: colors.text }]}
        placeholderTextColor={colors.textMuted}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
      />
      {right}
    </View>
  );
}

export function GoldButton({ label, loading, disabled, onPress }: { label: string; loading?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [k.button, { opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }]}
    >
      {loading ? <ActivityIndicator color={EMERALD} /> : <Text style={k.buttonText}>{label}</Text>}
    </Pressable>
  );
}

const k = StyleSheet.create({
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: EMERALD },
  orb: { position: 'absolute', width: 260, height: 260, borderRadius: 130, backgroundColor: 'rgba(255,255,255,0.05)' },
  badge: { alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: GOLD, backgroundColor: 'rgba(255,255,255,0.08)' },
  brand: { marginTop: 24, color: '#FFFFFF', fontSize: 25, fontWeight: '800', letterSpacing: 3 },
  line: { width: 46, height: 3, borderRadius: 2, marginVertical: 12, backgroundColor: GOLD },
  tag: { color: GOLD, fontSize: 12, fontWeight: '700', letterSpacing: 5 },
  loader: { position: 'absolute', bottom: 64 },
  input: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 14, marginBottom: 14, borderRadius: 16, borderWidth: 1.5 },
  iconBox: { width: 26, alignItems: 'center', marginRight: 10 },
  text: { flex: 1, fontSize: 15, paddingVertical: 12 },
  button: { height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: GOLD, elevation: 5 },
  buttonText: { color: EMERALD, fontSize: 16, fontWeight: '800', letterSpacing: 0.5 },
});
export function PageHeader({ title, onBack, children }: { title: string; onBack?: () => void; children?: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  return (
    <View style={{ paddingTop: insets.top + 14, paddingHorizontal: 20, paddingBottom: 22, overflow: 'hidden', backgroundColor: EMERALD, borderBottomLeftRadius: 30, borderBottomRightRadius: 30 }}>
      {focused ? <StatusBar barStyle="light-content" /> : null}
      <Orbs />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {onBack ? (
          <Pressable onPress={onBack} hitSlop={10} style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)' }}>
            <Icon name={'arrow-left' as FaName} size="md" color={GOLD} />
          </Pressable>
        ) : null}
        <Text style={{ color: '#FFFFFF', fontSize: 23, fontWeight: '800' }}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

export function FadeIn({ index = 0, children }: { index?: number; children: React.ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 400, delay: Math.min(index, 6) * 90, useNativeDriver: true }).start();
  }, [v, index]);
  return (
    <Animated.View style={{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [22, 0] }) }] }}>
      {children}
    </Animated.View>
  );
}