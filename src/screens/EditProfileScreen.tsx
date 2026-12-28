import { Icon } from '../components/Icon';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, Card, Field, PrimaryButton } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { useTheme } from '../context/ThemeContext';
import { EMERALD, FadeIn, GOLD, GoldButton, PageHeader, PInput } from '../components/premium';
import {
  changeRiderPassword,
  resolveMediaUrl,
  updateRiderProfile,
  uploadRiderDocuments,
  uploadRiderPhoto,
} from '../lib/api';
import type { AppStackParamList } from '../navigation/types';
import type { AppColors } from '../theme';
import { spacing, typography } from '../theme';

export function EditProfileScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { rider, refreshProfile } = useAuth();
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [name, setName] = useState(rider?.name || '');
  const [email, setEmail] = useState(rider?.email || '');
  const [address, setAddress] = useState(rider?.address || '');
  const [vehicle, setVehicle] = useState(rider?.vehicle || '');
  const [vehicleRegistration, setVehicleRegistration] = useState(rider?.vehicleRegistration || '');
  const [emergencyContact, setEmergencyContact] = useState(rider?.emergencyContact || '');
  const [emergencyPhone, setEmergencyPhone] = useState(rider?.emergencyPhone || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const photo = useMemo(() => resolveMediaUrl(rider?.profilePhoto), [rider?.profilePhoto]);

  const saveProfile = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (name.trim().length < 2) throw new Error(t('edit.fullName'));
      await updateRiderProfile({
        name: name.trim(),
        email: email.trim() || undefined,
        address: address.trim(),
        vehicle: vehicle.trim(),
        vehicleRegistration: vehicleRegistration.trim(),
        emergencyContact: emergencyContact.trim(),
        emergencyPhone: emergencyPhone.trim(),
      });
      await refreshProfile();
      setMessage(t('edit.updated'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  const savePassword = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (newPassword.length < 8) throw new Error(t('edit.newPassword'));
      const result = await changeRiderPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setMessage(result.message || t('edit.updated'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  const pickPhoto = async () => {
    const result = await launchImageLibrary({ mediaType: 'photo', quality: 0.8, selectionLimit: 1 });
    const asset = result.assets?.[0];
    if (!asset?.uri) return;
    setBusy(true);
    setError('');
    try {
      await uploadRiderPhoto(asset.uri, asset.fileName || 'photo.jpg', asset.type || 'image/jpeg');
      await refreshProfile();
      setMessage(t('edit.updated'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  const pickDocument = async (kind: 'idDocument' | 'licenseDocument' | 'vehicleDocument') => {
    const result = await launchImageLibrary({ mediaType: 'photo', quality: 0.8, selectionLimit: 1 });
    const asset = result.assets?.[0];
    if (!asset?.uri) return;
    setBusy(true);
    setError('');
    try {
      const file = {
        uri: asset.uri,
        name: asset.fileName || `${kind}.jpg`,
        type: asset.type || 'image/jpeg',
      };
      const payload = await uploadRiderDocuments({ [kind]: file });
      await refreshProfile();
      setMessage(payload.message || t('edit.updated'));
      Alert.alert(t('edit.documents'), payload.message || t('edit.updated'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  const [tab, setTab] = useState<'details' | 'password' | 'documents'>('details');
  const fields: [string, string, string, (v: string) => void][] = [
    ['user', t('edit.fullName'), name, setName],
    ['envelope', t('edit.email'), email, setEmail],
    ['map-marker', t('edit.address'), address, setAddress],
    ['motorcycle', t('edit.vehicle'), vehicle, setVehicle],
    ['id-card', t('edit.vehicleReg'), vehicleRegistration, setVehicleRegistration],
    ['ambulance', t('edit.emergencyName'), emergencyContact, setEmergencyContact],
    ['phone', t('edit.emergencyPhone'), emergencyPhone, setEmergencyPhone],
  ];
  const docs = [
    ['idDocument', t('edit.uploadId'), rider?.documents?.id],
    ['licenseDocument', t('edit.uploadLicense'), rider?.documents?.license],
    ['vehicleDocument', t('edit.uploadVehicle'), rider?.documents?.vehicle],
  ] as const;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <PageHeader title={t('edit.title')} onBack={() => navigation.goBack()}>
        <Pressable style={styles.photo} disabled={busy} onPress={() => void pickPhoto()}>
          <View style={styles.ring}>
            <Avatar name={name || 'Rider'} uri={photo || undefined} size={84} />
          </View>
          <Text style={styles.change}>{t('edit.changePhoto')}</Text>
        </Pressable>
        <View style={styles.tabs}>
          {([['details', 'Details'], ['password', t('edit.password')], ['documents', t('edit.documents')]] as const).map(([id, label]) => (
            <Pressable key={id} onPress={() => setTab(id)} style={[styles.tab, tab === id && styles.tabOn]}>
              <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '800', color: tab === id ? EMERALD : '#F7EFD9' }}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </PageHeader>

      <View style={styles.body}>
        {message ? <Text style={styles.ok}>{message}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <FadeIn key={tab}>
          <View style={styles.card}>
            {tab === 'details' ? (
              <>
                {fields.map(([icon, label, value, set]) => (
                  <PInput key={icon} icon={icon} placeholder={label} value={value} onChangeText={set}
                    autoCapitalize={icon === 'envelope' ? 'none' : 'sentences'}
                    keyboardType={icon === 'envelope' ? 'email-address' : icon === 'phone' ? 'phone-pad' : 'default'} />
                ))}
                <Text style={styles.hint}>{t('edit.phoneHint')}</Text>
                <GoldButton label={t('edit.save')} loading={busy} onPress={() => void saveProfile()} />
              </>
            ) : tab === 'password' ? (
              <>
                <PInput icon="lock" placeholder={t('edit.currentPassword')} secureTextEntry value={currentPassword} onChangeText={setCurrentPassword} />
                <PInput icon="lock" placeholder={t('edit.newPassword')} secureTextEntry value={newPassword} onChangeText={setNewPassword} />
                <GoldButton label={t('edit.updatePassword')} loading={busy} onPress={() => void savePassword()} />
              </>
            ) : (
              <>
                <Text style={styles.hint}>Status: {rider?.documents?.status?.replace(/_/g, ' ') || '-'}</Text>
                {docs.map(([kind, label, onFile]) => (
                  <Pressable key={kind} disabled={busy} style={[styles.doc, onFile ? styles.docOn : null]} onPress={() => void pickDocument(kind)}>
                    <Icon name={onFile ? 'check-circle' : 'file-image'} size="hero" color={onFile ? colors.primary : GOLD} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.docText}>{label}</Text>
                      <Text style={styles.docSub}>{onFile ? 'On file. Tap to replace' : 'Missing. Tap to upload'}</Text>
                    </View>
                  </Pressable>
                ))}
              </>
            )}
          </View>
        </FadeIn>
      </View>
    </ScrollView>
  );
}

function createStyles(colors: AppColors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    photo: { alignItems: 'center', marginTop: 12 },
    ring: { padding: 3, borderRadius: 50, borderWidth: 3, borderColor: GOLD },
    change: { marginTop: 8, color: GOLD, fontWeight: '800', fontSize: 12 },
    tabs: { flexDirection: 'row', gap: 6, marginTop: 16, padding: 4, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.1)' },
    tab: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 13 },
    tabOn: { backgroundColor: GOLD },
    body: { padding: 16, gap: 10 },
    card: { padding: 16, borderRadius: 20, elevation: 3, backgroundColor: colors.surface },
    hint: { color: colors.textSecondary, fontSize: 12, marginBottom: 12, lineHeight: 17 },
    doc: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, marginBottom: 10, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: GOLD },
    docOn: { borderStyle: 'solid', borderColor: colors.primary, backgroundColor: colors.primarySoft },
    docText: { color: colors.text, fontWeight: '800' },
    docSub: { color: colors.textMuted, fontSize: 12, marginTop: 3 },
    ok: { color: colors.primary, fontWeight: '800' },
    error: { color: colors.danger, fontWeight: '800' },
  });
}