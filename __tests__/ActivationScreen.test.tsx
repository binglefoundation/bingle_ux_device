import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Linking, Text, TextInput, TouchableOpacity } from 'react-native';
import ActivationScreen, {
  RESTORE_FAILED_MESSAGE,
} from '../src/screens/ActivationScreen';
import { client, InvalidPassphraseError } from '../src/api/client';

const textContent = (node: ReactTestRenderer.ReactTestInstance): string => {
  const children = node.props.children;
  const parts = Array.isArray(children) ? children : [children];
  return parts.map(part => (part == null ? '' : String(part))).join('');
};

const findRegisterButton = (
  testRenderer: ReactTestRenderer.ReactTestRenderer,
) =>
  testRenderer.root
    .findAllByType(TouchableOpacity)
    .find(
      node =>
        node.props.onPress &&
        node.props.disabled !== true &&
        node.findAllByType(TextInput).length === 0,
    );

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: jest.fn() }),
}));

const PLAIN_ENTRY = {
  autoCorrect: false,
  spellCheck: false,
  autoComplete: 'off',
  textContentType: 'none',
};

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
      handle: undefined,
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
        <ActivationScreen
          fundingMode="selfFunded"
          onActivated={onActivated}
          onBlockchainError={onBlockchainError}
        />,
      );
    });

    await ReactTestRenderer.act(async () => {
      jest.runOnlyPendingTimers();
    });

    const handleInput = testRenderer!.root.findByType(TextInput);
    // A handle is one word: no autocorrect, spelling or suggestions (bingle_ux_rn#40).
    expect(handleInput.props).toMatchObject(PLAIN_ENTRY);
    await ReactTestRenderer.act(async () => {
      handleInput.props.onChangeText('alice');
    });

    const registerButton = testRenderer!.root
      .findAllByType(TouchableOpacity)
      .find(
        node =>
          node.props.onPress &&
          node.props.disabled !== true &&
          node.findAllByType(TextInput).length === 0,
      );

    if (!registerButton) {
      throw new Error('Register button not found');
    }

    await ReactTestRenderer.act(async () => {
      await registerButton.props.onPress();
    });

    expect(
      testRenderer!.root.findByProps({
        children: 'Handle already in use. Please choose a different handle.',
      }),
    ).toBeTruthy();
    expect(onActivated).not.toHaveBeenCalled();

    await ReactTestRenderer.act(async () => {
      handleInput.props.onChangeText('alice2');
    });

    expect(registerMock).toHaveBeenCalledWith('alice');
    expect(
      testRenderer!.root.findAllByProps({
        children: 'Handle already in use. Please choose a different handle.',
      }),
    ).toHaveLength(0);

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

  it('re-queries status after a failed register so the funding state is not stale', async () => {
    // The account is FUNDED until a register attempt fails; a subsequent status
    // query reflects the real (semi-funded) state.
    let registerAttempted = false;
    const statusMock = jest
      .spyOn(client, 'getKeypairStatus')
      .mockImplementation(async () =>
        registerAttempted
          ? {
              status: 'UNFUNDED',
              requiredAlgo: 0.5,
              address: 'TEST_ADDRESS',
              handle: undefined,
            }
          : {
              status: 'FUNDED',
              requiredAlgo: 1.5,
              address: 'TEST_ADDRESS',
              handle: undefined,
            },
      );

    jest.spyOn(client, 'registerKeypair').mockImplementation(async () => {
      registerAttempted = true;
      throw new Error('transient failure');
    });

    const onActivated = jest.fn();
    const onBlockchainError = jest.fn();

    jest.useFakeTimers();

    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(
        <ActivationScreen
          fundingMode="selfFunded"
          onActivated={onActivated}
          onBlockchainError={onBlockchainError}
        />,
      );
    });

    await ReactTestRenderer.act(async () => {
      jest.runOnlyPendingTimers();
    });

    // Starts on the FUNDED screen.
    const handleInput = testRenderer!.root.findByType(TextInput);
    await ReactTestRenderer.act(async () => {
      handleInput.props.onChangeText('alice');
    });

    const registerButton = findRegisterButton(testRenderer!);
    if (!registerButton) {
      throw new Error('Register button not found');
    }

    const callsBeforeRegister = statusMock.mock.calls.length;

    await ReactTestRenderer.act(async () => {
      await registerButton.props.onPress();
    });

    // The failed attempt triggered a fresh status query...
    expect(statusMock.mock.calls.length).toBeGreaterThan(callsBeforeRegister);
    expect(onActivated).not.toHaveBeenCalled();

    // ...and the screen now reflects the refreshed UNFUNDED / top-up state.
    const fundingText = testRenderer!.root
      .findAllByType(Text)
      .map(textContent)
      .find(text => text.includes('top up'));
    expect(fundingText).toBeTruthy();
    expect(fundingText).toContain('0.50');

    ReactTestRenderer.act(() => {
      testRenderer!.unmount();
    });

    jest.runOnlyPendingTimers();
  });

  it('uses the required top-up amount (not a flat 1.5) for the funding copy and URL', async () => {
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'UNFUNDED',
      requiredAlgo: 0.3,
      address: 'TEST_ADDRESS',
      handle: undefined,
    });

    const openUrlMock = jest
      .spyOn(Linking, 'openURL')
      .mockResolvedValue(true as any);

    const onActivated = jest.fn();
    const onBlockchainError = jest.fn();

    jest.useFakeTimers();

    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(
        <ActivationScreen
          fundingMode="selfFunded"
          onActivated={onActivated}
          onBlockchainError={onBlockchainError}
        />,
      );
    });

    await ReactTestRenderer.act(async () => {
      jest.runOnlyPendingTimers();
    });

    const fundingText = testRenderer!.root
      .findAllByType(Text)
      .map(textContent)
      .find(text => text.includes('top up'));
    expect(fundingText).toContain('0.30');
    expect(fundingText).not.toContain('1.5');

    const walletButton = testRenderer!.root
      .findAllByType(TouchableOpacity)
      .find(node =>
        node
          .findAllByType(Text)
          .some(t => t.props.children === 'Open in Algorand Wallet'),
      );
    if (!walletButton) {
      throw new Error('Wallet button not found');
    }

    await ReactTestRenderer.act(async () => {
      walletButton.props.onPress();
    });

    expect(openUrlMock).toHaveBeenCalledWith(
      'algorand://TEST_ADDRESS?amount=0.3',
    );

    ReactTestRenderer.act(() => {
      testRenderer!.unmount();
    });

    jest.runOnlyPendingTimers();
  });

  it('rounds the top-up UP to cents so paying the shown amount clears the requirement', async () => {
    // A sub-cent shortfall (0.7249) must not display as 0.72 — paying 0.72
    // would leave ~0.005 owing, which would then show as "top up 0.00 Algo".
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'UNFUNDED',
      requiredAlgo: 0.7249,
      address: 'TEST_ADDRESS',
      handle: undefined,
    });

    const openUrlMock = jest
      .spyOn(Linking, 'openURL')
      .mockResolvedValue(true as any);

    const onActivated = jest.fn();
    const onBlockchainError = jest.fn();

    jest.useFakeTimers();

    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(
        <ActivationScreen
          fundingMode="selfFunded"
          onActivated={onActivated}
          onBlockchainError={onBlockchainError}
        />,
      );
    });

    await ReactTestRenderer.act(async () => {
      jest.runOnlyPendingTimers();
    });

    const fundingText = testRenderer!.root
      .findAllByType(Text)
      .map(textContent)
      .find(text => text.includes('top up'));
    expect(fundingText).toContain('0.73');
    expect(fundingText).not.toContain('0.72');

    const walletButton = testRenderer!.root
      .findAllByType(TouchableOpacity)
      .find(node =>
        node
          .findAllByType(Text)
          .some(t => t.props.children === 'Open in Algorand Wallet'),
      );
    if (!walletButton) {
      throw new Error('Wallet button not found');
    }

    await ReactTestRenderer.act(async () => {
      walletButton.props.onPress();
    });

    expect(openUrlMock).toHaveBeenCalledWith(
      'algorand://TEST_ADDRESS?amount=0.73',
    );

    ReactTestRenderer.act(() => {
      testRenderer!.unmount();
    });

    jest.runOnlyPendingTimers();
  });

  it('does not tip an exact cent value up to the next cent', async () => {
    // 0.72 is exact at 2dp; float error must not push the request to 0.73.
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'UNFUNDED',
      requiredAlgo: 0.72,
      address: 'TEST_ADDRESS',
      handle: undefined,
    });

    const onActivated = jest.fn();
    const onBlockchainError = jest.fn();

    jest.useFakeTimers();

    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(
        <ActivationScreen
          fundingMode="selfFunded"
          onActivated={onActivated}
          onBlockchainError={onBlockchainError}
        />,
      );
    });

    await ReactTestRenderer.act(async () => {
      jest.runOnlyPendingTimers();
    });

    const fundingText = testRenderer!.root
      .findAllByType(Text)
      .map(textContent)
      .find(text => text.includes('top up'));
    expect(fundingText).toContain('0.72');

    ReactTestRenderer.act(() => {
      testRenderer!.unmount();
    });

    jest.runOnlyPendingTimers();
  });

  // Issue #86: restoring a correct phrase can fail for another reason, such as
  // storing the key. The screen must say restoring failed, not that the phrase
  // is wrong, and keep the phrase to try again.
  describe('when restoring fails', () => {
    const phrase = Array.from({ length: 25 }, (_, i) => `word${i + 1}`).join(
      ' ',
    );

    const restoreWith = async (failure: Error) => {
      jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
        status: 'None',
        requiredAlgo: 1.5,
        address: undefined,
        handle: undefined,
      });
      jest.spyOn(client, 'importKeypair').mockRejectedValueOnce(failure);
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      jest.useFakeTimers();

      let testRenderer: ReactTestRenderer.ReactTestRenderer;
      await ReactTestRenderer.act(async () => {
        testRenderer = ReactTestRenderer.create(
          <ActivationScreen
            fundingMode="prepaid"
            onActivated={jest.fn()}
            onBlockchainError={jest.fn()}
          />,
        );
      });
      await ReactTestRenderer.act(async () => {
        jest.runOnlyPendingTimers();
      });
      const root = testRenderer!.root;
      ReactTestRenderer.act(() => {
        root
          .findByProps({ testID: 'import-passphrase-toggle' })
          .props.onPress();
      });
      ReactTestRenderer.act(() => {
        root
          .findByProps({ testID: 'import-passphrase-input' })
          .props.onChangeText(phrase);
      });
      await ReactTestRenderer.act(async () => {
        await root
          .findByProps({ testID: 'import-passphrase-submit' })
          .props.onPress();
      });
      const texts = root.findAllByType(Text).map(textContent);
      const phraseKept = root.findByProps({
        testID: 'import-passphrase-input',
      }).props.value;
      ReactTestRenderer.act(() => {
        testRenderer!.unmount();
      });
      jest.runOnlyPendingTimers();
      return { texts, phraseKept };
    };

    it('says restoring failed, not that the phrase is wrong, and keeps the phrase', async () => {
      const { texts, phraseKept } = await restoreWith(
        new Error("couldn't store the imported key: keychain unavailable"),
      );

      expect(texts).toContain(RESTORE_FAILED_MESSAGE);
      expect(texts.join('\n')).not.toMatch(/not valid/);
      expect(phraseKept).toBe(phrase);
    });

    it('still says an invalid phrase is not valid', async () => {
      const { texts } = await restoreWith(
        new InvalidPassphraseError(
          'That recovery phrase is not valid — check the words and their order.',
        ),
      );

      expect(texts).toContain(
        'That recovery phrase is not valid — check the words and their order.',
      );
      expect(texts).not.toContain(RESTORE_FAILED_MESSAGE);
    });
  });
});
