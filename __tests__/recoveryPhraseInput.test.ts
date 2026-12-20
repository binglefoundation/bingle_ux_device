import type { TextInputProps } from 'react-native';

// Issue #42: a recovery phrase must not reach the keyboard's suggestions, learning or
// autofill. On Android only the visible-password keyboard type stops Gboard suggesting.
const propsFor = (os: 'ios' | 'android'): TextInputProps => {
  let props: TextInputProps | undefined;
  jest.isolateModules(() => {
    const { Platform } = require('react-native');
    const originalOS = Platform.OS;
    Platform.OS = os;
    try {
      props =
        require('../src/components/recoveryPhraseInput').RECOVERY_PHRASE_INPUT_PROPS;
    } finally {
      Platform.OS = originalOS;
    }
  });
  if (props === undefined) {
    throw new Error('RECOVERY_PHRASE_INPUT_PROPS not loaded');
  }
  return props;
};

describe('RECOVERY_PHRASE_INPUT_PROPS', () => {
  it.each(['ios', 'android'] as const)(
    'turns off correction, spell check and autofill on %s',
    os => {
      const props = propsFor(os);
      expect(props.autoCorrect).toBe(false);
      expect(props.spellCheck).toBe(false);
      expect(props.autoCapitalize).toBe('none');
      expect(props.autoComplete).toBe('off');
      expect(props.importantForAutofill).toBe('no');
      expect(props.textContentType).toBe('none');
    },
  );

  it('uses the visible-password keyboard on Android, so it neither suggests nor learns', () => {
    expect(propsFor('android').keyboardType).toBe('visible-password');
  });

  it('keeps the default keyboard on iOS', () => {
    expect(propsFor('ios').keyboardType).toBe('default');
  });
});
