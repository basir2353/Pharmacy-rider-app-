import React from 'react';
import { Text, TextInput } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { PodVerificationPanel } from '../src/components/PodVerificationPanel';
import type { RiderOrder } from '../src/types';

jest.mock('../src/components/Icon', () => ({ Icon: () => null }));
jest.mock('../src/context/ThemeContext', () => ({ useTheme: () => ({ colors: require('../src/theme').lightColors }) }));
jest.mock('../src/lib/riderGps', () => ({
  getGpsSnapshot: () => mockGps,
  subscribeGps: (listener: (value: typeof mockGps) => void) => { listener(mockGps); return () => {}; },
  pingRiderGpsNow: jest.fn(async () => {}),
}));
jest.mock('../src/lib/api', () => ({ downloadDeliveryProof: jest.fn(async () => 'data:image/png;base64,YWJj') }));

let mockGps = { status: 'permission_denied', message: 'Location permission denied', latitude: null as number | null,
  longitude: null as number | null, accuracy: null as number | null };
const baseOrder = { number: 'ORDER-1', status: 'out_for_delivery', addressLine: 'Delivery address',
  deliveryVerification: { otpRequired: true, otpVerified: false, otpPending: true, otpVerifiedAt: null,
    proofRequired: true, proofCount: 0, signatureRequired: true, gpsRequired: true, gpsVerified: false, deliveredAt: null },
} as RiderOrder;
const callbacks = { onPhoto: jest.fn(), onUploadPhoto: jest.fn(), onDiscardPhoto: jest.fn(), onSignature: jest.fn(),
  onPreview: jest.fn(), onClosePreview: jest.fn(), onOtpCode: jest.fn(), onSendOtp: jest.fn(), onArrived: jest.fn(), onVerifyOtp: jest.fn(),
  onRefreshLocation: jest.fn(async () => {}) };
const defaults = { order: baseOrder, photo: null, busy: false, acting: false, error: '', failure: null,
  message: '', otpCode: '', otpCooldown: 0, preview: null, previewBusy: null, previewError: '', ...callbacks } as const;
function text(tree: TestRenderer.ReactTestRenderer) {
  return tree.root.findAllByType(Text).map(node => String(node.props.children)).join(' ');
}

it('shows real server verification states and denied location without inventing coordinates', async () => {
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => { tree = TestRenderer.create(<PodVerificationPanel {...defaults} />); });
  expect(text(tree)).toContain('Location permission denied');
  expect(text(tree)).toContain('Pending');
  expect(text(tree)).not.toContain('Verified');
  const verified = { ...baseOrder, deliveryVerification: { ...baseOrder.deliveryVerification!, otpVerified: true, gpsVerified: true } };
  await act(async () => tree.update(<PodVerificationPanel {...defaults} order={verified} />));
  expect(text(tree)).toContain('Verified');
  await act(async () => tree.unmount());
});

it('previews a captured photo and exposes upload and discard actions', async () => {
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => { tree = TestRenderer.create(<PodVerificationPanel {...defaults} photo={{ uri: 'file:///photo.jpg' }} />); });
  expect(tree.root.findByProps({ accessibilityLabel: 'Captured delivery photo' })).toBeTruthy();
  const upload = tree.root.findByProps({ accessibilityLabel: 'Upload photo' });
  await act(async () => upload.props.onPress());
  expect(callbacks.onUploadPhoto).toHaveBeenCalled();
  expect(tree.root.findByProps({ accessibilityLabel: 'Discard photo' })).toBeTruthy();
  await act(async () => tree.unmount());
});

it('filters OTP input and disables verification while busy or incomplete', async () => {
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => { tree = TestRenderer.create(<PodVerificationPanel {...defaults} />); });
  const input = tree.root.findByType(TextInput);
  await act(async () => input.props.onChangeText('12a34567'));
  expect(callbacks.onOtpCode).toHaveBeenCalledWith('123456');
  expect(tree.root.findByProps({ accessibilityLabel: 'Verify OTP' }).props.disabled).toBe(true);
  await act(async () => tree.update(<PodVerificationPanel {...defaults} otpCode="123456" acting />));
  expect(tree.root.findByProps({ accessibilityLabel: 'Verifying…' }).props.disabled).toBe(true);
  await act(async () => tree.update(<PodVerificationPanel {...defaults} failure="otp" error="OTP expired" />));
  expect(text(tree)).toContain('Failed');
  expect(text(tree)).toContain('OTP expired');
  await act(async () => tree.unmount());
});
