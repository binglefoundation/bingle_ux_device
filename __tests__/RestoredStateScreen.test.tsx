// Opening a state file restored from a backup (issue bingle_ux_rn#142).
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Alert, AlertButton } from 'react-native';
import RestoredStateScreen from '../src/screens/RestoredStateScreen';
import { client, InvalidPassphraseError } from '../src/api/client';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

describe('RestoredStateScreen', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  const render = async () => {
    const onDone = jest.fn();
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <RestoredStateScreen onDone={onDone} />,
      );
    });
    return { renderer: renderer!, onDone };
  };

  const press = async (
    renderer: ReactTestRenderer.ReactTestRenderer,
    testID: string,
  ) => {
    await ReactTestRenderer.act(async () => {
      await renderer.root.findByProps({ testID }).props.onPress();
    });
  };

  it("shows why a phrase didn't open the messages, and stays", async () => {
    jest
      .spyOn(client, 'openStateWithRecoveryPhrase')
      .mockRejectedValue(
        new InvalidPassphraseError(
          "That recovery phrase doesn't open these messages. Check the words and their order.",
        ),
      );
    const { renderer, onDone } = await render();
    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: 'restored-state-input' })
        .props.onChangeText('wrong');
    });
    await press(renderer, 'restored-state-open');

    expect(
      renderer.root.findByProps({ testID: 'restored-state-error' }).props
        .children,
    ).toContain("doesn't open these messages");
    expect(onDone).not.toHaveBeenCalled();
  });

  it('starts without the messages only after confirming', async () => {
    const discard = jest
      .spyOn(client, 'discardStateFile')
      .mockResolvedValue(undefined);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { renderer, onDone } = await render();

    await press(renderer, 'restored-state-discard');
    expect(discard).not.toHaveBeenCalled();

    const buttons = alert.mock.calls[0][2] as AlertButton[];
    await ReactTestRenderer.act(async () => {
      await buttons.find(b => b.text === 'Delete and start')!.onPress!();
    });

    expect(discard).toHaveBeenCalled();
    expect(onDone).toHaveBeenCalled();
  });
});
