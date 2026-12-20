# Android manual checks

Continuous integration (CI) runs the jest tests but no Android build, and the engine's own Android end-to-end lane has no internet. These checks cover what only an app on an emulator or device shows: HTTPS to Algorand, the keyboard and the system bars. Run them before a PR that changes Android behaviour, layout or the `react-native-bingle-jsi` version leaves draft, and post the result (date, commit, emulator or device and Android version) on the PR.

## Setup

- JDK 17 and the Android SDK (see the README's Android section).
- Two Android Virtual Devices (AVDs) from Android Studio's Device Manager, both on Android 16 (API 36):
  - a phone with gesture navigation (for example a Pixel 6);
  - a tablet with three-button navigation, used in landscape.
- A real phone where you have one, in place of the phone AVD. An emulator has only stock Gboard and Pixel system bars, so it can't show how another maker's keyboard (Samsung's, with its toolbar) or navigation bar meets the composer and the Report field. Run the phone checks on the device before an Android release.
- A TestNet recovery phrase for an account that already holds a handle, for the import check. Never use the only copy of an account.

Two builds, one per AVD, both the generic flavour on TestNet in debug: `npm run run:android -- --testnet`. Metro must run from the same checkout. Only debug builds can reach Algorand until binglefoundation/bingle_rust#701 is fixed; a release build shows the blockchain connection error.

## Phone (gesture navigation)

1. **New account:** accept the Terms, generate a keypair, fund it from the TestNet dispenser and register a handle.
   - Passes when: the account shows a balance (HTTPS to Algorand works) and the handle registers with no render error, landing on the conversation list.
2. **Search:** type in the conversation list's search bar.
   - Passes when: the text isn't clipped.
3. **Chat:** open a chat with the echo bot, send a message, and drag the thread.
   - Passes when: the echo arrives; the composer sits above the gesture bar with the keyboard both up and down; dragging the thread hides the keyboard.
4. **Report:** open Report on the echo bot's conversation and type a reason.
   - Passes when: the keyboard doesn't cover the reason field or the send button.
5. **Navigation:** open the menu and Settings, then go back with the system back gesture.
   - Passes when: each screen opens and back returns to the previous one.

## Tablet (landscape, three-button navigation)

1. **Import:** accept the Terms and import the account from its recovery phrase.
   - Passes when: the keyboard offers no word suggestions in the phrase fields; the page scrolls so the import button is reachable with the keyboard up; the account opens.
2. **Chat:** open a chat and bring up the keyboard.
   - Passes when: the message input stays above the keyboard; the header drops the avatar and the network row while the keyboard is docked, and restores them when it hides; a floating keyboard leaves the header as it is.
