import React from 'react';
import { Alert } from 'react-native';
import { act, create, ReactTestRenderer } from 'react-test-renderer';

import { ShiftScreen } from '../src/screens/ShiftScreen';
import {
  endRiderShift,
  loadRiderDashboard,
  loadRiderShiftHistory,
  loadRiderShiftHours,
  loadRiderShiftStatus,
} from '../src/lib/api';

jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => true,
  useFocusEffect: (effect: React.EffectCallback) => {
    const ReactModule = require('react') as typeof React;
    ReactModule.useEffect(effect, [effect]);
  },
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../src/components/ui', () => ({ PrimaryButton: () => null }));
jest.mock('../src/context/ThemeContext', () => ({
  useTheme: () => ({ colors: {} }),
}));
jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ refreshProfile: () => Promise.resolve() }),
}));
jest.mock('../src/lib/api', () => ({
  endRiderBreak: jest.fn(),
  endRiderShift: jest.fn(),
  loadRiderDashboard: jest.fn(),
  loadRiderShiftHistory: jest.fn(),
  loadRiderShiftHours: jest.fn(),
  loadRiderShiftStatus: jest.fn(),
  startRiderBreak: jest.fn(),
  startRiderShift: jest.fn(),
}));

describe('ShiftScreen', () => {
  let screen: ReactTestRenderer | undefined;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(loadRiderShiftHistory).mockResolvedValue([]);
    jest.mocked(loadRiderShiftHours).mockRejectedValue(new Error('Hours unavailable'));
  });

  afterEach(async () => {
    if (screen) {
      await act(async () => screen?.unmount());
      screen = undefined;
    }
    jest.restoreAllMocks();
  });

  it('offers a retry when shift status fails and recovers on retry', async () => {
    jest.mocked(loadRiderShiftStatus)
      .mockRejectedValueOnce(new Error('Status unavailable'))
      .mockResolvedValue({ current: null, upcoming: [] } as Awaited<ReturnType<typeof loadRiderShiftStatus>>);
    await act(async () => { screen = create(<ShiftScreen />); });
    const retry = screen!.root.findByProps({ label: 'Retry shift status' });
    await act(async () => { retry.props.onPress(); });
    expect(screen!.root.findByProps({ label: 'Start shift' })).toBeTruthy();
    expect(loadRiderShiftStatus).toHaveBeenCalledTimes(2);
  }, 20000);

  it('offers a retry for partially loaded shift information', async () => {
    jest.mocked(loadRiderShiftStatus).mockResolvedValue({ current: null, upcoming: [] });
    jest.mocked(loadRiderShiftHours)
      .mockRejectedValueOnce(new Error('Hours unavailable'))
      .mockResolvedValueOnce({
        timezone: 'Asia/Karachi', from: '', to: '', days: [],
        today: { date: '', workedMs: 0, breakMs: 0, shiftCount: 0 },
        totals: { workedMs: 0, breakMs: 0, shiftCount: 0 },
      });
    await act(async () => { screen = create(<ShiftScreen />); });
    const retry = screen!.root.findByProps({ label: 'Retry shift information' });
    await act(async () => { retry.props.onPress(); });
    expect(screen!.root.findAllByProps({ label: 'Retry shift information' })).toHaveLength(0);
    expect(screen!.root.findByProps({ label: 'Start shift' })).toBeTruthy();
  });

  it('warns about active deliveries before ending a shift', async () => {
    jest.mocked(loadRiderShiftStatus).mockResolvedValue({
      current: {
        id: 'shift-example', status: 'active', onBreak: false, startedAt: new Date().toISOString(),
        endedAt: null, breakStartedAt: null, totalBreakMs: 0, workedMs: 0, schedule: null,
      },
      upcoming: [],
    });
    jest.mocked(loadRiderDashboard).mockResolvedValue({
      online: true, active: true, approvalStatus: 'approved', unreadNotifications: 0,
      today: { deliveredCount: 0, pendingCount: 1, associatedDeliveryFees: 0, orderValueCompleted: 0 },
      month: { deliveredCount: 0, associatedDeliveryFees: 0 }, lifetime: { deliveredCount: 0 },
      cod: { heldAmount: 0, note: '' }, payoutRulesConfigured: false, recentActivity: [],
      activeOrders: [{ number: 'example', status: 'picked_up', customerName: 'Example', addressLine: '', total: 0, createdAt: new Date().toISOString() }],
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await act(async () => { screen = create(<ShiftScreen />); });
    await act(async () => { screen!.root.findByProps({ label: 'End shift' }).props.onPress(); });
    expect(alert).toHaveBeenCalledWith('End shift', expect.stringContaining('1 active delivery'), expect.any(Array), expect.any(Object));
    expect(endRiderShift).not.toHaveBeenCalled();
    await act(async () => { screen!.root.findByProps({ label: 'End shift' }).props.onPress(); });
    expect(alert).toHaveBeenCalledTimes(1);
  });
});
