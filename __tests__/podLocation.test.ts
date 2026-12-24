import { PermissionsAndroid, Platform } from 'react-native';
import Geolocation from '@react-native-community/geolocation';
import { ensureLocationPermission, getCurrentPosition, classifyLocationError } from '../src/lib/location';

jest.mock('@react-native-community/geolocation', () => ({ getCurrentPosition: jest.fn() }));

it('reports Android permission denial without treating it as verification', async () => {
  const original = Object.getOwnPropertyDescriptor(Platform, 'OS');
  Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  const request = jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue(PermissionsAndroid.RESULTS.DENIED);
  try {
    await expect(ensureLocationPermission()).resolves.toBe(false);
    expect(Geolocation.getCurrentPosition).not.toHaveBeenCalled();
  } finally {
    request.mockRestore();
    if (original) Object.defineProperty(Platform, 'OS', original);
  }
});

it('returns device coordinates and accuracy and classifies unavailable GPS', async () => {
  jest.mocked(Geolocation.getCurrentPosition).mockImplementation(success => {
    success({ coords: { latitude: 24.9, longitude: 67.1, accuracy: 12 } } as Parameters<typeof success>[0]);
  });
  await expect(getCurrentPosition()).resolves.toEqual({ latitude: 24.9, longitude: 67.1, accuracy: 12 });
  expect(classifyLocationError(new Error('Location unavailable'))).toBe('unavailable');
});
