import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { TextInput, TouchableOpacity } from 'react-native';
import ActivationScreen from '../src/screens/ActivationScreen';
import { client } from '../src/api/client';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: jest.fn() }),
}));

describe('ActivationScreen', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows handle conflict error and allows entering a new handle', async () => {
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'FUNDED',
      requiredAlgo: 1.5,
      address: 'TEST_ADDRESS',
      handle: null,
      passphrase: null,
    });

    const registerMock = jest
      .spyOn(client, 'registerKeypair')
      .mockRejectedValueOnce(new Error('Handle already in use'))
      .mockResolvedValueOnce();

    const onActivated = jest.fn();
    const onBlockchainError = jest.fn();

    jest.useFakeTimers();

    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(
        <ActivationScreen onActivated={onActivated} onBlockchainError={onBlockchainError} />
      );
    });

    await ReactTestRenderer.act(async () => {
      jest.runOnlyPendingTimers();
    });

    const handleInput = testRenderer!.root.findByType(TextInput);
    await ReactTestRenderer.act(async () => {
      handleInput.props.onChangeText('alice');
    });

    const registerButton = testRenderer!.root.findAllByType(TouchableOpacity)
      .find(node => node.props.onPress && node.props.disabled !== true && node.findAllByType(TextInput).length === 0);

    if (!registerButton) {
      throw new Error('Register button not found');
    }

    await ReactTestRenderer.act(async () => {
      await registerButton.props.onPress();
    });

    expect(testRenderer!.root.findByProps({ children: 'Handle already in use. Please choose a different handle.' })).toBeTruthy();
    expect(onActivated).not.toHaveBeenCalled();

    await ReactTestRenderer.act(async () => {
      handleInput.props.onChangeText('alice2');
    });

    expect(registerMock).toHaveBeenCalledWith('alice');
    expect(testRenderer!.root.findAllByProps({ children: 'Handle already in use. Please choose a different handle.' })).toHaveLength(0);

    await ReactTestRenderer.act(async () => {
      await registerButton.props.onPress();
    });

    expect(registerMock).toHaveBeenCalledWith('alice2');
    expect(onActivated).toHaveBeenCalledTimes(1);

    ReactTestRenderer.act(() => {
      testRenderer!.unmount();
    });

    jest.runOnlyPendingTimers();
  });
});