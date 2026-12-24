import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Alert, Text } from 'react-native';
import { PrimaryButton } from '../src/components/ui';
import { loginRider, loadParcelHandovers } from '../src/lib/api';
import { HandoversScreen } from '../src/screens/HandoversScreen';

declare const process: { env: Record<string, string | undefined> };

// The API host and native keychain are the only platform substitutions.
jest.mock('../src/config/apiConfig', () => ({
  getApiCandidates: () => [require('process').env.HERA_RIDER_TEST_API_BASE || 'http://127.0.0.1:1'],
}));
jest.mock('react-native-keychain', () => ({ resetGenericPassword: async () => true }));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback: () => void | (() => void)) => require('react').useEffect(callback, [callback]),
  useNavigation: () => ({ navigate: mockNavigate }),
}));
jest.mock('../src/context/ThemeContext', () => ({
  useTheme: () => ({ colors: { background: '#fff', text: '#111', textMuted: '#666', textSecondary: '#444', danger: '#c00', primary: '#06c', border: '#ddd' } }),
}));

const mockNavigate = jest.fn();
const integration = process.env.HERA_RIDER_TEST_API_BASE ? it : it.skip;

async function waitFor(check: () => boolean, stage: string) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (check()) return;
    await act(async () => { await new Promise<void>(resolve => setTimeout(() => resolve(), 50)); });
  }
  throw new Error('Timed out waiting for handover screen: ' + stage);
}

function button(tree: TestRenderer.ReactTestRenderer, label: string) {
  return tree.root.findAllByType(PrimaryButton).find(node => node.props.label === label);
}

async function press(tree: TestRenderer.ReactTestRenderer, label: string) {
  const target = button(tree, label);
  if (!target || target.props.disabled) throw new Error('Button unavailable: ' + label);
  await act(async () => { target.props.onPress(); });
}

async function selectText(tree: TestRenderer.ReactTestRenderer, value: string) {
  const targets = tree.root.findAllByType(Text)
    .filter(node => String(node.props.children).includes(value))
    .map(node => {
      let parent = node.parent;
      while (parent && typeof parent.props.onPress !== 'function') parent = parent.parent;
      return parent;
    });
  const target = targets.find(Boolean);
  if (!target) throw new Error('Selection unavailable');
  await act(async () => target?.props.onPress());
}

describe('HandoversScreen with the authenticated local API', () => {
  integration('requests, declines, cancels and accepts a parcel transfer', async () => {
    const base = new URL(process.env.HERA_RIDER_TEST_API_BASE!);
    if (base.protocol !== 'http:' || base.hostname !== '127.0.0.1' || !base.port) throw new Error('Local API required');
    const number = process.env.HERA_RIDER_TEST_ORDER!;
    const targetName = process.env.HERA_RIDER_TEST_RECEIVER_NAME!;
    const password = process.env.HERA_RIDER_TEST_PASSWORD!;
    const login = (email: string) => loginRider(email, password, false);
    const realFetch = globalThis.fetch;
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      const confirm = buttons?.find(item => item.text === 'Confirm' || item.text === 'Cancel request');
      confirm?.onPress?.();
    });
    let tree!: TestRenderer.ReactTestRenderer;
    const mount = async () => { await act(async () => { tree = TestRenderer.create(<HandoversScreen />); }); };
    const unmount = async () => { await act(async () => tree.unmount()); };
    const requestFromScreen = async () => {
      await waitFor(() => tree.root.findAllByType(Text).some(node => String(node.props.children).includes(number)), 'assigned parcel');
      await selectText(tree, number);
      await selectText(tree, targetName);
      const input = tree.root.findAll(node => node.props.placeholder === 'Transfer reason' && typeof node.props.onChangeText === 'function').at(-1);
      if (!input) throw new Error('Transfer reason field missing');
      await act(async () => input.props.onChangeText('Screen route change'));
      await press(tree, 'Confirm handover request');
      await waitFor(() => Boolean(button(tree, 'Cancel request')), 'outgoing request');
    };
    try {
      await login(process.env.HERA_RIDER_TEST_SENDER_EMAIL!);
      globalThis.fetch = (async () => { throw new Error('Network request failed'); }) as typeof fetch;
      await mount();
      await waitFor(() => tree.root.findAllByType(Text).some(node =>
        String(node.props.children).includes('could not be loaded')), 'offline error');
      globalThis.fetch = realFetch;
      await press(tree, 'Refresh handovers');
      await requestFromScreen();
      await unmount();
      await login(process.env.HERA_RIDER_TEST_RECEIVER_EMAIL!);
      await mount();
      await waitFor(() => Boolean(button(tree, 'Decline request')), 'incoming request');
      await press(tree, 'Decline request');
      await waitFor(() => !button(tree, 'Confirm receipt'), 'declined request');
      expect((await loadParcelHandovers()).some(row => row.status === 'rejected')).toBe(true);
      await unmount();
      await login(process.env.HERA_RIDER_TEST_SENDER_EMAIL!);
      await mount();
      await requestFromScreen();
      await press(tree, 'Cancel request');
      await waitFor(() => !button(tree, 'Cancel request'), 'cancelled request');
      expect((await loadParcelHandovers()).some(row => row.status === 'cancelled')).toBe(true);
      await unmount();
      await mount();
      // The server commits the request, but the response is lost in transit.
      globalThis.fetch = (async (...args: Parameters<typeof fetch>) => {
        const response = await realFetch(...args);
        if (String(args[0]).endsWith('/handover') && args[1]?.method === 'POST' && response.ok) {
          throw new Error('Network request failed');
        }
        return response;
      }) as typeof fetch;
      await requestFromScreen();
      globalThis.fetch = realFetch;
      await unmount();
      await login(process.env.HERA_RIDER_TEST_RECEIVER_EMAIL!);
      await mount();
      await waitFor(() => Boolean(button(tree, 'Confirm receipt')), 'incoming acceptance');
      await press(tree, 'Confirm receipt');
      await waitFor(() => mockNavigate.mock.calls.length > 0, 'navigation after acceptance');
      expect(mockNavigate).toHaveBeenCalledWith('OrderDetail', { number });
      expect((await loadParcelHandovers()).some(row => row.status === 'completed' && row.parcel.currentRider?.name === targetName)).toBe(true);
      await unmount();
    } finally {
      globalThis.fetch = realFetch;
      alert.mockRestore();
    }
  }, 120000);
});
