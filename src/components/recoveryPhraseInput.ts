// The keyboard settings for every input that takes a recovery phrase or a word of one (#42).
//
// A recovery phrase is the account's key, so the keyboard must not suggest, correct, learn
// or autofill it. On iOS the flags below are enough. On Android, Gboard and other keyboards
// still suggest words in a multi-line field with autocorrect off; the visible-password
// keyboard type turns off their suggestions and learning while keeping the text visible.
import { Platform, type TextInputProps } from 'react-native';

export const RECOVERY_PHRASE_INPUT_PROPS: Readonly<
  Pick<
    TextInputProps,
    | 'autoCapitalize'
    | 'autoCorrect'
    | 'spellCheck'
    | 'autoComplete'
    | 'textContentType'
    | 'importantForAutofill'
    | 'keyboardType'
  >
> = Object.freeze({
  autoCapitalize: 'none',
  autoCorrect: false,
  spellCheck: false,
  autoComplete: 'off',
  textContentType: 'none',
  importantForAutofill: 'no',
  keyboardType: Platform.OS === 'android' ? 'visible-password' : 'default',
});
