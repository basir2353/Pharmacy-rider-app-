import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '../components/Icon';
import { PickupBarcodeScanner } from '../components/PickupBarcodeScanner';
import { SignaturePad } from '../components/SignaturePad';
import { PodVerificationPanel } from '../components/PodVerificationPanel';
import { capturePodPhoto } from '../lib/podPhoto';
import { Card, PrimaryButton, StatusBadge } from '../components/ui';
import { launchCamera } from 'react-native-image-picker';

import {
  confirmRiderOrder,
  deliverRiderOrder,
  downloadDeliveryProof,
  isTransportFailure,
  loadRiderOrder,
  pickupRiderOrder,
  rejectRiderOrder,
  rejectRiderPickup,
  verifyRiderPickup,
  markRiderArrived,
  reportDeliveryException,
  initiateReturnToPharmacy,
  requestDeliveryOtp,
  resendDeliveryOtp,
  failDelivery,
  uploadDeliveryProof,
  verifyDeliveryOtp,
  type ApiError,
  type DeliveryExceptionReason,
} from '../lib/api';
import { getGpsSnapshot, pingRiderGpsNow } from '../lib/riderGps';
import {
  formatEtaLabel,
  openGoogleMapsNavigation,
  openWazeNavigation,
} from '../lib/navigationLinks';
import { useCurrencyConfig } from '../lib/currency';
import {
  formatMoney,
  formatPlacedAt,
  primaryActionLabel,
  statusBadge,
  withNextAction,
} from '../lib/orderStatus';
import {
  expectedPackageCode,
  validatePickupQuantities,
  verifyPickupCodeAgainstOrder,
} from '../lib/pickupVerify';
import {
  prepareProofUploadFile,
  signatureUploadErrorMessage,
} from '../lib/signatureCapture';
import type { RiderOrder } from '../types';
import { useI18n } from '../context/I18nContext';
import { useTheme } from '../context/ThemeContext';
import type { AppColors } from '../theme';
import { radii, spacing, typography } from '../theme';
import type { AppStackParamList } from '../navigation/types';
import type { TranslationKey } from '../i18n/translations';

const MAX_PROOF_BYTES = 5 * 1024 * 1024;

function formatProofWhen(iso?: string) {
  if (!iso) return 'Unknown time';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown time';
  return date.toLocaleString();
}

function otpErrorMessage(err: unknown): string {
  const apiError = err as ApiError;
  if (apiError?.code === 'OTP_COOLDOWN') {
    return apiError.message || 'Wait before requesting another delivery OTP';
  }
  if (apiError?.code === 'OTP_EXPIRED') {
    return apiError.message || 'Delivery OTP has expired. Request a new code.';
  }
  if (apiError?.code === 'OTP_INVALID') {
    return apiError.message || 'Incorrect delivery OTP';
  }
  if (apiError?.code === 'OTP_LOCKED') {
    return apiError.message || 'Too many incorrect OTP attempts';
  }
  if (apiError?.code === 'OTP_ALREADY_VERIFIED') {
    return apiError.message || 'Delivery OTP was already verified';
  }
  if (apiError?.code === 'OTP_EMAIL_REQUIRED' || apiError?.code === 'SMTP_NOT_CONFIGURED') {
    return apiError.message || 'Delivery OTP email is not ready. Resend the code first.';
  }
  if (
    apiError?.code === 'SMTP_SEND_FAILED' ||
    apiError?.code === 'SMTP_AUTH_FAILED' ||
    apiError?.code === 'SMTP_CONNECTION_FAILED'
  ) {
    return apiError.message || 'Could not email the delivery OTP. Try again.';
  }
  if (apiError?.code === 'INVALID_EMAIL') {
    return apiError.message || 'Customer email is missing or invalid';
  }
  return err instanceof Error ? err.message : 'OTP action failed';
}

const EXCEPTION_OPTIONS: { value: DeliveryExceptionReason; labelKey: TranslationKey }[] = [
  { value: 'customer_unavailable', labelKey: 'order.ex.customer_unavailable' },
  { value: 'incorrect_address', labelKey: 'order.ex.incorrect_address' },
  { value: 'customer_not_answering', labelKey: 'order.ex.customer_not_answering' },
  { value: 'customer_refused', labelKey: 'order.ex.customer_refused' },
  { value: 'damaged_package', labelKey: 'order.ex.damaged_package' },
  { value: 'pharmacy_delay', labelKey: 'order.ex.pharmacy_delay' },
  { value: 'order_damaged', labelKey: 'order.ex.order_damaged' },
  { value: 'cannot_reach_destination', labelKey: 'order.ex.cannot_reach_destination' },
  { value: 'other', labelKey: 'order.ex.other' },
];

type Props = NativeStackScreenProps<AppStackParamList, 'OrderDetail'>;

export function OrderDetailScreen({ route, navigation }: Props) {
  const { number } = route.params;
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { colors } = useTheme();
  useCurrencyConfig();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [order, setOrder] = useState<RiderOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [codAmount, setCodAmount] = useState('');
  const [codNote, setCodNote] = useState('');
  const [exceptionReason, setExceptionReason] =
    useState<DeliveryExceptionReason>('customer_unavailable');
  const [exceptionNote, setExceptionNote] = useState('');
  const [exceptionPhoto, setExceptionPhoto] = useState<{
    uri: string;
    type?: string;
    fileName?: string;
  } | null>(null);
  const [returnNote, setReturnNote] = useState('');
  const [returnBusy, setReturnBusy] = useState(false);
  const issueActionInFlight = useRef(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpHint, setOtpHint] = useState('');
  const [otpCooldownSec, setOtpCooldownSec] = useState(0);
  const [proofBusy, setProofBusy] = useState(false);
  const [proofMessage, setProofMessage] = useState('');
  const [signaturePadOpen, setSignaturePadOpen] = useState(false);
  const [signatureUploadError, setSignatureUploadError] = useState('');
  const [podError, setPodError] = useState('');
  const [podFailure, setPodFailure] = useState<'photo' | 'signature' | 'otp' | null>(null);
  const [pendingPhoto, setPendingPhoto] = useState<{ uri?: string; type?: string | null; fileName?: string | null; fileSize?: number | null } | null>(null);
  const proofInFlight = useRef(false);
  const otpInFlight = useRef(false);
  const photoPickerInFlight = useRef(false);
  useEffect(() => {
    setPendingPhoto(null);
    setPodError('');
    setPodFailure(null);
    setProofMessage('');
    setOtpHint('');
    setPreviewUri(null);
    setPreviewId(null);
    setPreviewError('');
  }, [number]);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState('');
  const [previewBusyId, setPreviewBusyId] = useState<string | null>(null);
  const [pickupCode, setPickupCode] = useState('');
  const [packageId, setPackageId] = useState('');
  const [itemCounts, setItemCounts] = useState<Record<string, number>>({});
  const [packageCondition, setPackageCondition] = useState<'intact' | 'damaged'>('intact');
  const [pickupVerified, setPickupVerified] = useState(false);
  const [pickupVerifyMsg, setPickupVerifyMsg] = useState('');
  const [showPickupScanner, setShowPickupScanner] = useState(false);
  const [pickupScanBusy, setPickupScanBusy] = useState(false);
  const [pickupRejectOpen, setPickupRejectOpen] = useState(false);
  const [pickupRejectReason, setPickupRejectReason] = useState('');
  const [pickupRejectBusy, setPickupRejectBusy] = useState(false);

  const refresh = useCallback(async (): Promise<boolean> => {
    setLoading(true);
    setError('');
    try {
      const detail = withNextAction(await loadRiderOrder(number));
      setOrder(detail);
      setPackageId(expectedPackageCode(detail));
      const initialCounts: Record<string, number> = {};
      for (const item of detail.items || []) {
        const key = item.sku || item.productId || item.name;
        initialCounts[key] = 0;
      }
      setItemCounts(initialCounts);
      if (detail.pickupVerification?.packageCondition === 'damaged') {
        setPackageCondition('damaged');
      }
      if (detail.pickupVerification?.rejectedAt) {
        setPickupVerified(false);
        setPickupVerifyMsg(
          `Package rejected at pickup: ${detail.pickupVerification.rejectionReason || 'Rejected'}`,
        );
      } else if (detail.pickupVerification?.verified) {
        setPickupVerified(true);
        setPickupVerifyMsg(
          detail.pickupVerification.verifiedAt
            ? `Already verified on server at ${detail.pickupVerification.verifiedAt}`
            : 'Already verified on server',
        );
      } else {
        setPickupVerified(false);
        setPickupVerifyMsg('');
        setPackageCondition('intact');
      }
      if (detail.cod?.isCod && detail.cod.expectedAmount != null) {
        setCodAmount(String(detail.cod.expectedAmount));
      }
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load order');
      return false;
    } finally {
      setLoading(false);
    }
  }, [number]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  useEffect(() => {
    const fromOrder = order?.deliveryVerification?.otpResendAvailableInSec ?? 0;
    if (fromOrder > 0) setOtpCooldownSec(fromOrder);
  }, [order?.deliveryVerification?.otpResendAvailableInSec, order?.id]);

  useEffect(() => {
    if (otpCooldownSec <= 0) return undefined;
    const timer = setInterval(() => {
      setOtpCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [otpCooldownSec]);

  const pushGps = async () => {
    await pingRiderGpsNow(true).catch(() => undefined);
  };

  const submitPickupVerify = useCallback(
    async (rawCode: string, options?: { fromScanner?: boolean }) => {
      const code = rawCode.trim();
      if (!code || acting || pickupScanBusy) return;
      const itemsList = order?.items || [];
      const qtyCheck = validatePickupQuantities(itemsList, itemCounts);
      if (!qtyCheck.ok) {
        setPickupVerified(false);
        setError(qtyCheck.reason);
        setPickupVerifyMsg(qtyCheck.reason);
        return;
      }
      const damageCount =
        order?.pickupVerification?.damageProofCount ??
        (order?.deliveryProofs || []).filter((p) => p.kind === 'pickup_damage').length;
      if (packageCondition === 'damaged' && damageCount < 1) {
        const msg = 'Upload a damaged package photo before confirming a damaged pickup';
        setError(msg);
        setPickupVerifyMsg(msg);
        return;
      }
      setPickupCode(code);
      setPickupScanBusy(true);
      setActing(true);
      setError('');
      setPickupVerifyMsg('');
      try {
        const itemQuantities = itemsList.map((item) => {
          const key = item.sku || item.productId || item.name;
          return {
            sku: item.sku || undefined,
            productId: item.productId,
            actualQuantity: itemCounts[key] ?? 0,
          };
        });
        // Server authority — always verify with backend (client match is UX only).
        const result = await verifyRiderPickup(number, code, {
          packageId: packageId.trim() || undefined,
          itemQuantities: itemsList.length ? itemQuantities : undefined,
          condition: packageCondition,
        });
        const check = verifyPickupCodeAgainstOrder(code, order);
        setPickupVerified(true);
        setPickupVerifyMsg(
          result.alreadyVerified
            ? `${check.ok ? check.reason : 'Pickup verified'} (already verified on server)`
            : `${check.ok ? check.reason : `Matched ${result.matched || 'code'}`} (server verified)`,
        );
        const detail = withNextAction(await loadRiderOrder(number));
        setOrder(detail);
        if (options?.fromScanner) setShowPickupScanner(false);
      } catch (err) {
        if (isTransportFailure(err)) {
          const verified = await refresh();
          const message = verified
            ? 'Pickup verification response was interrupted. Server state was refreshed before retrying.'
            : 'Pickup verification response was interrupted and server state could not be checked. Refresh before retrying.';
          setError(message);
          setPickupVerifyMsg(message);
          return;
        }
        setPickupVerified(false);
        const apiErr = err as ApiError;
        const message =
          apiErr?.status === 403
            ? apiErr.message || 'Not authorized to verify this order'
            : apiErr?.status === 409
              ? apiErr.message || 'Pickup already verified or order not ready'
              : err instanceof Error
                ? err.message
                : 'Pickup verification failed';
        setError(message);
        setPickupVerifyMsg(message);
      } finally {
        setPickupScanBusy(false);
        setActing(false);
      }
    },
    [acting, itemCounts, number, order, packageCondition, packageId, pickupScanBusy, refresh],
  );

  const runRejectPickup = async () => {
    if (pickupRejectBusy || acting) return;
    const reason = pickupRejectReason.trim();
    if (reason.length < 3) {
      setError('Enter a pickup rejection reason (at least 3 characters)');
      return;
    }
    setPickupRejectBusy(true);
    setError('');
    try {
      const res = await rejectRiderPickup(number, {
        reason,
        packageId: packageId.trim() || undefined,
        condition: packageCondition,
      });
      setOrder(res.order);
      setPickupVerified(false);
      setPickupRejectOpen(false);
      setPickupRejectReason('');
      setPickupVerifyMsg(`Package rejected at pickup: ${reason}`);
      Alert.alert(
        'Package rejected',
        'Admin and pharmacy have been notified. This package cannot enter delivery.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reject pickup package');
    } finally {
      setPickupRejectBusy(false);
    }
  };

  const runAction = async (action: 'confirm' | 'pickup' | 'deliver') => {
    if (acting) return;
    if (action === 'deliver') {
      const verification = order?.deliveryVerification;
      const photos =
        verification?.photoCount ??
        (order?.deliveryProofs || []).filter((p) => !p.kind || p.kind === 'photo').length;
      const signatures =
        verification?.signatureCount ??
        (order?.deliveryProofs || []).filter((p) => p.kind === 'signature').length;
      if (verification?.otpRequired && !verification.otpVerified) {
        setError('Verify the customer delivery OTP before completing delivery');
        return;
      }
      if (verification?.proofRequired && photos < 1) {
        setError('Upload proof of delivery before completing the order');
        return;
      }
      if (verification?.signatureRequired !== false && signatures < 1) {
        setError('Capture customer signature before completing the order');
        return;
      }
      if (verification?.gpsRequired !== false && !verification?.gpsVerified) {
        setError('Delivery GPS must be verified near the customer address before completing');
        return;
      }
    }
    setActing(true);
    setError('');
    try {
      await pingRiderGpsNow(true).catch(() => undefined);
      if (action === 'deliver' && order?.cod?.isCod) {
        const collected = Number(codAmount);
        if (!Number.isFinite(collected)) {
          throw new Error('Enter the COD amount collected from the customer');
        }
        await deliverRiderOrder(number, {
          collectedAmount: collected,
          note: codNote.trim() || undefined,
        });
        Alert.alert('Delivered', 'COD collection recorded and order marked delivered.');
      } else if (action === 'confirm') {
        await confirmRiderOrder(number);
      } else if (action === 'pickup') {
        if (!pickupVerified) {
          throw new Error('Verify the pickup barcode with the server before marking pickup');
        }
        // Server re-checks verify-pickup gate inside pickup endpoint.
        await pickupRiderOrder(number);
      } else {
        await deliverRiderOrder(number);
      }
      // Always re-read from backend so OTP/POD/nextAction stay authoritative.
      const detail = withNextAction(await loadRiderOrder(number));
      setOrder(detail);
    } catch (err) {
      if (isTransportFailure(err)) {
        const verified = await refresh();
        setError(verified
          ? 'The response was interrupted. Order status was refreshed from the server. Check it before retrying.'
          : 'The response was interrupted and the latest status could not be verified. Refresh before retrying.');
      } else {
        setError(err instanceof Error ? err.message : 'Action failed');
      }
    } finally {
      setActing(false);
    }
  };

  const runReject = async () => {
    if (acting) return;
    const reason = rejectReason.trim();
    if (reason.length < 3) {
      setError('Enter a meaningful rejection reason (at least 3 characters)');
      return;
    }
    setActing(true);
    setError('');
    try {
      await rejectRiderOrder(number, reason);
      Alert.alert('Order declined', 'The order is unassigned. Admin can assign another rider.', [
        { text: 'OK', onPress: () => navigation.goBack() },
      ]);
    } catch (err) {
      if (isTransportFailure(err)) {
        const verified = await refresh();
        setError(verified
          ? 'The response was interrupted. Order status was refreshed from the server. Check it before retrying.'
          : 'The response was interrupted and the latest status could not be verified. Refresh before retrying.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not decline order');
      }
    } finally {
      setActing(false);
    }
  };

  const runException = async () => {
    if (issueActionInFlight.current) return;
    if (exceptionReason === 'other' && exceptionNote.trim().length < 3) {
      setError('Describe the issue (at least 3 characters)');
      return;
    }
    issueActionInFlight.current = true;
    setActing(true);
    setError('');
    try {
      await pingRiderGpsNow(true).catch(() => undefined);
      const snap = getGpsSnapshot();
      const updated = withNextAction(
        await reportDeliveryException(
          number,
          exceptionReason,
          exceptionNote.trim() || undefined,
          {
            photo: exceptionPhoto,
            lat: snap.latitude,
            lng: snap.longitude,
          },
        ),
      );
      setOrder(updated);
      setExceptionNote('');
      setExceptionPhoto(null);
      Alert.alert(
        'Issue reported',
        'Admin has been notified. The order is not marked delivered — wait for further instructions.',
      );
    } catch (err) {
      if (isTransportFailure(err)) {
        await refresh();
        setError('The issue may have been recorded. Check the refreshed order before reporting again.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not report issue');
      }
    } finally {
      issueActionInFlight.current = false;
      setActing(false);
    }
  };

  const attachExceptionPhoto = async () => {
    const result = await launchCamera({
      mediaType: 'photo',
      cameraType: 'back',
      quality: 0.8,
      includeBase64: false,
      saveToPhotos: false,
    });
    if (result.didCancel) return;
    if (result.errorCode) {
      setError(result.errorMessage || 'Could not open camera');
      return;
    }
    const asset = result.assets?.[0];
    if (!asset?.uri) {
      setError('Could not read exception photo');
      return;
    }
    setExceptionPhoto({
      uri: asset.uri,
      type: asset.type || 'image/jpeg',
      fileName: asset.fileName || 'exception-evidence.jpg',
    });
  };

  const runInitiateReturn = async () => {
    if (issueActionInFlight.current) return;
    issueActionInFlight.current = true;
    setReturnBusy(true);
    setError('');
    try {
      const res = await initiateReturnToPharmacy(number, returnNote.trim() || undefined);
      setOrder(withNextAction(res.order));
      setReturnNote('');
      Alert.alert(
        'Return initiated',
        'Pharmacy has been notified. Hand over the package for staff confirmation.',
      );
    } catch (err) {
      if (isTransportFailure(err)) {
        await refresh();
        setError('Return initiation may have reached the server. Check the refreshed order before trying again.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not initiate return');
      }
    } finally {
      issueActionInFlight.current = false;
      setReturnBusy(false);
    }
  };

  const applyOtpSendResult = async (result: {
    channel: string;
    expiresAt?: string;
    reused?: boolean;
    customerEmailMasked?: string;
    resendAvailableInSec?: number;
    order?: RiderOrder;
  }) => {
    const expires = result.expiresAt
      ? new Date(result.expiresAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
      : '';
    setOtpHint(
      result.reused
        ? `OTP already emailed${result.customerEmailMasked ? ` to ${result.customerEmailMasked}` : ''}${
            expires ? ` · expires ${expires}` : ''
          }. Ask the customer for the code.`
        : `Code emailed${result.customerEmailMasked ? ` to ${result.customerEmailMasked}` : ''} via ${
            result.channel
          }${expires ? ` · expires ${expires}` : ''}. Ask the customer for the code — it is never shown here.`,
    );
    setOtpCooldownSec(result.resendAvailableInSec ?? 60);
    if (result.order) {
      setOrder(withNextAction(result.order));
    } else {
      setOrder(withNextAction(await loadRiderOrder(number)));
    }
  };

  const runArrivedOtp = async () => {
    if (otpInFlight.current) return;
    otpInFlight.current = true;
    setActing(true);
    setPodError('');
    setPodFailure(null);
    setError('');
    setOtpHint('');
    try {
      await pushGps();
      const result = await markRiderArrived(number);
      await applyOtpSendResult(result);
    } catch (err) {
      if (isTransportFailure(err)) {
        const verified = await refresh();
        setPodError(verified
          ? 'OTP response was interrupted. Check the refreshed order status before retrying.'
          : 'OTP response was interrupted and the latest status could not be verified. Refresh before retrying.');
      } else {
        setPodError(otpErrorMessage(err));
        setPodFailure('otp');
      }
    } finally {
      otpInFlight.current = false;
      setActing(false);
    }
  };

  const runRequestOtp = async (resend = false) => {
    if (otpInFlight.current) return;
    otpInFlight.current = true;
    setActing(true);
    setPodError('');
    setPodFailure(null);
    setOtpHint('');
    try {
      const result = resend
        ? await resendDeliveryOtp(number)
        : await requestDeliveryOtp(number, { resend: false });
      // Never display or store an OTP value from this response — none is returned.
      await applyOtpSendResult(result);
    } catch (err) {
      if (isTransportFailure(err)) {
        await refresh();
        setPodError('OTP request response interrupted. Check the refreshed status before resending.');
      } else {
        setPodError(otpErrorMessage(err));
        setPodFailure('otp');
      }
    } finally {
      otpInFlight.current = false;
      setActing(false);
    }
  };

  const runVerifyOtp = async () => {
    if (otpInFlight.current) return;
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setPodError('Enter the 6-digit delivery OTP from the customer');
      return;
    }
    otpInFlight.current = true;
    setActing(true);
    setPodError('');
    setPodFailure(null);
    try {
      const result = await verifyDeliveryOtp(number, otpCode.trim());
      setOrder(withNextAction(result.order));
      setOtpCode('');
      if (!result.verified || !result.order.deliveryVerification?.otpVerified) {
        setPodError('The server has not confirmed OTP verification. Refresh before retrying.');
        return;
      }
      setOtpHint('OTP verified for this order.');
      Alert.alert('OTP verified', 'You can complete delivery when COD/proof requirements are met.');
    } catch (err) {
      if (isTransportFailure(err)) {
        const refreshed = await refresh();
        setPodError(refreshed ? 'OTP response interrupted. Check the refreshed verification status before retrying.'
          : 'OTP status could not be checked. Refresh before retrying.');
      } else {
        setPodError(otpErrorMessage(err));
        setPodFailure('otp');
      }
    } finally {
      otpInFlight.current = false;
      setActing(false);
    }
  };

  const uploadProofAsset = async (
    asset: {
      uri?: string;
      type?: string | null;
      fileName?: string | null;
      fileSize?: number | null;
    },
    kind: 'photo' | 'signature' | 'failed_evidence' | 'pickup_damage' = 'photo',
  ) => {
    if (proofInFlight.current) throw new Error('A proof upload is already in progress');
    if (asset.fileSize != null && asset.fileSize > MAX_PROOF_BYTES) {
      throw new Error('Proof image must be 5 MB or smaller');
    }

    proofInFlight.current = true;
    setProofBusy(true);
    setProofMessage('');
    setPodError('');
    setPodFailure(null);
    if (kind !== 'signature') {
      setError('');
    }
    try {
      const prepared = await prepareProofUploadFile({
        uri: asset.uri || '',
        type: asset.type,
        fileName: asset.fileName,
        kind,
      });
      // Refresh device GPS before uploading so backend POD geofence can verify capture location.
      await pingRiderGpsNow(true).catch(() => undefined);
      const snap = getGpsSnapshot();
      const result = await uploadDeliveryProof(
        number,
        {
          uri: prepared.uri,
          type: prepared.type,
          fileName: prepared.fileName,
          cleanup: prepared.cleanup,
        },
        {
          kind,
          lat: snap.latitude,
          lng: snap.longitude,
        },
      );
      setOrder(withNextAction(result.order));
      setProofMessage(
        kind === 'signature'
          ? 'Customer signature captured.'
          : kind === 'failed_evidence'
            ? 'Failed-delivery evidence uploaded.'
            : 'Proof of delivery uploaded.',
      );
      if (kind === 'signature') {
        setSignatureUploadError('');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not upload proof';
      if (kind === 'photo' || kind === 'signature') setPodFailure(kind);
      if (isTransportFailure(err)) {
        const verified = await refresh();
        const retryMessage = verified
          ? 'Upload response was interrupted. Check the refreshed evidence list before retrying.'
          : 'Upload response was interrupted and evidence could not be verified. Refresh before retrying.';
        if (kind === 'signature') setSignatureUploadError(retryMessage);
        else setPodError(retryMessage);
      } else if (kind === 'signature') {
        setSignatureUploadError(signatureUploadErrorMessage(err));
      } else {
        setPodError(message);
      }
      throw err;
    } finally {
      proofInFlight.current = false;
      setProofBusy(false);
    }
  };

  const pickPodPhoto = async (source: 'camera' | 'gallery') => {
    if (photoPickerInFlight.current) return;
    photoPickerInFlight.current = true;
    try {
      setPodError('');
      const asset = await capturePodPhoto(source);
      if (!asset) return;
      setPendingPhoto(asset);
      setPodFailure(null);
    } catch (err) {
      setPodFailure('photo');
      setPodError(err instanceof Error ? err.message : 'Could not capture photo');
    } finally {
      photoPickerInFlight.current = false;
    }
  };
  const runPickProof = () => Alert.alert('Delivery photo', 'Choose a photo source', [
    { text: 'Camera', onPress: () => void pickPodPhoto('camera') },
    { text: 'Gallery', onPress: () => void pickPodPhoto('gallery') },
    { text: 'Cancel', style: 'cancel' },
  ]);
  const openPodPreview = (proof: NonNullable<RiderOrder['deliveryProofs']>[number]) => {
    if (previewBusyId) return;
    setPreviewBusyId(proof.id); setPreviewError(''); setPreviewUri(null); setPreviewId(null);
    void downloadDeliveryProof(number, proof.id)
      .then(uri => { setPreviewUri(uri); setPreviewId(proof.id); })
      .catch(err => setPreviewError(err instanceof Error ? err.message : 'Could not open proof preview'))
      .finally(() => setPreviewBusyId(null));
  };
  if (loading && !order) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!order) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error || 'Order not found'}</Text>
      </View>
    );
  }

  const badge = statusBadge(order.status, colors, t);
  const next = order.nextAction;
  const items = order.items || [];
  const isCod = Boolean(order.cod?.isCod);
  const verification = order.deliveryVerification;
  const photoCount =
    verification?.photoCount ??
    (order.deliveryProofs || []).filter((p) => !p.kind || p.kind === 'photo').length;
  const signatureCount =
    verification?.signatureCount ??
    (order.deliveryProofs || []).filter((p) => p.kind === 'signature').length;
  const deliverBlocked =
    next === 'deliver' &&
    Boolean(
      (verification?.otpRequired && !verification.otpVerified) ||
        (verification?.proofRequired && photoCount < 1) ||
        (verification?.signatureRequired !== false && signatureCount < 1) ||
        (verification?.gpsRequired !== false && !verification?.gpsVerified),
    );
  const pickupRejected = Boolean(order.pickupVerification?.rejectedAt);
  const pickupBlocked = next === 'pickup' && (!pickupVerified || pickupRejected);
  const pickupDamageCount =
    order.pickupVerification?.damageProofCount ??
    (order.deliveryProofs || []).filter((p) => p.kind === 'pickup_damage').length;
  const qtyValidation = validatePickupQuantities(items, itemCounts);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Text style={styles.backText}>←</Text>
        </Pressable>
        <Text style={styles.topTitle}>{t('order.title')}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.xl, paddingBottom: 140 }}>
        <View style={styles.idRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.orderId}>{order.number}</Text>
            <Text style={styles.placed}>{formatPlacedAt(order.createdAt)}</Text>
          </View>
          <StatusBadge {...badge} />
        </View>

        {order.relatedOrders && order.relatedOrders.length > 1 ? (
          <Card style={styles.block}>
            <Text style={styles.blockTitle}>Related pharmacy orders</Text>
            {order.relatedOrders.map((related) => (
              <Pressable key={related.number} disabled={related.number === order.number}
                onPress={() => navigation.push('OrderDetail', { number: related.number })}>
                <Text style={styles.meta}>
                  {related.storeName} · {related.number} · {related.status.replace(/_/g, ' ')}
                </Text>
              </Pressable>
            ))}
          </Card>
        ) : null}

        {order.parcelCustody ? (
          <Card style={styles.block}>
            <Text style={styles.blockTitle}>Parcel custody</Text>
            <Text style={styles.meta}>Status · {order.parcelCustody.state.replace(/_/g, ' ')}</Text>
            <Text style={styles.meta}>Current custodian · {order.parcelCustody.currentRider?.name ?? 'Pharmacy / customer'}</Text>
            {order.parcelCustody.pickedUpAt ? <Text style={styles.meta}>Picked up · {formatProofWhen(order.parcelCustody.pickedUpAt)}</Text> : null}
            {order.parcelCustody.history.map(event => (
              <View key={event.id} style={{ paddingTop: 6 }}>
                <Text style={styles.meta}>{event.kind.replace(/_/g, ' ')} · {formatProofWhen(event.createdAt)}</Text>
                {event.reason ? <Text style={styles.meta}>{event.reason}</Text> : null}
              </View>
            ))}
          </Card>
        ) : null}

        <Card style={styles.block}>
          <Text style={styles.blockTitle}>{t('order.customer')}</Text>
          <Text style={styles.customerName}>{order.customerName || 'Customer'}</Text>
          <View style={styles.phoneRow}>
            <Text style={styles.meta}>{order.customerPhone || t('order.noPhone')}</Text>
            {order.customerPhone ? (
              <Pressable
                style={styles.callBtn}
                onPress={() => void Linking.openURL(`tel:${order.customerPhone}`)}
              >
                <Icon name="phone" size="sm" color={colors.primary} />
                <Text style={styles.callText}>{t('order.call')}</Text>
              </Pressable>
            ) : null}
          </View>
        </Card>

        <Card style={styles.block}>
          <Text style={styles.blockTitle}>{t('order.address')}</Text>
          <Text style={styles.meta}>{order.addressLine || '—'}</Text>
          {formatEtaLabel(order.deliveryDistanceKm) ? (
            <Text style={[styles.meta, { marginTop: 6, fontWeight: '700', color: colors.primary }]}>
              {t('nav.eta')} {formatEtaLabel(order.deliveryDistanceKm)}
            </Text>
          ) : null}
          <View style={styles.navRow}>
            <Pressable
              style={styles.navBtn}
              onPress={() =>
                void openGoogleMapsNavigation({ address: order.addressLine }).catch((err) =>
                  setError(err instanceof Error ? err.message : 'Could not open Maps'),
                )
              }
            >
              <Icon name="map-marked-alt" size="sm" color={colors.primary} />
              <Text style={styles.navBtnText}>{t('nav.maps')}</Text>
            </Pressable>
            <Pressable
              style={styles.navBtn}
              onPress={() =>
                void openWazeNavigation({ address: order.addressLine }).catch((err) =>
                  setError(err instanceof Error ? err.message : 'Could not open Waze'),
                )
              }
            >
              <Icon name="location-arrow" size="sm" color={colors.primary} />
              <Text style={styles.navBtnText}>{t('nav.waze')}</Text>
            </Pressable>
          </View>
          <Pressable
            style={styles.mapThumb}
            onPress={() => navigation.navigate('LiveTracking', { number: order.number })}
          >
            <Icon name="map" size="sm" color={colors.primary} />
            <Text style={styles.mapThumbText}>{t('order.liveTracking')}</Text>
          </Pressable>
        </Card>

        <Card style={styles.block}>
          <Text style={styles.blockTitle}>{t('order.summary')}</Text>
          {items.length ? (
            items.map((item) => (
              <View key={`${item.sku}-${item.name}`} style={styles.itemBlock}>
                <View style={styles.itemRow}>
                  <Text style={styles.itemName}>
                    {item.name} × {item.quantity}
                  </Text>
                  <Text style={styles.itemPrice}>{formatMoney(item.lineTotal)}</Text>
                </View>
                {item.sku ? <Text style={styles.meta}>SKU {item.sku}</Text> : null}
                {item.rackLocation ? (
                  <View style={styles.rackBox}>
                    <Text style={styles.rackLabel}>Pickup location</Text>
                    <Text style={styles.rackValue}>{item.rackLocation}</Text>
                  </View>
                ) : null}
              </View>
            ))
          ) : (
            <Text style={styles.meta}>
              Medicines ({order.itemCount ?? 0} items)
            </Text>
          )}
          {items.some((item) => item.rackLocation) ? null : next === 'pickup' ||
            order.status === 'preparing' ? (
            <Text style={[styles.meta, { marginTop: 8 }]}>
              Rack/shelf/bin instructions appear here when the pharmacy has set a real location on
              the product. Nothing is invented when missing.
            </Text>
          ) : null}
          {order.deliveryCharge != null ? (
            <View style={styles.itemRow}>
              <Text style={styles.meta}>Delivery Fee</Text>
              <Text style={styles.meta}>{formatMoney(order.deliveryCharge)}</Text>
            </View>
          ) : null}
          <View style={[styles.itemRow, { marginTop: 8 }]}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalValue}>{formatMoney(order.total)}</Text>
          </View>
          <View style={[styles.payBadge, isCod && styles.payCod]}>
            <Text style={styles.payText}>
              {t('order.payment')}: {isCod ? t('order.paymentCod') : order.paymentLabel}
              {order.paymentStatus ? ` · ${order.paymentStatus}` : ''}
            </Text>
          </View>
        </Card>

        <Card style={styles.block}>
          <PrimaryButton
            label={t('order.messageThread')}
            onPress={() => navigation.navigate('OrderChat', { number })}
          />
        </Card>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {next === 'pickup' ? (
          <Card style={styles.block}>
            <Text style={styles.blockTitle}>Pickup barcode / QR & package check</Text>
            {pickupRejected ? (
              <View style={[styles.payBadge, { backgroundColor: colors.warningSoft, marginTop: 0, marginBottom: 10 }]}>
                <Text style={[styles.payText, { color: colors.danger }]}>
                  Pickup rejected: {order.pickupVerification?.rejectionReason || 'Incorrect package'} — delivery blocked.
                </Text>
              </View>
            ) : null}
            <Text style={[styles.meta, { marginBottom: 8 }]}>
              Expected Package ID: {expectedPackageCode(order)}. Scan or enter the package QR, verify item quantities and condition, or reject an incorrect package.
            </Text>
            <TextInput
              style={styles.input}
              placeholder={`Package ID (${expectedPackageCode(order)})`}
              placeholderTextColor={colors.textMuted}
              autoCapitalize="characters"
              editable={!pickupRejected}
              value={packageId}
              onChangeText={(value) => {
                setPackageId(value);
                setPickupVerified(false);
              }}
            />
            {items.length > 0 ? (
              <View style={{ marginBottom: 10 }}>
                <Text style={[styles.meta, { fontWeight: '700', marginBottom: 6 }]}>
                  Item quantity check ({qtyValidation.ok ? 'Quantity verified' : 'Mismatch detected'})
                </Text>
                {items.map((item) => {
                  const key = item.sku || item.productId || item.name;
                  const actual = itemCounts[key] ?? 0;
                  return (
                    <View key={key} style={styles.qtyRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.itemName}>{item.name}</Text>
                        <Text style={styles.meta}>Expected: {item.quantity}</Text>
                      </View>
                      <View style={styles.qtyControls}>
                        <Pressable
                          style={styles.qtyBtn}
                          disabled={pickupRejected}
                          onPress={() =>
                            setItemCounts((prev) => ({
                              ...prev,
                              [key]: Math.max(0, (prev[key] ?? item.quantity) - 1),
                            }))
                          }
                        >
                          <Text style={styles.qtyBtnText}>−</Text>
                        </Pressable>
                        <Text style={styles.qtyValue}>{actual}</Text>
                        <Pressable
                          style={styles.qtyBtn}
                          disabled={pickupRejected}
                          onPress={() =>
                            setItemCounts((prev) => ({
                              ...prev,
                              [key]: (prev[key] ?? item.quantity) + 1,
                            }))
                          }
                        >
                          <Text style={styles.qtyBtnText}>+</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
                {!qtyValidation.ok ? (
                  <Text style={[styles.meta, { color: colors.danger, marginTop: 4 }]}>
                    {qtyValidation.reason}
                  </Text>
                ) : null}
              </View>
            ) : null}
            <Text style={[styles.meta, { fontWeight: '700', marginBottom: 6 }]}>
              Package condition
            </Text>
            <View style={styles.exceptionRow}>
              {(['intact', 'damaged'] as const).map((cond) => (
                <Pressable
                  key={cond}
                  disabled={pickupRejected}
                  style={[
                    styles.exceptionChip,
                    packageCondition === cond && {
                      borderColor: cond === 'damaged' ? colors.danger : colors.primary,
                      backgroundColor: cond === 'damaged' ? colors.warningSoft : colors.primarySoft,
                    },
                  ]}
                  onPress={() => setPackageCondition(cond)}
                >
                  <Text
                    style={[
                      styles.exceptionChipText,
                      packageCondition === cond && {
                        color: cond === 'damaged' ? colors.danger : colors.primary,
                      },
                    ]}
                  >
                    {cond === 'intact' ? 'Intact' : 'Damaged'}
                  </Text>
                </Pressable>
              ))}
            </View>
            {packageCondition === 'damaged' ? (
              <View style={{ marginBottom: 10 }}>
                <PrimaryButton
                  label={
                    proofBusy
                      ? t('common.loading')
                      : `Capture damaged package photo (${pickupDamageCount})`
                  }
                  disabled={acting || proofBusy || pickupRejected}
                  style={{ backgroundColor: colors.warning }}
                  onPress={() => {
                    void (async () => {
                      const result = await launchCamera({
                        mediaType: 'photo',
                        cameraType: 'back',
                        quality: 0.8,
                        includeBase64: false,
                        saveToPhotos: false,
                      });
                      if (result.didCancel) return;
                      if (result.errorCode) {
                        setError(result.errorMessage || 'Could not open camera');
                        return;
                      }
                      const asset = result.assets?.[0];
                      if (asset) {
                        try {
                          await uploadProofAsset(asset, 'pickup_damage');
                        } catch {
                          /* error handled in uploadProofAsset */
                        }
                      }
                    })();
                  }}
                />
              </View>
            ) : null}
            <PrimaryButton
              label="Scan with camera"
              disabled={acting || pickupScanBusy || pickupRejected}
              onPress={() => setShowPickupScanner(true)}
              style={{ marginBottom: 10 }}
            />
            <TextInput
              style={styles.input}
              placeholder={`Order ${order.number} or item barcode/SKU`}
              placeholderTextColor={colors.textMuted}
              autoCapitalize="characters"
              editable={!pickupRejected}
              value={pickupCode}
              onChangeText={(value) => {
                setPickupCode(value);
                setPickupVerified(false);
                setPickupVerifyMsg('');
              }}
            />
            <PrimaryButton
              label="Verify for this order"
              disabled={!pickupCode.trim() || acting || pickupScanBusy || pickupRejected}
              loading={pickupScanBusy && !showPickupScanner}
              onPress={() => {
                void submitPickupVerify(pickupCode);
              }}
            />
            {!pickupRejected ? (
              <View style={{ marginTop: 10 }}>
                <PrimaryButton
                  label={pickupRejectOpen ? 'Cancel package rejection' : 'Reject incorrect package'}
                  style={{ backgroundColor: colors.danger }}
                  disabled={acting || pickupRejectBusy}
                  onPress={() => setPickupRejectOpen((prev) => !prev)}
                />
                {pickupRejectOpen ? (
                  <View style={{ marginTop: 8 }}>
                    <TextInput
                      style={styles.input}
                      placeholder="Mandatory rejection reason (e.g. wrong package / damaged seal)"
                      placeholderTextColor={colors.textMuted}
                      value={pickupRejectReason}
                      onChangeText={setPickupRejectReason}
                    />
                    <PrimaryButton
                      label={pickupRejectBusy ? t('common.loading') : 'Confirm package rejection'}
                      style={{ backgroundColor: colors.danger }}
                      disabled={pickupRejectBusy || pickupRejectReason.trim().length < 3}
                      onPress={() => void runRejectPickup()}
                    />
                  </View>
                ) : null}
              </View>
            ) : null}
            {pickupVerifyMsg ? (
              <Text
                style={[
                  styles.meta,
                  { marginTop: 8, color: pickupVerified ? colors.primary : colors.danger },
                ]}
              >
                {pickupVerifyMsg}
              </Text>
            ) : null}
            <Text style={[styles.meta, { marginTop: 8 }]}>
              Server verifies this assigned order only. Unrelated barcodes are rejected.
            </Text>
          </Card>
        ) : null}

        <PickupBarcodeScanner
          visible={showPickupScanner}
          colors={colors}
          busy={pickupScanBusy}
          onClose={() => {
            if (!pickupScanBusy) setShowPickupScanner(false);
          }}
          onScanned={(value) => {
            void submitPickupVerify(value, { fromScanner: true });
          }}
        />

        {next === 'confirm' ? (
          <>
            <TextInput
              style={styles.input}
              placeholder={t('order.rejectReason')}
              placeholderTextColor={colors.textMuted}
              value={rejectReason}
              onChangeText={setRejectReason}
            />
            <PrimaryButton
              label={t('order.decline')}
              style={{ backgroundColor: colors.danger, marginBottom: 10 }}
              disabled={acting}
              onPress={() => void runReject()}
            />
          </>
        ) : null}

        {next === 'deliver' && isCod ? (
          <>
            <TextInput
              style={styles.input}
              placeholder={`COD amount (expected ${formatMoney(order.cod?.expectedAmount ?? order.total)})`}
              placeholderTextColor={colors.textMuted}
              keyboardType="decimal-pad"
              value={codAmount}
              onChangeText={setCodAmount}
            />
            <TextInput
              style={styles.input}
              placeholder={t('order.codNote')}
              placeholderTextColor={colors.textMuted}
              value={codNote}
              onChangeText={setCodNote}
            />
          </>
        ) : null}

        {order.status === 'preparing' || order.status === 'out_for_delivery' ||
        order.status === 'delivered' || (order.deliveryProofs?.length ?? 0) > 0 ? (
          <PodVerificationPanel
            order={order} photo={pendingPhoto} busy={proofBusy} acting={acting}
            error={podError} failure={podFailure} message={[proofMessage, otpHint].filter(Boolean).join('\n')} otpCode={otpCode} otpCooldown={otpCooldownSec}
            preview={previewId && previewUri ? { id: previewId, uri: previewUri } : null}
            previewBusy={previewBusyId} previewError={previewError}
            onPhoto={runPickProof}
            onDiscardPhoto={() => { setPendingPhoto(null); setPodError(''); setPodFailure(null); }}
            onUploadPhoto={() => {
              if (!pendingPhoto || proofInFlight.current) return;
              void uploadProofAsset(pendingPhoto).then(() => setPendingPhoto(null)).catch(() => undefined);
            }}
            onSignature={() => { setPodError(''); setPodFailure(null); setSignatureUploadError(''); setSignaturePadOpen(true); }}
            onPreview={openPodPreview}
            onClosePreview={() => { setPreviewUri(null); setPreviewId(null); setPreviewError(''); }}
            onOtpCode={value => { setOtpCode(value); if (podFailure === 'otp') { setPodError(''); setPodFailure(null); } }}
            onSendOtp={() => void runRequestOtp(order.deliveryVerification?.emailStatus === 'sent')}
            onArrived={() => void runArrivedOtp()}
            onVerifyOtp={() => void runVerifyOtp()}
            onRefreshLocation={async () => {
              await pingRiderGpsNow(true);
              const latest = await loadRiderOrder(number);
              setOrder(withNextAction(latest));
            }}
          />
        ) : null}
        {order.status === 'out_for_delivery' || order.status === 'preparing' ? (
          <Card style={styles.block}>
            <Text style={styles.blockTitle}>{t('order.exceptionTitle')}</Text>
            <Text style={[styles.meta, { marginBottom: 8 }]}>
              {t('order.exceptionHint')}
            </Text>
            <View style={styles.exceptionRow}>
              {EXCEPTION_OPTIONS.map((opt) => (
                <Pressable
                  key={opt.value}
                  style={[
                    styles.exceptionChip,
                    exceptionReason === opt.value && styles.exceptionChipActive,
                  ]}
                  onPress={() => setExceptionReason(opt.value)}
                >
                  <Text
                    style={[
                      styles.exceptionChipText,
                      exceptionReason === opt.value && styles.exceptionChipTextActive,
                    ]}
                  >
                    {t(opt.labelKey)}
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              style={styles.input}
              placeholder={t('order.exceptionNote')}
              placeholderTextColor={colors.textMuted}
              value={exceptionNote}
              onChangeText={setExceptionNote}
            />
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
              <PrimaryButton
                label={exceptionPhoto ? 'Retake issue photo' : 'Attach issue photo (optional)'}
                style={{ flex: 1, backgroundColor: colors.primarySoft }}
                disabled={acting}
                onPress={() => void attachExceptionPhoto()}
              />
              {exceptionPhoto ? (
                <PrimaryButton
                  label="Clear"
                  style={{ backgroundColor: colors.danger }}
                  disabled={acting}
                  onPress={() => setExceptionPhoto(null)}
                />
              ) : null}
            </View>
            {exceptionPhoto ? (
              <Text style={[styles.meta, { marginBottom: 8, color: colors.badgeDelivered }]}>
                Photo attached ({exceptionPhoto.fileName || 'exception-evidence.jpg'}) · GPS will be included
              </Text>
            ) : null}
            <PrimaryButton
              label={acting ? t('order.working') : t('order.exceptionSubmit')}
              style={{ backgroundColor: colors.warning }}
              disabled={acting}
              onPress={() => void runException()}
            />
            <PrimaryButton
              label={proofBusy || acting ? t('common.loading') : 'Mark delivery failed + evidence'}
              style={{ backgroundColor: colors.danger, marginTop: 8 }}
              disabled={acting || proofBusy}
              onPress={() => {
                Alert.alert(
                  'Failed delivery',
                  'This closes the order as delivery_failed and requires a photo. Continue?',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Continue',
                      style: 'destructive',
                      onPress: () => {
                        void (async () => {
                          const result = await launchCamera({
                            mediaType: 'photo',
                            cameraType: 'back',
                            quality: 0.8,
                            includeBase64: false,
                            saveToPhotos: false,
                          });
                          if (result.didCancel) return;
                          if (result.errorCode) {
                            setError(result.errorMessage || 'Could not open camera');
                            return;
                          }
                          const asset = result.assets?.[0];
                          if (!asset?.uri) {
                            setError('Could not read evidence photo');
                            return;
                          }
                          setProofBusy(true);
                          setError('');
                          try {
                            await pingRiderGpsNow(true);
                            const snap = getGpsSnapshot();
                            const failed = await failDelivery(number, {
                              reason: exceptionReason,
                              note: exceptionNote.trim() || undefined,
                              photo: {
                                uri: asset.uri,
                                type: asset.type || 'image/jpeg',
                                fileName: asset.fileName || 'failed-delivery.jpg',
                              },
                              lat: snap.latitude,
                              lng: snap.longitude,
                            });
                            setOrder(withNextAction(failed.order));
                            setProofMessage('Delivery marked failed with evidence.');
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Failed delivery rejected');
                          } finally {
                            setProofBusy(false);
                          }
                        })();
                      },
                    },
                  ],
                );
              }}
            />
          </Card>
        ) : null}

        {order.status === 'delivery_failed' || order.status === 'returned_to_pharmacy' ? (
          <Card style={styles.block}>
            <Text style={styles.blockTitle}>Return to Pharmacy</Text>
            {order.deliveryVerification?.deliveryFailReason ? (
              <Text style={[styles.meta, { marginBottom: 6 }]}>
                Failure reason: {order.deliveryVerification.deliveryFailReason}
              </Text>
            ) : null}
            {order.status === 'returned_to_pharmacy' || order.deliveryVerification?.deliveryReturnedAt ? (
              <Text style={[styles.meta, { color: colors.badgeDelivered }]}>
                Confirmed returned to pharmacy
                {order.deliveryVerification?.deliveryReturnCondition
                  ? ` (${order.deliveryVerification.deliveryReturnCondition})`
                  : ''}
                .
              </Text>
            ) : order.deliveryVerification?.deliveryReturnInitiatedAt ? (
              <Text style={[styles.meta, { color: colors.warning }]}>
                Return initiated — hand over the package to pharmacy staff for receipt confirmation.
              </Text>
            ) : (
              <>
                <Text style={[styles.meta, { marginBottom: 8 }]}>
                  Return the undelivered package to the assigned pharmacy and notify staff.
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder="Optional return note (package condition, handover note)"
                  placeholderTextColor={colors.textMuted}
                  value={returnNote}
                  onChangeText={setReturnNote}
                />
                <PrimaryButton
                  label={returnBusy ? t('order.working') : 'Initiate return to pharmacy'}
                  style={{ backgroundColor: colors.primary }}
                  disabled={returnBusy}
                  onPress={() => void runInitiateReturn()}
                />
              </>
            )}
          </Card>
        ) : null}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        {next ? (
          <>
            <PrimaryButton
              label={
                acting
                  ? t('order.working')
                  : deliverBlocked
                    ? verification?.otpRequired && !verification.otpVerified
                      ? t('order.verifyToDeliver')
                      : t('order.proofToDeliver')
                    : pickupBlocked
                      ? 'Verify barcode to pickup'
                      : primaryActionLabel(next, t)
              }
              loading={acting}
              disabled={acting || proofBusy || deliverBlocked || pickupBlocked}
              style={{ flex: 1, marginBottom: 0 }}
              onPress={() => void runAction(next)}
            />
            {order.customerPhone ? (
              <Pressable
                style={styles.footerCall}
                onPress={() => void Linking.openURL(`tel:${order.customerPhone}`)}
              >
                <Icon name="phone" size="lg" color={colors.primary} />
              </Pressable>
            ) : null}
          </>
        ) : (
          <Text style={styles.meta}>{t('order.noActions')}</Text>
        )}
      </View>
      <SignaturePad
        visible={signaturePadOpen}
        busy={proofBusy}
        uploadError={signatureUploadError}
        onCancel={() => {
          if (!proofBusy) {
            setSignatureUploadError('');
            setSignaturePadOpen(false);
          }
        }}
        onConfirm={async (asset) => {
          setSignatureUploadError('');
          try {
            await uploadProofAsset(asset, 'signature');
            setSignaturePadOpen(false);
          } catch {
            // Error surfaced on pad + signatureUploadError; preview signature kept for retry.
          }
        }}
      />
    </View>
  );
}

function createStyles(colors: AppColors) {
  return StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backText: { fontSize: 18, color: colors.text },
  topTitle: { ...typography.title, fontSize: 18, color: colors.text },
  idRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: spacing.lg },
  orderId: { fontSize: 22, fontWeight: '800', color: colors.text },
  placed: { marginTop: 4, color: colors.textSecondary, fontSize: 12 },
  block: { marginBottom: spacing.md },
  blockTitle: { ...typography.label, marginBottom: 8, color: colors.textSecondary },
  customerName: { fontWeight: '800', fontSize: 16, color: colors.text },
  phoneRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  meta: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  progressRow: { marginBottom: 6, fontWeight: '600', color: colors.text },
  proofRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  proofPreview: {
    width: '100%',
    height: 220,
    borderRadius: radii.md,
    backgroundColor: '#F3F4F6',
    marginBottom: 8,
  },
  callBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.pill,
  },
  callText: { color: colors.primary, fontWeight: '700', fontSize: 12 },
  navRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  navBtn: {
    flexGrow: 1,
    minWidth: '45%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primarySoft,
    borderRadius: radii.md,
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  navBtnText: { color: colors.primaryDark, fontWeight: '800', fontSize: 13 },
  mapThumb: {
    marginTop: 12,
    height: 88,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  mapThumbText: { color: colors.primaryDark, fontWeight: '700' },
  itemBlock: { marginTop: 8, gap: 2 },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  rackBox: {
    marginTop: 4,
    backgroundColor: colors.primarySoft,
    borderRadius: radii.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  rackLabel: { fontSize: 11, fontWeight: '700', color: colors.primary, textTransform: 'uppercase' },
  rackValue: { marginTop: 2, fontWeight: '700', color: colors.text },
  itemName: { flex: 1, color: colors.text, fontWeight: '600', paddingRight: 8 },
  itemPrice: { color: colors.text, fontWeight: '700' },
  totalLabel: { fontWeight: '800', color: colors.text },
  totalValue: { fontWeight: '800', color: colors.text, fontSize: 16 },
  payBadge: {
    marginTop: 12,
    backgroundColor: colors.primarySoft,
    borderRadius: radii.sm,
    padding: 10,
  },
  payCod: { backgroundColor: colors.warningSoft },
  payText: { fontWeight: '700', color: colors.text, fontSize: 12 },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 10,
    color: colors.text,
  },
  error: { color: colors.danger, marginBottom: 10, fontWeight: '600' },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: spacing.xl,
    paddingTop: 12,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    alignItems: 'center',
  },
  footerCall: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionStack: {
    gap: 10,
    marginTop: 4,
  },
  actionHint: {
    marginTop: 4,
    marginBottom: 2,
  },
  exceptionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 12,
  },
  exceptionChip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  exceptionChipActive: {
    borderColor: colors.warning,
    backgroundColor: colors.warningSoft,
  },
  exceptionChipText: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '600',
    lineHeight: 16,
  },
  exceptionChipTextActive: {
    color: colors.warning,
  },
  qtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  qtyControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  qtyBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyBtnText: { fontSize: 16, fontWeight: '700', color: colors.text },
  qtyValue: { minWidth: 22, textAlign: 'center', fontWeight: '800', color: colors.text },
});
}
