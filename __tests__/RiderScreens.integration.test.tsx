import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { loginRider } from '../src/lib/api';
import { HomeScreen } from '../src/screens/HomeScreen';
import { OrdersScreen } from '../src/screens/OrdersScreen';
import { OrderDetailScreen } from '../src/screens/OrderDetailScreen';
import { OrderChatScreen } from '../src/screens/OrderChatScreen';
import { ShiftScreen } from '../src/screens/ShiftScreen';
import { RouteOptimizeScreen } from '../src/screens/RouteOptimizeScreen';
import { EarningsScreen } from '../src/screens/EarningsScreen';
import { NotificationsScreen } from '../src/screens/NotificationsScreen';
import { PerformanceScreen } from '../src/screens/PerformanceScreen';
import { ProfileScreen } from '../src/screens/ProfileScreen';
import { ActivityScreen, MoreScreen } from '../src/screens/RiderHubScreens';
import { SignInScreen } from '../src/screens/SignInScreen';
import { CodCashScreen } from '../src/screens/CodCashScreen';

declare const process: { env: Record<string, string | undefined> };

jest.mock('../src/config/apiConfig', () => ({
  getApiCandidates: () => [require('process').env.HERA_RIDER_TEST_API_BASE || 'http://127.0.0.1:1'],
}));
jest.mock('react-native-keychain', () => ({ resetGenericPassword: async () => true }));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: React.EffectCallback) => require('react').useEffect(effect, [effect]),
  useIsFocused: () => true,
  useNavigation: () => mockNavigation,
  useRoute: () => ({ params: {} }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../src/context/ThemeContext', () => ({
  useTheme: () => ({ colors: require('../src/theme').lightColors, themeMode: 'light', setThemeMode: jest.fn(), isDark: false }),
}));
jest.mock('../src/context/I18nContext', () => ({
  useI18n: () => mockI18n,
}));
jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => mockAuth,
}));
jest.mock('../src/context/OnlineContext', () => ({
  useOnline: () => mockOnline,
}));
jest.mock('../src/components/Icon', () => ({ Icon: () => null }));
jest.mock('../src/components/PickupBarcodeScanner', () => ({ PickupBarcodeScanner: () => null }));
jest.mock('../src/components/SignaturePad', () => ({ SignaturePad: () => null }));
jest.mock('react-native-image-picker', () => ({ launchCamera: jest.fn(), launchImageLibrary: jest.fn() }));
jest.mock('../src/lib/riderGps', () => ({
  getGpsSnapshot: () => ({ status: 'idle', message: 'GPS idle', lastSentAt: null, activeOrderNumbers: [], latitude: null, longitude: null }),
  subscribeGps: () => () => {}, pingRiderGpsNow: jest.fn(),
}));
jest.mock('../src/lib/pushNotifications', () => ({ getPushSetupStatus: () => ({ configured: false, message: 'Unavailable in test' }) }));

const mockNavigation = { navigate: jest.fn(), goBack: jest.fn(), push: jest.fn(), replace: jest.fn() };
const mockI18n = { t: (key: string) => key, language: 'en', setLanguage: jest.fn() };
const mockAuth = { rider: { name: 'Integration rider' }, user: null, refreshProfile: jest.fn(async () => {}), signIn: jest.fn(), signOut: jest.fn() };
const mockOnline = { online: true, mode: 'online', setMode: jest.fn(), setOnline: jest.fn() };
const integration = process.env.HERA_RIDER_TEST_API_BASE ? it : it.skip;

integration('renders Rider screens using authenticated local API responses', async () => {
  const base = new URL(process.env.HERA_RIDER_TEST_API_BASE!);
  if (base.protocol !== 'http:' || base.hostname !== '127.0.0.1' || !base.port) throw new Error('Local API required');
  await loginRider(process.env.HERA_RIDER_TEST_SENDER_EMAIL!, process.env.HERA_RIDER_TEST_PASSWORD!, false);
  const number = process.env.HERA_RIDER_TEST_ORDER!;
  const originalFetch = globalThis.fetch;
  const calls: Array<{ path: string; status: number }> = [];
  globalThis.fetch = (async (...args: Parameters<typeof fetch>) => {
    const response = await originalFetch(...args);
    calls.push({ path: new URL(String(args[0])).pathname, status: response.status });
    return response;
  }) as typeof fetch;
  const props = { route: { params: { number } }, navigation: mockNavigation };
  const screens: Array<[string, React.ReactElement, string?]> = [
    ['SignIn', <SignInScreen {...props as unknown as React.ComponentProps<typeof SignInScreen>} />],
    ['Home', <HomeScreen />, '/rider/dashboard'],
    ['Orders', <OrdersScreen />, '/rider/orders'],
    ['OrderDetail', <OrderDetailScreen {...props as unknown as React.ComponentProps<typeof OrderDetailScreen>} />, '/rider/orders/' + number],
    ['Chat', <OrderChatScreen {...props as unknown as React.ComponentProps<typeof OrderChatScreen>} />, '/rider/orders/' + number + '/messages'],
    ['Shift', <ShiftScreen />, '/rider/shift'],
    ['Route', <RouteOptimizeScreen />, undefined],
    ['Earnings', <EarningsScreen />, '/rider/earnings'],
    ['Activity', <ActivityScreen />, '/rider/history'],
    ['Notifications', <NotificationsScreen />, '/rider/notifications'],
    ['Performance', <PerformanceScreen />, '/rider/analytics'],
    ['Profile', <ProfileScreen />],
    ['More', <MoreScreen />],
    ['COD', <CodCashScreen {...props as unknown as React.ComponentProps<typeof CodCashScreen>} />, '/rider/cod/wallet'],
  ];
  try {
    for (const [name, element, expectedPath] of screens) {
      const start = calls.length;
      let tree!: TestRenderer.ReactTestRenderer;
      await act(async () => { tree = TestRenderer.create(element); });
      try {
        const deadline = Date.now() + 15000;
        while (expectedPath && !calls.slice(start).some(call => call.path === expectedPath) && Date.now() < deadline) {
          await act(async () => { await new Promise<void>(resolve => setTimeout(resolve, 50)); });
        }
        if (expectedPath) {
          const call = calls.slice(start).find(entry => entry.path === expectedPath);
          expect({ screen: name, status: call?.status }).toEqual({ screen: name, status: 200 });
        }
        expect(tree.root.findAllByType(Text).length).toBeGreaterThan(0);
      } finally {
        await act(async () => tree.unmount());
      }
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
}, 180000);
