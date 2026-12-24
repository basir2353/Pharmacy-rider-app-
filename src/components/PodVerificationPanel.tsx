import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { getGpsSnapshot, subscribeGps } from '../lib/riderGps';
import { useTheme } from '../context/ThemeContext';
import type { RiderOrder } from '../types';
import { Icon, type FaName } from './Icon';
import { downloadDeliveryProof } from '../lib/api';
import { radii, shadows, spacing } from '../theme';

type Status = 'Pending' | 'Captured' | 'Verified' | 'Failed' | 'Optional';
type Proof = NonNullable<RiderOrder['deliveryProofs']>[number];
type Props = {
  order: RiderOrder;
  photo: { uri?: string; type?: string | null; fileName?: string | null; fileSize?: number | null } | null;
  busy: boolean;
  acting: boolean;
  error: string;
  failure: 'photo' | 'signature' | 'otp' | null;
  message: string;
  otpCode: string;
  otpCooldown: number;
  preview: { id: string; uri: string } | null;
  previewBusy: string | null;
  previewError: string;
  onPhoto: () => void;
  onUploadPhoto: () => void;
  onDiscardPhoto: () => void;
  onSignature: () => void;
  onPreview: (proof: Proof) => void;
  onClosePreview: () => void;
  onOtpCode: (value: string) => void;
  onSendOtp: () => void;
  onArrived: () => void;
  onVerifyOtp: () => void;
  onRefreshLocation: () => Promise<void>;
};

export function PodVerificationPanel(props: Props) {
  const { colors } = useTheme();
  const [gps, setGps] = useState(getGpsSnapshot);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsRefreshError, setGpsRefreshError] = useState('');
  useEffect(() => subscribeGps(setGps), []);
  const v = props.order.deliveryVerification;
  const proofs = props.order.deliveryProofs || [];
  const photos = proofs.filter(p => !p.kind || p.kind === 'photo');
  const signatures = proofs.filter(p => p.kind === 'signature');
  const photoCount = v?.photoCount ?? photos.length;
  const signatureCount = v?.signatureCount ?? signatures.length;
  const photoStatus: Status = props.failure === 'photo' ? 'Failed' : props.photo || photoCount ? 'Captured' : v?.proofRequired ? 'Pending' : 'Optional';
  const signatureStatus: Status = props.failure === 'signature' ? 'Failed' : signatureCount ? 'Captured' : v?.signatureRequired === false ? 'Optional' : 'Pending';
  const otpStatus: Status = v?.otpVerified ? 'Verified' : props.failure === 'otp' ? 'Failed' : v?.otpRequired ? 'Pending' : 'Optional';
  const gpsStatus: Status = v?.gpsVerified ? 'Verified' : ['permission_denied', 'gps_disabled', 'error', 'network_error'].includes(gps.status)
    ? 'Failed' : v?.gpsRequired === false ? 'Optional' : 'Pending';
  const requirementsMet = Boolean(v && (!v.otpRequired || v.otpVerified) &&
    (!v.proofRequired || photoCount > 0) && (v.signatureRequired === false || signatureCount > 0) &&
    (v.gpsRequired === false || v.gpsVerified));
  const disabled = props.busy || props.acting;
  const action = (label: string, onPress: () => void, inactive = false) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled || inactive}
      onPress={onPress} style={[styles.action, { borderColor: colors.primary, opacity: disabled || inactive ? 0.5 : 1 }]}>
      <Text style={{ color: colors.primary, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
  const card = (icon: FaName, title: string, status: Status, children: React.ReactNode) => (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.heading}>
        <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}><Icon name={icon} color={colors.primary} size="md" /></View>
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        <StatusBadge status={status} />
      </View>
      {children}
    </View>
  );
  const detail = (text: string) => <Text style={[styles.detail, { color: colors.textSecondary }]}>{text}</Text>;
  const proofPreview = (items: Proof[]) => items.length ? (
    <View style={styles.stack}>
      <StoredProofImage number={props.order.number} proofId={items[0]!.id} label={items === photos ? 'Delivery photo' : 'Customer signature'} />
      {items.slice(1).map((proof, index) => <View key={proof.id} style={styles.stack}>
        {action(props.previewBusy === proof.id ? 'Loading preview…' : `View ${items === photos ? 'photo' : 'signature'} ${index + 2}`,
          () => props.onPreview(proof), Boolean(props.previewBusy))}
        {props.preview?.id === proof.id ? <>
          <Image accessibilityLabel="Saved proof preview" source={{ uri: props.preview.uri }} style={styles.image} resizeMode="contain" />
          {action('Close preview', props.onClosePreview)}
        </> : null}
      </View>)}
    </View>
  ) : null;
  const locationAvailable = gps.latitude != null && gps.longitude != null;
  return <View style={styles.stack}>
    <View style={styles.intro}>
      <Text style={[styles.eyebrow, { color: colors.primary }]}>DELIVERY VERIFICATION</Text>
      <Text accessibilityRole="header" style={[styles.header, { color: colors.text }]}>Proof of delivery</Text>
      {detail(`Order ${props.order.number}${v?.deliveredAt ? ' · ' + new Date(v.deliveredAt).toLocaleString() : ''}`)}
      {props.order.status === 'delivered' ? <StatusBadge status="Verified" label="Completed" /> : null}
    </View>
    {props.error ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{props.error}</Text> : null}
    {props.message ? detail(props.message) : null}
    {props.previewError ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{props.previewError}</Text> : null}
    {card('camera', 'Delivery photo', photoStatus, <>
      {props.photo?.uri ? <>
        <Image accessibilityLabel="Captured delivery photo" source={{ uri: props.photo.uri }} style={styles.image} resizeMode="contain" />
        {detail('Captured locally. Upload to attach this photo to the order.')}
        {action(props.busy ? 'Uploading…' : 'Upload photo', props.onUploadPhoto)}
        {action('Retake photo', props.onPhoto)}
        {action('Discard photo', props.onDiscardPhoto)}
      </> : <>
        {!photoCount && ['preparing', 'out_for_delivery'].includes(props.order.status) ? (
          <View style={[styles.emptyPhoto, { backgroundColor: colors.background, borderColor: colors.border }]}>
            <Icon name="camera" color={colors.textMuted} size="xl" />
            {detail('No delivery photo attached')}
          </View>
        ) : null}
        {detail(photoCount ? `${photoCount} photo(s) attached to the order.` : 'Capture the delivered parcel clearly.')}
        {['preparing', 'out_for_delivery'].includes(props.order.status) ? action('Capture delivery photo', props.onPhoto) : null}
      </>}
      {proofPreview(photos)}
    </>)}
    {card('pen', 'Customer signature', signatureStatus, <>
      {!signatureCount ? <View style={[styles.signArea, { backgroundColor: colors.background, borderColor: colors.border }]}>
        {detail('Customer signature will appear here')}
      </View> : null}
      {detail(signatureCount ? 'Signature attached to the order.' : 'Ask the customer to sign on the screen.')}
      {proofPreview(signatures)}
      {['preparing', 'out_for_delivery'].includes(props.order.status) ? action(signatureCount ? 'Capture another signature' : 'Open signature pad', props.onSignature) : null}
    </>)}
    {card('shield-alt', 'OTP verification', otpStatus, <>
      {detail(v?.otpVerified ? 'Customer OTP verified by the server.' : 'Enter the six-digit code supplied by the customer.')}
      {!v?.otpVerified && props.order.status === 'out_for_delivery' ? <>
        {action('Mark arrived / send OTP', props.onArrived)}
        {action(props.otpCooldown ? `Resend available in ${props.otpCooldown}s` : 'Send or resend OTP', props.onSendOtp, props.otpCooldown > 0)}
        <TextInput accessibilityLabel="Delivery OTP" placeholder="Enter 6-digit OTP" placeholderTextColor={colors.textMuted}
          keyboardType="number-pad" maxLength={6} value={props.otpCode} onChangeText={value => props.onOtpCode(value.replace(/\D/g, '').slice(0, 6))}
          style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        {action(props.acting ? 'Verifying…' : 'Verify OTP', props.onVerifyOtp, props.otpCode.length !== 6)}
      </> : null}
    </>)}
    {card('map-marker-alt', 'GPS location', gpsStatus, <>
      {detail(props.order.addressLine || 'Delivery address unavailable')}
      {props.order.deliveryLatitude != null && props.order.deliveryLongitude != null
        ? detail(`Delivery coordinates ${props.order.deliveryLatitude}, ${props.order.deliveryLongitude}`) : null}
      {locationAvailable ? detail(`Device coordinates ${gps.latitude}, ${gps.longitude}${gps.accuracy != null ? ` · ±${Math.round(gps.accuracy)} m` : ''}`)
        : detail(gps.message || 'Device location unavailable')}
      {gps.status === 'permission_denied' || gps.status === 'gps_disabled' || gps.status === 'error'
        ? <Text style={{ color: colors.danger }}>{gps.message}</Text> : null}
      {detail(v?.gpsVerified ? `Server verified location${v.podGpsDistanceM != null ? ` · ${Math.round(v.podGpsDistanceM)} m from address` : ''}.` : 'Location is verified only by the server.')}
      {action(gpsBusy ? 'Checking location…' : 'Refresh device location', () => {
        setGpsRefreshError('');
        setGpsBusy(true);
        void props.onRefreshLocation().catch(() => setGpsRefreshError('Could not refresh device location or order status.'))
          .finally(() => setGpsBusy(false));
      }, gpsBusy)}
      {gpsBusy ? <ActivityIndicator color={colors.primary} /> : null}
      {gpsRefreshError ? <Text style={{ color: colors.danger }}>{gpsRefreshError}</Text> : null}
    </>)}
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.title, { color: colors.text }]}>POD summary</Text>
      {([
        ['Delivery photo', props.failure === 'photo' ? 'Failed' : photoCount ? 'Captured' : v?.proofRequired ? 'Pending' : 'Optional'],
        ['Customer signature', signatureStatus], ['OTP verification', otpStatus], ['GPS location', gpsStatus],
      ] as Array<[string, Status]>).map(([label, status]) => <View key={label} style={styles.summaryRow}>
        {detail(label)}<StatusBadge status={status} />
      </View>)}
      {detail(requirementsMet ? 'Required POD checks are confirmed by the server.' : 'Required POD checks must be confirmed before delivery can be completed.')}
    </View>
  </View>;
}

function StoredProofImage({ number, proofId, label }: { number: string; proofId: string; label: string }) {
  const { colors } = useTheme();
  const [uri, setUri] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setUri(null);
    setError(false);
    void downloadDeliveryProof(number, proofId).then(value => { if (active) setUri(value); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [number, proofId, attempt]);
  if (uri) return <Image accessibilityLabel={`${label} saved preview`} source={{ uri }} style={styles.image} resizeMode="contain" />;
  if (!error) return <ActivityIndicator color={colors.primary} />;
  return <Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={styles.action}>
    <Text style={{ color: colors.danger }}>Preview unavailable · Retry</Text>
  </Pressable>;
}

function StatusBadge({ status, label }: { status: Status; label?: string }) {
  const { colors } = useTheme();
  const success = status === 'Verified';
  return <View style={[styles.badge, { backgroundColor: success ? colors.primarySoft : status === 'Failed' ? colors.warningSoft : colors.background }]}>
    <Text style={{ color: success ? colors.primary : status === 'Failed' ? colors.danger : colors.textSecondary, fontSize: 11, fontWeight: '800' }}>{label || status}</Text>
  </View>;
}

const styles = StyleSheet.create({
  stack: { gap: 10 }, intro: { gap: 5, paddingVertical: 6 },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  header: { fontSize: 25, fontWeight: '800' },
  card: { ...shadows.card, padding: spacing.lg, borderWidth: 1, borderRadius: radii.lg, gap: spacing.md },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  icon: { width: 40, height: 40, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 16, fontWeight: '800' },
  badge: { alignSelf: 'flex-start', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5 },
  detail: { fontSize: 13, lineHeight: 19 },
  action: { minHeight: 46, borderWidth: 1, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md },
  image: { width: '100%', height: 190, borderRadius: radii.md, backgroundColor: '#F0F3F5' },
  emptyPhoto: { minHeight: 110, borderWidth: 1, borderStyle: 'dashed', borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 8 },
  signArea: { minHeight: 56, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  input: { borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 20, letterSpacing: 5 },
});
