import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import { NativeStackScreenProps } from '@react-navigation/native-stack';

import { Icon } from '../components/Icon';
import { Badge, EMERALD, GOLD, GoldButton, Orbs, PInput } from '../components/premium';
import { Animated, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../context/I18nContext';
import { useTheme } from '../context/ThemeContext';
import { loadRiderApplyStores, registerRider } from '../lib/api';
import type { PharmacyOption } from '../types';
import type { AppColors } from '../theme';
import { radii, spacing } from '../theme';
import type { AuthStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<AuthStackParamList, 'Register'>;
type DocAsset = { uri: string; name: string; type: string } | null;

async function pickDoc(label: string): Promise<DocAsset> {
  const result = await launchImageLibrary({
    mediaType: 'photo',
    selectionLimit: 1,
    quality: 0.8,
    includeBase64: false,
  });
  if (result.didCancel) return null;
  if (result.errorCode) {
    throw new Error(result.errorMessage || `Could not open gallery for ${label}`);
  }
  const asset = result.assets?.[0];
  if (!asset?.uri) throw new Error(`Could not read ${label} image`);
  return {
    uri: asset.uri,
    name: asset.fileName || `${label}.jpg`,
    type: asset.type || 'image/jpeg',
  };
}

export function RegisterScreen({ navigation }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [stores, setStores] = useState<PharmacyOption[]>([]);
  const [storesLoading, setStoresLoading] = useState(true);
  const [storesError, setStoresError] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [vehicle, setVehicle] = useState('Bike');
  const [storeId, setStoreId] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [idDoc, setIdDoc] = useState<DocAsset>(null);
  const [licenseDoc, setLicenseDoc] = useState<DocAsset>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const selectedStore = stores.find((store) => store.id === storeId) ?? null;

  const refreshStores = useCallback(async () => {
    setStoresLoading(true);
    setStoresError('');
    try {
      const rows = await loadRiderApplyStores();
      setStores(rows);
      setStoreId((prev) => {
        if (prev && rows.some((row) => row.id === prev)) return prev;
        return rows[0]?.id ?? '';
      });
      if (!rows.length) {
        setStoresError(
          'No pharmacies are available for registration right now. Ask an admin to activate a pharmacy, then try again.',
        );
      }
    } catch (err) {
      setStores([]);
      setStoreId('');
      setStoresError(
        err instanceof Error
          ? err.message
          : 'Could not load pharmacies. Check your connection and try again.',
      );
    } finally {
      setStoresLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshStores();
  }, [refreshStores]);

  const onSubmit = async () => {
    setLoading(true);
    setError('');
    setMessage('');
    try {
      if (!name.trim()) throw new Error('Enter your full name');
      if (!email.trim()) throw new Error('Enter your email');
      if (!phone.trim()) throw new Error('Enter your phone number');
      if (password.length < 6) throw new Error('Password must be at least 6 characters');
      if (!idDoc || !licenseDoc) {
        throw new Error(t('register.uploadId'));
      }
      if (!storeId) {
        throw new Error(
          stores.length
            ? 'Select a preferred pharmacy'
            : 'No pharmacy is available to select. Try again later.',
        );
      }
      const result = await registerRider({
        name,
        email,
        password,
        phone,
        vehicle,
        preferredStoreId: storeId,
        idDocument: idDoc,
        licenseDocument: licenseDoc,
      });
      setMessage(
        result.message ||
          'Application submitted. An admin must approve your documents before you can sign in.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  };

  const insets = useSafeAreaInsets();
  const done = [name.trim(), email.trim(), password.length >= 6, phone.trim(), vehicle, storeId, idDoc, licenseDoc].filter(Boolean).length;
  const percent = Math.round((done / 8) * 100);
  const anim = React.useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  const bar = React.useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.stagger(160, anim.map((v) => Animated.timing(v, { toValue: 1, duration: 500, useNativeDriver: true }))).start();
  }, [anim]);
  useEffect(() => {
    Animated.timing(bar, { toValue: percent, duration: 350, useNativeDriver: false }).start();
  }, [bar, percent]);

  const enter = (i: number) => ({
    opacity: anim[i],
    transform: [{ translateY: anim[i].interpolate({ inputRange: [0, 1], outputRange: [30, 0] }) }],
  });

  const heading = (step: string, text: string) => (
    <View style={styles.heading}>
      <View style={styles.step}><Text style={styles.stepText}>{step}</Text></View>
      <Text style={styles.headingText}>{text}</Text>
    </View>
  );

  const docTile = (kind: 'id' | 'license', doc: DocAsset, save: (d: DocAsset) => void, label: string) => (
    <Pressable
      style={[styles.tile, doc && styles.tileOn]}
      onPress={() =>
        void pickDoc(kind)
          .then((d) => d && save(d))
          .catch((err) => setError(err instanceof Error ? err.message : t('common.error')))
      }
    >
      <Icon name={doc ? 'check-circle' : kind === 'id' ? 'id-card' : 'file-image'} size="hero" color={doc ? colors.primary : GOLD} />
      <Text style={styles.tileText}>{label}</Text>
      <Text style={styles.storeMeta} numberOfLines={1}>{doc ? doc.name : 'Tap to upload'}</Text>
    </Pressable>
  );

  return (
    <ScrollView style={styles.page} contentContainerStyle={{ paddingBottom: insets.bottom + 28 }} keyboardShouldPersistTaps="handled">
      <StatusBar barStyle="light-content" />
      <View style={[styles.header, { paddingTop: insets.top + 18 }]}>
        <Orbs />
        <Badge size={72} />
        <Text style={styles.title}>{t('register.title')}</Text>
        <Text style={styles.sub}>{t('register.sub')}</Text>
        <View style={styles.track}>
          <Animated.View style={[styles.fill, { width: bar.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }) }]} />
        </View>
        <Text style={styles.percent}>{percent}% complete</Text>
      </View>

      <Animated.View style={[styles.card, styles.first, enter(0)]}>
        {heading('1', 'Personal details')}
        <PInput icon="user" placeholder={t('register.fullName')} autoCapitalize="words" value={name} onChangeText={setName} />
        <PInput icon="envelope" placeholder={t('register.email')} autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
        <PInput icon="lock" placeholder={t('register.password')} autoCapitalize="none" secureTextEntry value={password} onChangeText={setPassword} />
        <PInput icon="phone" placeholder={t('register.phone')} keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
      </Animated.View>

      <Animated.View style={[styles.card, enter(1)]}>
        {heading('2', 'Vehicle and pharmacy')}
        <View style={styles.chips}>
          {['Bike', 'Rickshaw', 'Car'].map((v) => (
            <Pressable key={v} onPress={() => setVehicle(v)} style={[styles.chip, vehicle === v && styles.chipOn]}>
              <Text style={[styles.chipText, vehicle === v && styles.chipTextOn]}>{v}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.label}>{t('register.pharmacy')}</Text>
        <Text style={styles.hint}>Preference only. An admin assigns your working pharmacy after approval.</Text>
        {storesLoading ? (
          <ActivityIndicator color={colors.primary} />
        ) : storesError && !stores.length ? (
          <View>
            <Text style={styles.error}>{storesError}</Text>
            <Pressable onPress={() => void refreshStores()}>
              <Text style={styles.link}>Retry</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <Pressable style={[styles.store, styles.dropdown, pickerOpen && styles.storeOn]} onPress={() => setPickerOpen((o) => !o)}>
              <View style={{ flex: 1 }}>
                <Text style={styles.storeText}>{selectedStore ? selectedStore.name : 'Select preferred pharmacy'}</Text>
                {selectedStore?.city ? <Text style={styles.storeMeta}>{selectedStore.city}</Text> : null}
              </View>
              <Icon name={pickerOpen ? 'chevron-up' : 'chevron-down'} size="md" color={colors.textMuted} />
            </Pressable>
            {pickerOpen
              ? stores.map((store) => (
                  <Pressable
                    key={store.id}
                    onPress={() => { setStoreId(store.id); setPickerOpen(false); }}
                    style={[styles.store, store.id === storeId && styles.storeOn]}
                  >
                    <Text style={styles.storeText}>{store.name}</Text>
                    <Text style={styles.storeMeta}>{[store.city, store.address].filter(Boolean).join(' | ')}</Text>
                  </Pressable>
                ))
              : null}
          </>
        )}
      </Animated.View>

      <Animated.View style={[styles.card, enter(2)]}>
        {heading('3', 'Documents')}
        <View style={styles.tiles}>
          {docTile('id', idDoc, setIdDoc, 'ID card')}
          {docTile('license', licenseDoc, setLicenseDoc, 'License')}
        </View>
      </Animated.View>

      <View style={styles.actions}>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {message ? <Text style={styles.ok}>{message}</Text> : null}
        <GoldButton
          label={loading ? t('register.submitting') : t('register.submit')}
          loading={loading}
          disabled={storesLoading || (!stores.length && !message)}
          onPress={() => void onSubmit()}
        />
        <Pressable onPress={() => navigation.goBack()} style={{ marginTop: 18 }}>
          <Text style={styles.link}>{t('register.backSignIn')}</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

function createStyles(colors: AppColors) {
  return StyleSheet.create({
    page: { flex: 1, backgroundColor: colors.background },
    header: { alignItems: 'center', paddingHorizontal: 24, paddingBottom: 46, overflow: 'hidden', backgroundColor: EMERALD, borderBottomLeftRadius: 34, borderBottomRightRadius: 34 },
    title: { marginTop: 12, fontSize: 26, fontWeight: '800', color: '#FFFFFF' },
    sub: { marginTop: 6, color: '#F7EFD9', textAlign: 'center', lineHeight: 19, fontSize: 13 },
    track: { alignSelf: 'stretch', height: 7, marginTop: 18, borderRadius: 4, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.18)' },
    fill: { height: 7, backgroundColor: GOLD },
    percent: { marginTop: 7, color: GOLD, fontSize: 12, fontWeight: '700' },
    card: { marginHorizontal: 16, marginBottom: 14, padding: 16, borderRadius: 22, backgroundColor: colors.surface, elevation: 4 },
    first: { marginTop: -24 },
    heading: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
    step: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: EMERALD },
    stepText: { color: GOLD, fontWeight: '800' },
    headingText: { fontSize: 16, fontWeight: '800', color: colors.text },
    chips: { flexDirection: 'row', gap: 8, marginBottom: 16 },
    chip: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 14, borderWidth: 1.5, borderColor: colors.border },
    chipOn: { borderColor: EMERALD, backgroundColor: EMERALD },
    chipText: { color: colors.textSecondary, fontWeight: '700' },
    chipTextOn: { color: GOLD },
    label: { fontWeight: '700', color: colors.textSecondary, marginBottom: 4 },
    hint: { color: colors.textMuted, fontSize: 12, marginBottom: 10, lineHeight: 16 },
    store: { padding: 13, marginBottom: 8, borderRadius: 14, borderWidth: 1.5, borderColor: colors.border },
    dropdown: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    storeOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    storeText: { fontWeight: '700', color: colors.text },
    storeMeta: { color: colors.textMuted, marginTop: 2, fontSize: 12 },
    tiles: { flexDirection: 'row', gap: 10 },
    tile: { flex: 1, alignItems: 'center', gap: 6, paddingVertical: 20, paddingHorizontal: 8, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: GOLD },
    tileOn: { borderStyle: 'solid', borderColor: colors.primary, backgroundColor: colors.primarySoft },
    tileText: { fontWeight: '800', color: colors.text },
    actions: { paddingHorizontal: 16, marginTop: 6 },
    error: { color: colors.danger, marginBottom: 10, fontWeight: '600' },
    ok: { color: colors.primary, marginBottom: 10, fontWeight: '600' },
    link: { color: colors.primary, textAlign: 'center', fontWeight: '700' },
  });
}