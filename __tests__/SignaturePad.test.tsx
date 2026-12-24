import React from 'react';
import { Image, Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { SignaturePad } from '../src/components/SignaturePad';
import { PrimaryButton } from '../src/components/ui';

jest.mock('react-native-webview', () => ({ WebView: (props: object) => require('react').createElement('WebView', props) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('../src/context/ThemeContext', () => ({ useTheme: () => ({ colors: require('../src/theme').lightColors }) }));
jest.mock('../src/components/Icon', () => ({ Icon: () => null }));

it('rejects empty signatures, previews the capture and prevents duplicate submission', async () => {
  let finish!: () => void;
  const onConfirm = jest.fn(() => new Promise<void>(resolve => { finish = resolve; }));
  const props = { visible: true, onCancel: jest.fn(), onConfirm };
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => { tree = TestRenderer.create(<SignaturePad {...props} />); });
  const message = (data: object) => tree.root.findAll(node => typeof node.props.onMessage === 'function').at(-1)!
    .props.onMessage({ nativeEvent: { data: JSON.stringify(data) } });
  await act(async () => message({ type: 'empty' }));
  expect(tree.root.findAllByType(Text).some(node => String(node.props.children).includes('Signature is empty'))).toBe(true);
  const uri = 'data:image/png;base64,YWJj';
  await act(async () => message({ type: 'signature', dataUrl: uri }));
  expect(tree.root.findByType(Image).props.source.uri).toBe(uri);
  const button = tree.root.findAllByType(PrimaryButton).find(node => node.props.label === 'Use this signature')!;
  await act(async () => { button.props.onPress(); button.props.onPress(); });
  expect(onConfirm).toHaveBeenCalledTimes(1);
  expect(onConfirm).toHaveBeenCalledWith({ uri, type: 'image/png', fileName: 'customer-signature.png' });
  await act(async () => finish());
  await act(async () => tree.update(<SignaturePad {...props} uploadError="Upload failed" />));
  expect(tree.root.findByType(Image).props.source.uri).toBe(uri);
  await act(async () => tree.update(<SignaturePad {...props} visible={false} />));
  await act(async () => tree.update(<SignaturePad {...props} />));
  expect(tree.root.findAllByType(Image)).toHaveLength(0);
  await act(async () => tree.unmount());
});
