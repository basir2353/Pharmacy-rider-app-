import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../context/ThemeContext';
import { requestPasswordReset, resetPassword } from '../lib/api';
import { Icon } from './Icon';
import { EMERALD } from './premium';

type Props = { visible: boolean; initialEmail: string; onClose: () => void };
type Step = 'email' | 'code' | 'password' | 'done';
const CREAM = '#F5E6C4';

export function ForgotPasswordModal({ visible, initialEmail, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setStep('email');
    setEmail(initialEmail.includes('@') ? initialEmail.trim() : '');
    setCode('');
    setPassword('');
    setConfirm('');
    setShow(false);
    setError('');
  }, [visible]);

  const address = email.trim().toLowerCase();
  const go = (next: Step) => { setError(''); setStep(next); };

  const sendCode = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return setError('Enter a valid email address');
    setLoading(true);
    setError('');
    try {
      await requestPasswordReset(address);
      setCode('');
      setStep('code');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  const save = async () => {
    if (password.length < 8) return setError('Password must be at least 8 characters');
    if (password !== confirm) return setError('Passwords do not match');
    setLoading(true);
    setError('');
    try {
      await resetPassword(address, code, password);
      setStep('done');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Something went wrong';
      if (/reset code/i.test(message)) setStep('code');
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const submit = () => {
    if (step === 'email') void sendCode();
    else if (step === 'code') code.length === 6 ? go('password') : setError('Enter the 6-digit code');
    else if (step === 'password') void save();
    else onClose();
  };

  const back = () => (step === 'code' ? go('email') : step === 'password' ? go('code') : onClose());

  const accent = isDark ? CREAM : EMERALD;
  const onAccent = isDark ? EMERALD : '#FFFFFF';

  const field = (label: string, icon: 'envelope' | 'lock', value: string, set: (v: string) => void, props: TextInputProps, eye = false) => (
    <View style={[s.field, { borderColor: colors.border }]}>
      <Text style={[s.label, { color: colors.textSecondary, backgroundColor: colors.surface }]}>{label}</Text>
      <Icon name={icon} size="md" color={colors.textMuted} />
      <TextInput
        style={[s.input, { color: colors.text }]}
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
        value={value}
        onChangeText={(v) => { set(v); setError(''); }}
        {...props}
      />
      {eye ? (
        <Pressable onPress={() => setShow((v) => !v)} hitSlop={10}>
          <Icon name={show ? 'eye-slash' : 'eye'} size="md" color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );

  const titles = { email: 'Reset Password', code: 'Verification Code', password: 'New Password', done: 'All Done' };
  const subs = {
    email: 'Enter your email to get a code and\nregain access.',
    code: `Enter the 6-digit code to confirm your identity.\nSent to ${address} if the account exists.`,
    password: 'Set a strong password to keep\nyour account safe.',
    done: 'Your password has been changed.\nYou can sign in now.',
  };
  const buttons = { email: 'Send Code', code: 'Verify', password: 'Save Password', done: 'Sign In' };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={back}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <ScrollView
        style={{ backgroundColor: colors.primarySoft }}
        contentContainerStyle={[s.body, { paddingTop: insets.top + 12 }]}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable style={[s.back, { backgroundColor: colors.surface }]} onPress={back}>
          <Icon name={'arrow-left' as any} size="md" color={colors.text} />
        </Pressable>
        <View style={[s.brandPill, { top: insets.top + 18, backgroundColor: colors.surface }]}>
          <Icon name="motorcycle" size="sm" color={colors.primary} />
          <Text style={[s.brand, { color: colors.primary }]}>Hera Pharmacy</Text>
        </View>

        <View style={s.art}>
          <View style={[s.ringOuter, { borderColor: colors.primary }]} />
          <View style={[s.ringInner, { backgroundColor: colors.surface }]} />
          <View style={s.core}>
            <Icon name={(step === 'done' ? 'check' : step === 'code' ? 'envelope' : 'lock') as any} size="hero" color={CREAM} />
          </View>
          <View style={[s.float, s.floatLeft, { backgroundColor: colors.surface }]}>
            <Icon name="envelope" size="md" color={colors.primary} />
          </View>
          <View style={[s.float, s.floatRight, { backgroundColor: colors.surface }]}>
            <Icon name="check-circle" size="md" color={colors.primary} />
          </View>
        </View>

        <Text style={[s.title, { color: colors.text }]}>{titles[step]}</Text>
        <Text style={[s.sub, { color: colors.textSecondary }]}>{subs[step]}</Text>

        <View style={[s.card, { backgroundColor: colors.surface, paddingBottom: insets.bottom + 20 }]}>
          <View style={s.steps}>
            {['Email', 'Code', 'Password'].map((name, i) => {
              const active = i <= ['email', 'code', 'password', 'done'].indexOf(step);
              return (
                <View key={name} style={s.stepItem}>
                  <View style={[s.stepBar, { backgroundColor: active ? colors.primary : colors.border }]} />
                  <Text style={[s.stepName, { color: active ? colors.primary : colors.textMuted }]}>{i + 1}. {name}</Text>
                </View>
              );
            })}
          </View>

          {step === 'email' ? field('Email', 'envelope', email, setEmail, { keyboardType: 'email-address', placeholder: 'you@example.com' }) : null}

          {step === 'code' ? (
            <View style={[s.codePanel, { backgroundColor: colors.background }]}>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <View key={i} style={[s.box, { backgroundColor: colors.surface, borderColor: i === code.length ? colors.primary : colors.border }]}>
                  <Text style={[s.digit, { color: colors.text }]}>{code[i] || ''}</Text>
                </View>
              ))}
              <TextInput
                style={s.hidden}
                value={code}
                onChangeText={(v) => { setCode(v.replace(/\D/g, '')); setError(''); }}
                keyboardType="number-pad"
                maxLength={6}
                caretHidden
                autoFocus
              />
            </View>
          ) : null}

          {step === 'password' ? (
            <>
              {field('Password', 'lock', password, setPassword, { secureTextEntry: !show, placeholder: 'At least 8 characters' }, true)}
              {field('Confirm Password', 'lock', confirm, setConfirm, { secureTextEntry: !show, placeholder: 'Type it again' })}
            </>
          ) : null}

          {error ? <Text style={[s.error, { color: colors.danger }]}>{error}</Text> : null}

          <Pressable style={[s.button, { backgroundColor: accent }, loading && { opacity: 0.6 }]} disabled={loading} onPress={submit}>
            {loading ? <ActivityIndicator color={onAccent} /> : <Text style={[s.buttonText, { color: onAccent }]}>{buttons[step]}</Text>}
          </Pressable>

          {step === 'code' ? (
            <Pressable disabled={loading} onPress={() => void sendCode()}>
              <Text style={[s.resend, { color: colors.text }]}>
                Didn't get the code? <Text style={{ color: colors.primary, fontWeight: '800' }}>Resend it.</Text>
              </Text>
            </Pressable>
          ) : null}

          {step !== 'done' ? (
            <View style={[s.tips, { backgroundColor: colors.primarySoft }]}>
              <Text style={[s.tipsTitle, { color: colors.text }]}>Helpful tips</Text>
              {(step === 'password'
                ? ['Use at least 8 characters', 'Mix letters and numbers', 'Never share your password']
                : ['Use the email on your rider account', 'Check your spam folder too', 'The code expires in 15 minutes']
              ).map((tip) => (
                <View key={tip} style={s.tip}>
                  <Icon name="check-circle" size="sm" color={colors.primary} />
                  <Text style={[s.tipText, { color: colors.textSecondary }]}>{tip}</Text>
                </View>
              ))}
            </View>
          ) : null}

          <Pressable style={s.footer} onPress={onClose}>
            <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
              Remember your password? <Text style={{ color: colors.primary, fontWeight: '800' }}>Sign in</Text>
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </Modal>
  );
}

const s = StyleSheet.create({
  body: { flexGrow: 1 },
  back: { marginLeft: 20, width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', elevation: 2 },
  brandPill: { position: 'absolute', right: 20, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, elevation: 2 },
  brand: { fontSize: 13, fontWeight: '800' },
  art: { width: 210, height: 170, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginTop: 14 },
  ringOuter: { position: 'absolute', width: 164, height: 164, borderRadius: 82, borderWidth: 1.5, borderStyle: 'dashed', opacity: 0.35 },
  ringInner: { position: 'absolute', width: 128, height: 128, borderRadius: 64 },
  core: { width: 88, height: 88, borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: EMERALD, elevation: 6 },
  float: { position: 'absolute', width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', elevation: 4 },
  floatLeft: { left: 8, top: 24 },
  floatRight: { right: 8, bottom: 22 },
  title: { marginTop: 10, textAlign: 'center', fontSize: 24, fontWeight: '800' },
  sub: { marginTop: 8, marginBottom: 22, paddingHorizontal: 24, textAlign: 'center', fontSize: 13, lineHeight: 20 },
  card: { flexGrow: 1, borderTopLeftRadius: 32, borderTopRightRadius: 32, paddingHorizontal: 20, paddingTop: 22, elevation: 8 },
  steps: { flexDirection: 'row', gap: 8, marginBottom: 26 },
  stepItem: { flex: 1, gap: 6 },
  stepBar: { height: 5, borderRadius: 3 },
  stepName: { fontSize: 11, fontWeight: '800' },
  field: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 56, paddingHorizontal: 20, marginBottom: 20, borderWidth: 1.5, borderRadius: 28 },
  label: { position: 'absolute', top: -10, left: 28, paddingHorizontal: 6, fontSize: 12, fontWeight: '700' },
  input: { flex: 1, padding: 0, fontSize: 14 },
  codePanel: { flexDirection: 'row', justifyContent: 'space-between', padding: 12, marginBottom: 20, borderRadius: 18 },
  box: { width: '14.5%', height: 52, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  digit: { fontSize: 20, fontWeight: '800' },
  hidden: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, opacity: 0.01 },
  error: { marginBottom: 14, textAlign: 'center', fontSize: 13, fontWeight: '700' },
  button: { height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 15, fontWeight: '800' },
  resend: { marginTop: 16, textAlign: 'center', fontSize: 13 },
  tips: { marginTop: 24, padding: 16, borderRadius: 18, gap: 10 },
  tipsTitle: { fontSize: 14, fontWeight: '800' },
  tip: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tipText: { flex: 1, fontSize: 12 },
  footer: { marginTop: 'auto', paddingTop: 24, alignItems: 'center' },
});
