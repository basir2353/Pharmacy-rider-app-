import React, { useState } from 'react';
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card, PrimaryButton } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { useTheme } from '../context/ThemeContext';
import { Icon, type FaName } from '../components/Icon';
import { EMERALD, FadeIn, GOLD, GoldButton, PageHeader } from '../components/premium';
import { sendRiderSupport } from '../lib/api';
import { radii, spacing, typography } from '../theme';

export function SupportScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { rider } = useAuth();
  const { t } = useI18n();
  const { colors } = useTheme();
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  const storePhone = rider?.storePhone || '';

  const submit = async () => {
    setBusy(true);
    setError('');
    setOk('');
    try {
      const result = await sendRiderSupport({ subject, message });
      setOk(result.message || t('support.sent'));
      setSubject('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  const card = [styles.card, { backgroundColor: colors.surface }];
  const input = [styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <PageHeader title={t('support.title')} onBack={() => navigation.goBack()}>
        <Text style={styles.sub}>{t('support.subtitle')}</Text>
      </PageHeader>

      <View style={styles.body}>
        {storePhone ? (
          <Pressable style={[...card, styles.call]} onPress={() => void Linking.openURL(`tel:${storePhone.replace(/\s+/g, '')}`)}>
            <View style={styles.callIcon}>
              <Icon name={'phone' as FaName} size="lg" color={GOLD} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '800' }}>{t('profile.callPharmacy')}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 3 }}>{storePhone}</Text>
            </View>
          </Pressable>
        ) : null}

        <FadeIn>
          <View style={card}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>{t('support.subject')}</Text>
            <View style={styles.chips}>
              {['Assignment issue', 'COD issue', 'App issue', 'Other'].map((topic) => (
                <Pressable key={topic} onPress={() => setSubject(topic)} style={[styles.chip, { borderColor: colors.border }, subject === topic && styles.chipOn]}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: subject === topic ? GOLD : colors.textSecondary }}>{topic}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput value={subject} onChangeText={setSubject} placeholder={t('support.subject')} placeholderTextColor={colors.textMuted} style={input} />
            <Text style={[styles.label, { color: colors.textSecondary }]}>{t('support.message')}</Text>
            <TextInput value={message} onChangeText={setMessage} placeholder="Describe what you need help with" placeholderTextColor={colors.textMuted} multiline style={[...input, styles.area]} />
            {error ? <Text style={{ color: colors.danger, marginBottom: 10, fontWeight: '700' }}>{error}</Text> : null}
            {ok ? <Text style={{ color: colors.primary, marginBottom: 10, fontWeight: '700' }}>{ok}</Text> : null}
            <GoldButton label={t('support.send')} loading={busy} disabled={subject.trim().length < 3 || message.trim().length < 5} onPress={() => void submit()} />
          </View>
        </FadeIn>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  sub: { marginTop: 12, color: '#F7EFD9', fontSize: 13, lineHeight: 19 },
  body: { padding: 16, gap: 12 },
  card: { padding: 16, borderRadius: 20, elevation: 3 },
  call: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  callIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: EMERALD },
  label: { fontSize: 12, fontWeight: '800', marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1.5 },
  chipOn: { backgroundColor: EMERALD, borderColor: EMERALD },
  input: { borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, marginBottom: 14 },
  area: { minHeight: 130, textAlignVertical: 'top' },
});