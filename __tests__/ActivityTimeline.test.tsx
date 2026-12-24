import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { ActivityScreen } from '../src/screens/RiderHubScreens';
import { loadCodSubmissions, loadRiderHistory, loadRiderNotifications, loadRiderShiftHistory } from '../src/lib/api';

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: React.EffectCallback) => require('react').useEffect(effect, []),
  useNavigation: () => mockNavigation,
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../src/context/ThemeContext', () => ({ useTheme: () => ({ colors: require('../src/theme').lightColors }) }));
jest.mock('../src/context/I18nContext', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
jest.mock('../src/components/Icon', () => ({ Icon: () => null }));
jest.mock('../src/lib/api', () => ({
  loadCodSubmissions: jest.fn(),
  loadRiderHistory: jest.fn(),
  loadRiderNotifications: jest.fn(),
  loadRiderShiftHistory: jest.fn(),
}));

const mockNavigation = { navigate: jest.fn() };
const date = new Date().toISOString();

describe('Activity timeline', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (loadRiderHistory as jest.Mock).mockResolvedValue([{ orderNumber: 'RX-TIMELINE', status: 'out_for_delivery', updatedAt: date }]);
    (loadRiderShiftHistory as jest.Mock).mockResolvedValue([{ id: 'shift-1', status: 'completed', startedAt: date, endedAt: date }]);
    (loadCodSubmissions as jest.Mock).mockResolvedValue([{ id: 'cash-1', reference: 'COD-42', status: 'pending', createdAt: date }]);
    (loadRiderNotifications as jest.Mock).mockResolvedValue({ unreadCount: 0, notifications: [{ id: 'notification-1', title: 'Offer update', body: 'Review delivery request', createdAt: date }] });
  });

  it('shows real event categories, completion summary, and keeps activity navigation', async () => {
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(<ActivityScreen />);
      await Promise.resolve();
    });
    const visible = tree.root.findAllByType(Text).map((node) => String(node.props.children)).join(' ');
    expect(visible).toContain('4 recent updates');
    expect(visible).toContain('RX-TIMELINE');
    expect(visible).toContain('COD-42');
    expect(visible).toContain('completed');
    const delivery = tree.root.findAll((node) => node.props.accessibilityRole === 'button' && String(node.props.accessibilityLabel).includes('RX-TIMELINE'))[0];
    expect(delivery).toBeTruthy();
    act(() => delivery?.props.onPress());
    expect(mockNavigation.navigate).toHaveBeenCalledWith('DeliveryHistory');
    await act(async () => tree.unmount());
  });
});
