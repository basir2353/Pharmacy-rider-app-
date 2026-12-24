import React from 'react';
import { Alert, TextInput } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { OrderDetailScreen } from '../src/screens/OrderDetailScreen';
import { loadRiderOrder, verifyDeliveryOtp, uploadDeliveryProof } from '../src/lib/api';
import { launchCamera } from 'react-native-image-picker';
import type { RiderOrder } from '../src/types';

jest.mock('@react-navigation/native', () => ({ useFocusEffect: (effect: React.EffectCallback) => require('react').useEffect(effect, [effect]) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('../src/context/ThemeContext', () => ({ useTheme: () => ({ colors: require('../src/theme').lightColors }) }));
jest.mock('../src/context/I18nContext', () => ({ useI18n: () => mockI18n }));
jest.mock('../src/components/Icon', () => ({ Icon: () => null }));
jest.mock('../src/components/PickupBarcodeScanner', () => ({ PickupBarcodeScanner: () => null }));
jest.mock('../src/components/SignaturePad', () => ({ SignaturePad: () => null }));
jest.mock('react-native-image-picker', () => ({ launchCamera: jest.fn(), launchImageLibrary: jest.fn() }));
jest.mock('../src/lib/riderGps', () => ({
  getGpsSnapshot: () => ({ status: 'idle', message: 'GPS idle', latitude: null, longitude: null }),
  subscribeGps: () => () => {}, pingRiderGpsNow: jest.fn(async () => {}),
}));
jest.mock('../src/lib/api', () => ({
  loadRiderOrder: jest.fn(), verifyDeliveryOtp: jest.fn(), uploadDeliveryProof: jest.fn(),
  downloadDeliveryProof: jest.fn(async () => 'data:image/png;base64,YWJj'), isTransportFailure: (err: Error) => err.message === 'Network request failed',
}));
const mockI18n = { t: (key: string) => key };
const order = { id: 'id', number: 'ORDER-1', status: 'out_for_delivery', nextAction: 'deliver',
  deliveryType: 'express', paymentLabel: 'Online', total: 100, addressLine: 'Delivery address', items: [],
  deliveryProofs: [], deliveryVerification: { otpRequired: true, otpVerified: false, otpPending: true,
    otpVerifiedAt: null, proofRequired: true, proofCount: 0, signatureRequired: true, gpsRequired: true,
    gpsVerified: false, deliveredAt: null } } as RiderOrder;

it('stages a camera photo, uploads once and shows OTP errors until the server verifies', async () => {
  jest.mocked(loadRiderOrder).mockResolvedValue(order);
  jest.mocked(launchCamera).mockResolvedValue({ assets: [{ uri: 'file:///photo.jpg', type: 'image/jpeg' }] });
  jest.mocked(uploadDeliveryProof).mockResolvedValue({ order: { ...order, deliveryProofs: [{ id: 'p', kind: 'photo', createdAt: '2026-01-01' }] },
    proof: { id: 'p', createdAt: '2026-01-01' } });
  jest.mocked(verifyDeliveryOtp).mockRejectedValueOnce(Object.assign(new Error('Incorrect OTP'), { code: 'OTP_INVALID' }))
    .mockResolvedValueOnce({ verified: true, verifiedAt: '2026-01-01', order: { ...order, deliveryVerification: { ...order.deliveryVerification!, otpVerified: true } } });
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => buttons?.find(b => b.text === 'Camera')?.onPress?.());
  let tree!: TestRenderer.ReactTestRenderer;
  const props = { route: { params: { number: order.number } }, navigation: { goBack: jest.fn(), navigate: jest.fn(), push: jest.fn() } };
  const action = (label: string) => tree.root.findAll(node => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function').at(-1)!;
  try {
    await act(async () => { tree = TestRenderer.create(<OrderDetailScreen {...props as unknown as React.ComponentProps<typeof OrderDetailScreen>} />); });
    await act(async () => action('Capture delivery photo').props.onPress());
    expect(uploadDeliveryProof).not.toHaveBeenCalled();
    expect(tree.root.findByProps({ accessibilityLabel: 'Captured delivery photo' })).toBeTruthy();
    await act(async () => { action('Upload photo').props.onPress(); action('Upload photo').props.onPress(); });
    expect(uploadDeliveryProof).toHaveBeenCalledTimes(1);
    const input = tree.root.findAllByType(TextInput).find(node => node.props.accessibilityLabel === 'Delivery OTP')!;
    await act(async () => input.props.onChangeText('123456'));
    await act(async () => action('Verify OTP').props.onPress());
    expect(tree.root.findAll(node => node.props.children === 'Incorrect OTP').length).toBeGreaterThan(0);
    await act(async () => { action('Verify OTP').props.onPress(); action('Verify OTP').props.onPress(); });
    expect(verifyDeliveryOtp).toHaveBeenCalledTimes(2);
    expect(tree.root.findAll(node => node.props.children === 'Customer OTP verified by the server.').length).toBeGreaterThan(0);
  } finally {
    if (tree) await act(async () => tree.unmount());
    alert.mockRestore();
  }
}, 30000);
