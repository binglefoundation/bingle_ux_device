This is a new [**React Native**](https://reactnative.dev) project, bootstrapped using [`@react-native-community/cli`](https://github.com/react-native-community/cli).

# Getting Started

> **Note**: Make sure you have completed the [Set Up Your Environment](https://reactnative.dev/docs/set-up-your-environment) guide before proceeding.

## Step 1: Start Metro

First, you will need to run **Metro**, the JavaScript build tool for React Native.

To start the Metro dev server, run the following command from the root of your React Native project:

```sh
# Using npm
npm start

# OR using Yarn
yarn start
```

## Step 2: Build and run your app

With Metro running, open a new terminal window/pane from the root of your React Native project, and use one of the following commands to build and run your Android or iOS app:

### Android

```sh
# Using npm
npm run android

# OR using Yarn
yarn android
```

### iOS

For iOS, remember to install CocoaPods dependencies (this only needs to be run on first clone or after updating native deps).

```sh
# Using npm
npm run pod-install

# OR using Yarn
yarn pod-install
```

Alternatively, run the Ruby bundler and then install CocoaPods:

```sh
bundle install
```

Then, and every time you update your native dependencies, run:

```sh
cd ios && bundle exec pod install
```

For more information, please visit [CocoaPods Getting Started guide](https://guides.cocoapods.org/using/getting-started.html).

#### Running on iOS Simulator

```sh
# Using npm
npm run ios

# OR using Yarn
yarn ios
```

#### Running on a Physical Device

To run the app on a physical iPhone:

1. **Open in Xcode**: Open `ios/bingle_ux.xcworkspace` in Xcode.
2. **Select Team**: In the project settings (under the 'bingle_ux' target), go to **Signing & Capabilities** and select your Development Team.
3. **Select Device**: Choose your connected iPhone from the device list in the top toolbar.
4. **Run**: Press the Play button or `Cmd + R`.

Once signing is configured, you can also use the CLI:
```sh
npx react-native run-ios --device "Your Device Name"
```

(To find devices use `xcrun xctrace list devices`). Use the name without the version, e.g. "Brians iPhone".

If everything is set up correctly, you should see your new app running in the Android Emulator, iOS Simulator, or your connected device.

### Development Scripts

For convenience, especially when working with the native Rust JSI module, you can use the following scripts:

- **Setup project**: `npm run setup` (Builds native libs, installs npm and pods)
- **Run on iOS**: `npm run run:ios` (Optionally use `-- --rebuild` to rebuild native libs)
- **Run on Android**: `npm run run:android` (Optionally use `-- --rebuild` to rebuild native libs)

This is one way to run your app — you can also build it directly from Android Studio or Xcode.

### Network selection (mainnet / testnet)

The app connects to an Algorand network described by a node config file. The run
scripts pick which network is bundled at build time, defaulting to **testnet**:

```sh
# Build and run against testnet (default)
npm run run:ios

# Build and run against mainnet
npm run run:ios -- --mainnet
# or, equivalently:
npm run run:ios -- --network mainnet

# The same flags work for Android:
npm run run:android -- --mainnet
```

`--testnet` / `--network testnet` are also accepted. `npm run setup` materialises
the default (testnet) config so a bare Xcode/Gradle build works before the first
scripted run.

How it works:

- The tracked source configs are `nodely_staging_testnet_node.json` and
  `nodely_deployed_mainnet_node.json` (project root).
- `scripts/select_network.sh` copies the selected one onto the canonical,
  gitignored `nodely_node.json`, which is what the app bundles and loads.
- The `network` field inside that file is surfaced in the app: it is shown as a
  small label under your handle on the Chats screen so the active network is
  always visible.

To switch networks, re-run with the desired flag (a rebuild is required so the
newly selected config is bundled).

## Step 3: Modify your app

Now that you have successfully run the app, let's make changes!

Open `App.tsx` in your text editor of choice and make some changes. When you save, your app will automatically update and reflect these changes — this is powered by [Fast Refresh](https://reactnative.dev/docs/fast-refresh).

When you want to forcefully reload, for example to reset the state of your app, you can perform a full reload:

- **Android**: Press the <kbd>R</kbd> key twice or select **"Reload"** from the **Dev Menu**, accessed via <kbd>Ctrl</kbd> + <kbd>M</kbd> (Windows/Linux) or <kbd>Cmd ⌘</kbd> + <kbd>M</kbd> (macOS).
- **iOS**: Press <kbd>R</kbd> in iOS Simulator.

## Congratulations! :tada:

You've successfully run and modified your React Native App. :partying_face:

### Now what?

- If you want to add this new React Native code to an existing application, check out the [Integration guide](https://reactnative.dev/docs/integration-with-existing-apps).
- If you're curious to learn more about React Native, check out the [docs](https://reactnative.dev/docs/getting-started).

# Troubleshooting

### iOS Build Errors

#### "unable to initiate PIF transfer session"
This error usually occurs when the command-line `xcodebuild` (used by `react-native run-ios`) conflicts with an open instance of the Xcode IDE that is also accessing the project.

**Solutions:**
1. **Close Xcode**: Quit the Xcode application and try running the script again.
2. **Rebuild with Clean**: Run `bash scripts/run_ios.sh --rebuild`. This will kill stuck build processes and clear the `DerivedData` cache.
3. **Manual Cleanup**: If the error persists, you can try killing the background build services manually:
   ```sh
   killall -9 com.apple.dt.SKAgent SWBBuildService
   ```

If you're having issues getting the above steps to work, see the official React Native [Troubleshooting](https://reactnative.dev/docs/troubleshooting) page.

# Learn More

To learn more about React Native, take a look at the following resources:

- [React Native Website](https://reactnative.dev) - learn more about React Native.
- [Getting Started](https://reactnative.dev/docs/environment-setup) - an **overview** of React Native and how setup your environment.
- [Learn the Basics](https://reactnative.dev/docs/getting-started) - a **guided tour** of the React Native **basics**.
- [Blog](https://reactnative.dev/blog) - read the latest official React Native **Blog** posts.
- [`@facebook/react-native`](https://github.com/facebook/react-native) - the Open Source; GitHub **repository** for React Native.
