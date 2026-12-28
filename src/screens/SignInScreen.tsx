import React, { useState } from 'react';
import { Pressable, ScrollView, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '../components/Icon';
import { ForgotPasswordModal } from '../components/ForgotPasswordModal';
import { Badge, EMERALD, GoldButton, Orbs, PInput } from '../components/premium';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { useTheme } from '../context/ThemeContext';
import type { AuthStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<AuthStackParamList, 'SignIn'>;

export function SignInScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { signIn, error: authError } = useAuth();
  const { t } = useI18n();
  const { colors } = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [forgotOpen, setForgotOpen] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({ email: '', password: '' });

  const onSubmit = async () => {
    const id = email.trim();
    const isEmail = /[a-z@]/i.test(id);
    const next = {
      email: !id
        ? 'Enter your email or phone number'
        : isEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(id)
          ? 'Enter a valid email address'
          : !isEmail && !/^\+?[\d\s-]{7,16}$/.test(id)
            ? 'Enter a valid phone number'
            : '',
      password: password ? '' : 'Enter your password',
    };
    setFieldErrors(next);
    setError('');
    if (next.email || next.password) return;
    setLoading(true);
    setError('');
    try {
      await signIn(email.trim(), password, rememberMe);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: colors.surface }}
      contentContainerStyle={{ flexGrow: 1 }}
      keyboardShouldPersistTaps="handled"
    >
      <StatusBar barStyle="light-content" />
      <View style={[s.header, { paddingTop: insets.top + 24, minHeight: height * 0.46 }]}>
        <Orbs />
        <Badge size={86} />
        <Text style={s.brand}>{t('signin.brand')}</Text>
      </View>
      <View style={[s.card, { backgroundColor: colors.surface, paddingBottom: insets.bottom + 24 }]}>
        <Text style={[s.title, { color: colors.text }]}>{t('signin.welcome')}</Text>
        <Text style={[s.sub, { color: colors.textSecondary }]}>{t('signin.sub')}</Text>
        <PInput icon="envelope" placeholder={t('signin.email')} autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={(v: string) => { setEmail(v); setError(''); setFieldErrors((f) => ({ ...f, email: '' })); }} />
        {fieldErrors.email ? <Text style={[s.fieldError, { color: colors.danger }]}>{fieldErrors.email}</Text> : null}
        <PInput
          icon="lock"
          placeholder={t('signin.password')}
          autoCapitalize="none"
          secureTextEntry={!showPassword}
          value={password}
          onChangeText={(v: string) => { setPassword(v); setError(''); setFieldErrors((f) => ({ ...f, password: '' })); }}
          right={
            <Pressable onPress={() => setShowPassword((v) => !v)} hitSlop={10}>
              <Icon name={showPassword ? 'eye-slash' : 'eye'} size="md" color={colors.textMuted} />
            </Pressable>
          }
        />
        {fieldErrors.password ? <Text style={[s.fieldError, { color: colors.danger }]}>{fieldErrors.password}</Text> : null}
        <View style={s.row}>
          <Pressable style={s.remember} onPress={() => setRememberMe((v) => !v)}>
            <View style={[s.check, { borderColor: colors.border }, rememberMe && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
              {rememberMe ? <Icon name="check" size="sm" color="#fff" /> : null}
            </View>
            <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{t('signin.remember')}</Text>
          </Pressable>
          <Pressable onPress={() => setForgotOpen(true)} hitSlop={10}>
            <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 13 }}>Forgot password?</Text>
          </Pressable>
        </View>
        {error || authError ? <Text style={[s.error, { color: colors.danger }]}>{/invalid credentials|account not found/i.test(error || authError) ? 'Incorrect email/phone or password. Please try again.' : error || authError}</Text> : null}
        <GoldButton label={t('signin.button')} loading={loading} onPress={() => void onSubmit()} />
        <Pressable onPress={() => navigation.navigate('Register')} style={s.join}>
          <Text style={{ color: colors.textSecondary }}>
            New rider? <Text style={{ color: colors.primary, fontWeight: '800' }}>{t('signin.join')}</Text>
          </Text>
        </Pressable>
        <View style={s.footer}>
          <Icon name="lock" size="sm" color={colors.textMuted} />
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>Secure rider access</Text>
        </View>
      </View>
      <ForgotPasswordModal visible={forgotOpen} initialEmail={email} onClose={() => setForgotOpen(false)} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  header: { justifyContent: 'center', alignItems: 'center', paddingBottom: 60, overflow: 'hidden', backgroundColor: EMERALD },
  brand: { marginTop: 14, color: '#FFFFFF', fontSize: 20, fontWeight: '800', letterSpacing: 1.5 },
  card: { flexGrow: 1, marginTop: -30, borderTopLeftRadius: 32, borderTopRightRadius: 32, paddingHorizontal: 24, paddingTop: 38 },
  title: { fontSize: 28, fontWeight: '800' },
  sub: { fontSize: 14, marginTop: 6, marginBottom: 30, lineHeight: 20 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 20 },
  remember: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  check: { width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  forgot: { flexShrink: 1, fontSize: 11, textAlign: 'right' },
  error: { marginBottom: 12, fontWeight: '600' },
  fieldError: { marginTop: -4, marginBottom: 10, marginLeft: 4, fontSize: 12, fontWeight: '600' },
  join: { marginTop: 28, alignItems: 'center' },
  footer: { marginTop: 'auto', paddingTop: 24, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 },
});