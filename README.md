# Bingle UX

Bingle is a peer-to-peer messaging project. Identities are **handles registered on the Algorand
blockchain**, and messages travel **directly between peers** over an encrypted (DTLS) transport,
using STUN for NAT traversal and relays only when a direct path is not available. This repository
is the **React Native app** — a mobile client that puts a friendly interface on top of the Bingle
network.

The app is built on **[bingle_rust](https://github.com/binglefoundation/bingle_rust)**, the Rust
core that provides the comms engine and Algorand integration. It reaches that core through the
`bingle_jsi` bridge, published to npm as
**[`react-native-bingle-jsi`](https://www.npmjs.com/package/react-native-bingle-jsi)**, which
generates the native iOS/Android bindings from the Rust API via
[uniffi](https://mozilla.github.io/uniffi-rs/).

This guide is for people with app-development and build skills who want to run the Bingle app and
explore what it can do.

> **iOS only for now.** iOS is the supported platform. **Android support is currently in
> development and unsupported** — the scripts and build files exist, but Android builds are not
> yet expected to work, and Android-specific issues are not supported.

# Getting Started

> **Note**: Make sure you have completed the
> [Set Up Your Environment](https://reactnative.dev/docs/set-up-your-environment) guide for React
> Native before proceeding.

## Prerequisites

- **Node** 22.11.0 or newer.
- **Xcode** with the iOS toolchain, plus [CocoaPods](https://cocoapods.org/) and the Ruby bundler.
- An **Algorand account with a little ALGO** to register and use a handle — the same identity model
  as the [bingle_rust CLI](https://github.com/binglefoundation/bingle_rust#set-up-a-wallet-and-add-algo).

## Quick start

For the fastest path — building native libs, installing npm dependencies and pods in one go:

```sh
npm run setup
npm run run:ios
```

`npm run setup` materialises the default (mainnet) network config so a bare Xcode build works
before the first scripted run. The steps below break this down.

See **[USAGE.md](USAGE.md)** for an end-to-end walkthrough of using the app on mainnet — getting an
Algorand wallet and ALGO, funding your handle at register time, and testing against the echo users.

## Step 1: Start Metro

First, you will need to run **Metro**, the JavaScript build tool for React Native.

To start the Metro dev server, run the following command from the root of the project:

```sh
npm start
```

## Step 2: Build and run the app

With Metro running, open a new terminal window/pane from the root of the project and build the app.

### iOS

For iOS, remember to install CocoaPods dependencies (this only needs to be run on first clone or
after updating native deps).

```sh
npm run pod-install
```

Alternatively, run the Ruby bundler and then install CocoaPods:

```sh
bundle install
```

Then, and every time you update your native dependencies, run:

```sh
cd ios && bundle exec pod install
```

For more information, please visit the
[CocoaPods Getting Started guide](https://guides.cocoapods.org/using/getting-started.html).

#### Running on iOS Simulator

```sh
npm run ios
```

#### Running on a Physical Device

To run the app on a physical iPhone:

The generic flavour has no Apple team, so it can't be signed for a device until you
[set yours](#set-your-apple-team).

Apple also lets only one team register an app's bundle ID, so you can't sign the app with the generic
flavour's ID, `com.bingle.bingle-ux.ios`, unless you are in the team that registered it. Changing
the team alone isn't enough. Make a flavour with your own ID once (see
[Use your own bundle ID](#use-your-own-bundle-id)), then:

1. **Select the flavour**: `bash -c 'source scripts/select_network.sh && select_network testnet "$PWD" "$1"' _ "$HOME/bingle_flavours/my_app"`. This writes the bundle ID, team and entitlements for Xcode. A later `run:ios` or `build:ipa` without `--flavour` selects generic again.
2. **Open in Xcode**: Open `ios/bingle_ux.xcworkspace` in Xcode. Don't choose a team or bundle ID in **Signing & Capabilities**: that edits the project for every flavour.
3. **Select Device**: Choose your connected iPhone from the device list in the top toolbar.
4. **Run**: Press the Play button or `Cmd + R`.

##### Reading the app's logs

A Debug build sends the engine's `INFO` lines to `console.log`, but this app is on React Native 0.87, which doesn't show `console.log` in Metro's terminal (since 0.77). `xcrun devicectl device process launch --console` captures only native output, and Console.app is unreliable for device runs. Read them from Metro's debugger connection instead. With Metro running and the app loaded from it:

```
npm run logs
```

It prints each console message on one line, including those since the app started, and exits when the app's debugger connection closes. `npm run logs -- --filter 'Engine|on_listening'` keeps only the matching lines. React Native DevTools (press `j` in Metro) shows the same messages, and opening it for the same app can displace `npm run logs`.

The app reaches Metro over the Mac's IPv4 address, so a network change that takes IPv4 away also cuts the connection. Run `npm run logs` again once IPv4 is back, and it replays what the app buffered meanwhile.

##### Set your Apple team

A simulator build needs no team. A device build or an `.ipa` fails without one: `build:ipa` stops
before building, and Xcode says that signing `bingle_ux` requires a development team.

1. **Find your team ID**: In Xcode's settings, add your Apple account and create an Apple Development certificate, then run `security find-certificate -c "Apple Development" -p | openssl x509 -noout -subject`. The team ID is the 10 characters after `OU=`. It reads one certificate. If you have several, put the full name of the right one, as Keychain Access shows it, in place of `Apple Development`.
2. **Set it**, in one of two ways:
   - in your own flavour's `ios_team_id` (recommended, as you need your own bundle ID too), or
   - in the environment, for a development build of any flavour: `export DEVELOPMENT_TEAM=ABCDE12345`. Set it before running `run:ios`, `build:ipa` or `select_network`, which write it to the Xcode settings.

The team is part of where iOS keeps an app's keys. If you already have the app installed, on a
device or a simulator, keep using the same team: with another, or none, it may not find its account
key. Export the recovery phrase first (**Export Key** in the menu).

##### Use your own bundle ID

Your flavour holds only what differs from the generic one, and takes everything else from this
checkout's `flavours/generic`, so it picks up later changes to generic when you pull.

1. **Find your team ID**: see [Set your Apple team](#set-your-apple-team).
2. **Make the flavour's directory** outside the checkout: `mkdir -p "$HOME/bingle_flavours/my_app"`
3. **Create `flavour.json`** in it, with your values:

   ```json
   {
     "extends": "generic",
     "ios_bundle_id": "org.example.my-app",
     "ios_team_id": "ABCDE12345",
     "app_name": "My App"
   }
   ```

   - `extends`: the flavour under `flavours/` to take the rest from.
   - `ios_bundle_id`: an ID of your own. Use letters, digits, `-` and `.` only.
   - `ios_team_id`: your team ID.
   - `app_name`: the name to show under the icon.

   Leave out `push_registration` and `funding_mode`, so they stay generic's `off` and
   `self_funded`. Other values add entitlements that your account may not be able to sign (see
   [Build flavours](#build-flavours)).

That is the whole flavour: its environment files and Terms of Use are generic's. To change a value
in one, see [Extending a flavour](#extending-a-flavour).

If you made your flavour by copying `flavours/generic`, it doesn't get generic's later changes.
Keep its `flavour.json`, reduced to `extends` and the keys you changed, and delete the other files
unless you changed them on purpose.

You change the ID only there. The notification extension's ID (`org.example.my-app.NotificationService`)
and the app group (`group.org.example.my-app`) follow from it, and Xcode registers them when it
signs. An app with a new ID is a separate app: it installs beside the old one and doesn't share
its accounts or messages.

This hasn't been tested with a free Apple account.

Once signing is configured, you can also use the CLI:

```sh
npx react-native run-ios --udid <UDID>
```

`--device "Your Device Name"` also works, using the name without the version, e.g. "Brians iPhone".

**Finding devices: use `xcrun devicectl`** (Xcode 15+), which is what Xcode and the React Native CLI use to install and launch apps. To list each device's name, connection state and UDID (unique device identifier):

```sh
xcrun devicectl list devices --hide-default-columns --columns Name --columns State --columns udid
```

- **State** `connected` (or `available (paired)` in the default listing) means the device can take an install. The device can be on USB or the same Wi-Fi as the Mac; wireless works once it has been paired.
- **State** `unavailable` means the Mac can't reach it right now. Unlock it, check it's on the same Wi-Fi, or plug it in by USB.
- Use the **UDID** column (e.g. `00008120-…`) for `--udid`, `devicectl --device`, and registering the device in the Apple Developer portal. Plain `xcrun devicectl list devices` shows the CoreDevice **Identifier** instead, which `devicectl` accepts but the portal doesn't.
- Detail for one device, including Developer Mode and the connection: `xcrun devicectl device info details --device <UDID>`.

Don't rely on `xcrun xctrace list devices`. It's the Instruments tool's view, and it can list a device as "Offline" even when it's connected and installable, especially when the iPhone runs a newer iOS than your Xcode.

To build a **standalone, signed `.ipa`** you can hand to one or more devices (without tethering
to Metro), use `npm run build:ipa` — see **[IOS_DEPLOY.md](IOS_DEPLOY.md)**.

### Android (in development — unsupported)

Android support is **currently in development and unsupported**. The `run:android` script and
Gradle project are present, but builds are not yet expected to succeed and Android issues are not
supported at this time.

It needs JDK 17 and the Android SDK, from Android Studio's SDK Manager, with an emulator or a
device in developer mode. `run:android` picks the installed JDK 17 on macOS when `JAVA_HOME`
names another version, and fails with a message when either is missing. It takes the same
`--network` and `--flavour` options as `run:ios`.

```sh
# Not yet supported — provided for development only
npm run run:android -- --testnet
```

The manual checks for an Android change are in **[ANDROID_CHECKS.md](ANDROID_CHECKS.md)**.

### Development Scripts

For convenience, especially when working with the native Rust JSI module, you can use the following
scripts:

- **Setup project**: `npm run setup` (builds native libs, installs npm and pods)
- **Run on iOS**: `npm run run:ios` (optionally use `-- --rebuild` to rebuild native libs)
- **Run on Android**: `npm run run:android` (in development — unsupported)

This is one way to run the app — you can also build it directly from Xcode.

The app uses the published [`react-native-bingle-jsi`](https://www.npmjs.com/package/react-native-bingle-jsi)
package by default. To develop the bridge against a local `bingle_jsi` checkout instead, see
**[LOCAL_BACKEND.md](LOCAL_BACKEND.md)**.

### Network selection (mainnet / testnet)

The app connects to an Algorand network described by a node config file. The run scripts pick which
network is bundled at build time, defaulting to **mainnet**:

```sh
# Build and run against mainnet (default)
npm run run:ios

# Build and run against testnet
npm run run:ios -- --testnet
# or, equivalently:
npm run run:ios -- --network testnet
```

`--mainnet` / `--network mainnet` are also accepted. `npm run setup` materialises the default
(mainnet) config so a bare Xcode build works before the first scripted run.

How it works:

- The tracked source configs are `nodely_staging_testnet_node.json` and
  `nodely_deployed_mainnet_node.json` (project root).
- `scripts/select_network.sh` copies the selected one onto the canonical, gitignored
  `nodely_node.json`, which is what the app bundles and loads.
- The `network` field inside that file is surfaced in the app: it is shown as a small label under
  your handle on the Chats screen so the active network is always visible.

To switch networks, re-run with the desired flag (a rebuild is required so the newly selected
config is bundled).

### Build flavours

Next to the network, each build has a **flavour**, the product it builds (issues bingle_ux_rn#106, bingle_ux_rn#111),
chosen with `--flavour` on `run:ios`, `run:android` and `build:ipa`. This repository has one, `generic`
(the default), and you can [make your own](#use-your-own-bundle-id):

| | `generic` | Your own can instead have |
|---|---|---|
| Name | Bingle Client | any name |
| iOS bundle ID | `com.bingle.bingle-ux.ios` | your own |
| Android application ID | `com.bingle_ux` | your own |
| New accounts | self-funded (the Algo funding screen) | prepaid (app-store registration, no Algo funding shown); this needs a registration service that accepts the app |
| Settings | every setting open | any setting locked ("Set by this build"), such as the safety features (content filter, reporting, Terms, blocking) an app store requires |

Any flavour runs on either network, on a simulator or a device. Separately, the **signing**
decides how the build is distributed and which APNs environment (`env`) the app registers with:
development signing (simulators, `run:ios`, a development `.ipa`) uses sandbox, and an App Store
Connect upload (`build:ipa -- --flavour /path/to/my_app --appstore`) uses production.

`--flavour` also takes the path of a directory holding your own flavour, which can be outside the
checkout (bingle_ux_rn#227): `npm run run:ios -- --testnet --flavour /path/to/my_app`. A path must contain a
`/`. Make it absolute, as npm resolves a relative one against the project root. To start one,
[extend the generic flavour](#extending-a-flavour). Nothing is written to it, and what the scripts
write in the checkout is gitignored.

The bundled `application_build_config.json` is two files in the flavour's directory
(`flavours/generic`, or yours) merged by
`scripts/select_network.sh`, plus `env` from the signing:

- `environment_<testnet|mainnet>.json`: the endpoints and values for that network. `registrar_url`
  is the registration service and `notify_gateway_url` the push gateway, each an https URL or `null`
  for none. The generic flavour has no registrar, and names a gateway for
  [device alerts](#device-alerts);
- `flavour.json`: the app name (`app_name`), the app IDs
  (`ios_bundle_id`, `android_application_id`), `funding_mode` and every messaging and safety
  policy.

The script also checks `terms.json`, the flavour's Terms of Use, and
copies it to `application_terms.json`, which Metro bundles (`src/legal/terms.ts`). The generic flavour
shows the [Bingle network terms](https://binglefoundation.github.io/bingle_rust/terms/).
Replace them if your app needs its own: give them a new `id`, which each user's acceptance records.

`ios_team_id` in `flavour.json` is the Apple team that signs the app, empty in the generic flavour
(see [Set your Apple team](#set-your-apple-team); `DEVELOPMENT_TEAM` in the
environment overrides it for development signing; a simulator needs none), and `appstore_signing`
says whether it can be signed for the App Store (bingle_ux_rn#228). Neither is bundled in the app.

`push_registration` (`on` or `off`) says whether the app registers to receive push, and so whether
it asks for notification permission. It is off in the generic flavour: the gateway pushes only to
bundle IDs of the Apple team whose key it holds.
[Sending alerts](#device-alerts) doesn't depend on it.
The scripts refuse a prepaid flavour without `registrar_url`, or one with `push_registration` on
and no `notify_gateway_url`.

`age_restrictions` (`true` or `false`, absent means `false`) turns on the age check (#54). Where
the law of the user's region requires it (Apple says where, as each law takes effect), the app asks the user to
share their Apple Account's age range, through Apple's Declared Age Range API (iOS 26.2 and later),
before it can be used. A user under 13 is stopped, and so is one who doesn't share a range, or a minor
whose parent has turned on Screen Time's Communication Limits (#56). The result
stays on the device, in `device_only/age_check.json`, and a passed check isn't asked again for 12
months. Where the region has no requirements, or on iOS before 26.2, nothing is asked. It is off in the
generic flavour. A flavour that turns it on should be rated 13+ in App Store Connect.

**Significant changes.** The same laws (Utah's and Louisiana's App Store Accountability Acts) make an
app get a minor's parent's consent again, and tell adults, when a version makes a *significant change*:
a material change to the app's terms of service or privacy policy that

- changes the categories of personal data it collects, stores or shares;
- changes its age rating or content descriptors; or
- adds in-app purchases or advertising where it had none.

Louisiana's original text also counted a material change to the app's functionality or user experience;
Utah's amendment (HB 498) dropped it, so treat such a change as significant until the Louisiana text says
otherwise. Bug fixes, new settings and changes that leave the terms, privacy policy, rating and
monetisation as they were are not significant.

A flavour with `age_restrictions` on should record, for each version it ships, whether the version makes
a significant change and why. The app doesn't have the consent and notice flow yet (Apple's
`PermissionKit` significant-update question for minors and
`AgeRangeService.showSignificantUpdateAcknowledgment` for adults; #59), so **don't ship
a significant change in a flavour with `age_restrictions` on until that flow is built**. Building it
then means a flavour setting with the change's description, shown once per version before the change is
used.

The iOS entitlements follow from these settings (bingle_ux_rn#226): push with `push_registration` `on`, App
Attest with a prepaid `funding_mode`, Declared Age Range with `age_restrictions` `true` (#54), and the
app group always. The generic flavour therefore has
only the app group, as free Apple developer accounts can't sign push. To sign a device build
with your own team, [use your own bundle ID](#use-your-own-bundle-id).

#### Extending a flavour

A flavour whose `flavour.json` has `"extends": "generic"` holds only what it changes, and takes
the rest from `flavours/generic` in the checkout it is built from (any other flavour under
`flavours/` can be named instead, but not one that itself extends another):

- `flavour.json`: generic's, with your keys on top. `extends` isn't bundled.
- `environment_<testnet|mainnet>.json`: generic's, or, if your directory has one, generic's with
  your keys on top. A file holding only `{"notify_gateway_url": null}` changes that one value and
  keeps the rest, including keys generic adds later.
- `terms.json`: generic's, or yours, whole. Terms aren't merged, as a mix of two wouldn't be
  anyone's terms.
- `icons/`: yours, or generic's if it has them.

Every check below applies to the merged result. A flavour without `extends` is used as it is: each
of its files must be in its directory, and nothing comes from generic.

#### Device alerts

Mobile devices running iOS or Android have limited capabilities to listen for messages when the
application is closed.

For this reason, when a message can't be delivered directly, the app can ask a push gateway to wake
the recipient's device. This uses a proprietary device alert protocol, which isn't part of the
Bingle messaging protocol. The generic flavour names the gateway on each network as a convenience
for app builders, so that your app can wake users of apps the gateway pushes to. Using it is
optional:

- **To leave it out**, set `notify_gateway_url` to `null` in your flavour. The app then sends no
  alerts and Settings has no **Notify** section. Messages are otherwise unaffected, but a recipient
  whose app is closed isn't woken.
- **To use your own gateway**, set `notify_gateway_url` to its address, for each network. The app uses
  version 2 of the protocol (bingle_rust #590).
- **To let users choose**, set `notify_policy` to `DefaultOn` (as in generic) or `DefaultOff`. They
  can change it in Settings.

An alert carries no message content. It is signed with the sender's account, so the gateway learns
the sender's address, the recipient's address and the sender's IP address. It is sent no handles, but
the blockchain shows which handle an address has. The gateway limits how
often an account can send alerts and how often a recipient is woken.

**The gateway is a service provided by Creatotronik Ltd on an as-is basis**, without warranty of any
kind. It may be unavailable, change or stop without notice, so don't depend on it.

Your app can send alerts through this gateway but can't receive them: it pushes only to apps of the
Apple team whose key it holds. To receive them, run your own gateway and set `push_registration`.

#### Icons and colors

These `flavour.json` keys are optional (bingle_ux_rn#229), so you can tell apps apart at a glance. Each is a
color like `#6B3FA0`, and a flavour without one gets the standard color:

- `icon_background`: the app icon's background, behind the white mark;
- `text_color`: the app's main text;
- `background_color`: the app's screens and menus;
- `accent_color`: buttons, links, switches and icons.

The grays, the message bubbles and the input fields are the same in every flavour. The scripts refuse
colors that would be hard to read: the background must be light, and the text and the accent dark.

For your own artwork, leave out `icon_background` and add `icons/ios` and `icons/android` to the
flavour's directory, with the same file names and sizes as
`ios/bingle_ux/Images.xcassets/AppIcon.appiconset/*.png` and `android/app/src/main/res/mipmap-*/*.png`.

A running Metro keeps the colors it started with. `run:ios` tells you when to restart it.

An empty `report_handle` in an environment file hides reporting in builds for that network, as
does a `reporting_policy` of `Off` in `flavour.json` for both.

The engine runs its IPv6 triangle test by default (since `react-native-bingle-jsi` 0.4.1): a
device whose IPv6 address isn't behind a NAT has a relay check that it can be reached, and then
publishes the address. `"ipv6_triangle_test": false` in an environment file turns it off for
builds on that network, and `true` turns it on explicitly. Absent or `null` leaves the engine's
default, and so does anything else, with a warning in the log. The generic flavour doesn't set
it. There is no setting for users.

`"best_ip_family": true` in an environment file has the engine rank IPv4 and IPv6 and register
with its relay over the family with the best connectivity (from `react-native-bingle-jsi` 0.4.2);
on a typical dual-stack home network that is IPv6. `false` turns it off for builds on that
network. Absent or `null` leaves the engine's default, which is off until the ranking has been
verified on TestNet, and so does anything else, with a warning in the log. The generic flavour
turns it on for TestNet only; once the engine turns it on by default, the key comes out of the
TestNet file, and MainNet builds get it with no change here. An `ip_family` of `v4` or `v6` pins
the family whatever this key says. There is no setting for users.

A key may be in only one of the two files (after any [extending](#extending-a-flavour)), and
neither may set `env`; the merge refuses either.
It also refuses a flavour with a missing or blank name or a malformed app ID. If the bundled
config can't be read, the app treats the build as prepaid, so it can never show Algo funding by
mistake.

`select_network.sh` writes the iOS bundle ID to `ios/BuildFlavour.generated.xcconfig`
(gitignored), which the Xcode project includes through `ios/BuildFlavour.xcconfig`, so Xcode
builds use the last selected flavour too; with no generated file they use the generic ID. Gradle
reads the Android ID from the merged config. A prepaid build's App Attest key and
`AppTransaction` carry its bundle ID, which is the one the registration service expects.

### Branding (app name)

The flavour's `app_name` sets the app's name (with no merged config, as in a
fresh checkout, Bingle Client):

- the home-screen name — on iOS via the "Apply app branding" build phase (`CFBundleDisplayName`),
  on Android via the generated `app_name` string resource in `android/app/build.gradle`;
- the in-app strings that name the app, via `APP_NAME` in `src/branding.ts`.

References to the protocol or its operator ("Bingle account", "Bingle network", "Bingle
Foundation") are not rebranded, and the Terms of Use come from their own file.

## Step 3: Modify the app

Now that you have successfully run the app, let's make changes!

Open `App.tsx` in your text editor of choice and make some changes. When you save, the app will
automatically update and reflect these changes — this is powered by
[Fast Refresh](https://reactnative.dev/docs/fast-refresh).

When you want to forcefully reload, for example to reset the state of the app, press <kbd>R</kbd> in
the iOS Simulator.

## What's in this repository

This project is the React Native front end. The messaging engine, Algorand integration, and native
bindings all live in **[bingle_rust](https://github.com/binglefoundation/bingle_rust)**:

| Component | Where it lives |
|---|---|
| **App UI** | This repository — screens, navigation, and app state in React Native / TypeScript. |
| **`react-native-bingle-jsi`** | The JSI bridge that exposes the Bingle Rust API to React Native. Published on [npm](https://www.npmjs.com/package/react-native-bingle-jsi); built from the `bingle_jsi` crate in bingle_rust. |
| **App-store registration (iOS)** | This repository, `src/registration/ios/` (bingle_ux_rn#90): App Attest through `@pagopa/io-react-native-integrity`, StoreKit 2 through `react-native-iap`, and the evidence the registration service verifies. App Attest needs a real device; the Simulator reports it unsupported. |
| **Comms engine & Algorand integration** | `bingle_core` in [bingle_rust](https://github.com/binglefoundation/bingle_rust) — STUN NAT traversal, DTLS transport, relay routing, and handle registration/lookup. |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to build, the checks a pull request must pass, and the branch flow. Report security problems privately, as [SECURITY.md](SECURITY.md) explains.

## Licence and trademarks

- **Code:** the MIT licence, in [LICENSE](LICENSE).
- **The Bingle logo,** the mark on the app icon: © 2026 Bingle Foundation, under CC BY 4.0.
  [LICENSE-ASSETS.md](LICENSE-ASSETS.md) lists the files and the credit to give.
- **Names:** neither licence grants rights in a name or trademark.
  Bingler is a trademark of Creatotronik Ltd: don't call an app built from this repository Bingler, or present it as Bingler.
  You may use the Bingle logo to show your app works with the Bingle network, but not to suggest
  the Bingle Foundation made or endorses it.

# Troubleshooting

### iOS Build Errors

#### "unable to initiate PIF transfer session"

This error usually occurs when the command-line `xcodebuild` (used by `react-native run-ios`)
conflicts with an open instance of the Xcode IDE that is also accessing the project.

**Solutions:**

1. **Close Xcode**: Quit the Xcode application and try running the script again.
2. **Rebuild with Clean**: Run `bash scripts/run_ios.sh --rebuild`. This will kill stuck build processes and clear the `DerivedData` cache.
3. **Manual Cleanup**: If the error persists, you can try killing the background build services manually:
   ```sh
   killall -9 com.apple.dt.SKAgent SWBBuildService
   ```

If you're having issues getting the above steps to work, see the official React Native
[Troubleshooting](https://reactnative.dev/docs/troubleshooting) page.

# Learn More

- **[bingle_rust](https://github.com/binglefoundation/bingle_rust)** — the Rust core this app is
  built on, including the CLI and the Developer Guide.
- **[`react-native-bingle-jsi`](https://www.npmjs.com/package/react-native-bingle-jsi)** — the
  published JSI bridge package.
- [React Native Website](https://reactnative.dev) — learn more about React Native.
- [Getting Started](https://reactnative.dev/docs/environment-setup) — an **overview** of React
  Native and how to set up your environment.
