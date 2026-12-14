# Building & installing an iOS `.ipa`

This explains how to build a **signed, standalone `.ipa`** of the Bingle app and install it
onto one or more physical iPhones — without rebuilding for each device, and without the
device being tethered to your Metro dev server.

The build is driven by **`scripts/build_ipa.sh`** (`npm run build:ipa`). It archives a
**Release** build (so the JS bundle and the selected network config are baked in) and exports
a signed `.ipa` to `deliverables/`. Each build has a **flavour**, the product (issues bingle_ux_rn#106,
bingle_ux_rn#111), and a **signing**, how it is distributed:

| Flavour | `generic` (default) | Your own (see the [README](README.md#build-flavours)) |
|---|---|---|
| Name | Bingle Client | any name |
| Bundle ID | `com.bingle.bingle-ux.ios` | your own |
| New accounts | self-funded (the Algo funding screen) | self-funded, or prepaid (app-store registration) |
| Settings | every option open (user-adjustable) | any option open or locked ("Set by this build") |

| Signing | development (default) | App Store (`--appstore`) |
|---|---|---|
| For | testing on registered devices | TestFlight and the App Store |
| Flavours | any | those with `appstore_signing` true (generic has it off) |
| Network | mainnet or testnet | mainnet, or testnet for internal testing (bingle_ux_rn#89) |
| Apple Push Notification service (APNs) | sandbox tokens | production tokens |

The entitlements follow the flavour (bingle_ux_rn#226): push needs `push_registration` `on` and App Attest a
prepaid `funding_mode`, so a generic build has neither, only the app group.

In a flavour with push, development signing gives the app the `aps-environment: development` entitlement, so it
registers for **sandbox** APNs tokens, which is what the notify gateway targets. An App Store
Connect build gets production tokens, which the gateway rejects as `BadDeviceToken` until it
targets production APNs. `scripts/select_network.sh` writes the matching `env` into the bundled
config.

The flavour's settings live in the flavour directory's `flavour.json`, merged with
the network's `environment_<testnet|mainnet>.json` beside it by `scripts/select_network.sh`.
A flavour that extends generic takes what it lacks from the checkout's `flavours/generic`
(see [Extending a flavour](README.md#extending-a-flavour)).

> **iOS only.** Android is in development and unsupported (see the README).

## What you get

```
deliverables/bingle_ios_<version>_<build>_<flavour>_<network>.ipa    # development signing
deliverables/bingle_ios_<version>_<build>_<flavour>_<network>_appstore.ipa    # App Store signing
```

e.g. `deliverables/bingle_ios_0.3.26_273_generic_mainnet.ipa`, `bingle_ios_0.3.26_273_my_app_testnet.ipa`
or `bingle_ios_0.3.26_273_my_app_mainnet_appstore.ipa`. `<network>` is whichever network was bundled
(mainnet by default). `deliverables/` is gitignored — `.ipa`s are build artifacts and should not
be committed.

## Version and build number

Each build carries a version and a build number (bingle_ux_rn#116), set by `scripts/select_network.sh` for
Xcode and Gradle alike:

- **Version** (`CFBundleShortVersionString`, Android `versionName`): `package.json` `version`,
  which tracks bingle_core (e.g. `0.3.26`).
- **Build number** (`CFBundleVersion`, Android `versionCode`): the checkout's commit count
  (`git rev-list --count HEAD`), so it goes up with every merge to `staging` and needs no
  version-bump commit. Build from a full clone, not a shallow one.

App Store Connect needs a new build number for each upload. To upload a second build of the same
commit, pass a higher one: `npm run build:ipa -- --flavour /path/to/my_app --appstore --build-number 274`.
`--appstore` refuses a checkout with uncommitted changes, so the build number always names the
commit it was built from. Builds made straight from Xcode, before `select_network.sh` has run,
are `0.0.0` (1).

## Prerequisites

- **macOS with Xcode** (26.x) and the command-line tools, which provide `xcrun devicectl`.
- **Pods installed** — run `npm run setup` (or `npm run pod-install`) once first. The script
  errors early if `ios/bingle_ux.xcworkspace` is missing.
- **An Apple Developer Program membership** (paid) and its **Team**. The flavour's
  `ios_team_id` names it (bingle_ux_rn#228). The generic flavour has none, so its builds stop until you
  [set your Apple team](README.md#set-your-apple-team); override it with the `DEVELOPMENT_TEAM` env var for a
  development build under a different team. Changing the team of an app you already have
  installed can cut it off from its stored keys.
- **Each target device registered** in the Apple Developer portal (see
  [Register a device](#register-a-device)). A development-signed build only installs on
  devices in its provisioning profile (up to 100 iPhones per membership year).

## Build

```sh
# Mainnet (default)
npm run build:ipa

# Testnet
npm run build:ipa -- --testnet          # or: -- --network testnet

# Your own flavour on testnet
npm run build:ipa -- --testnet --flavour /path/to/my_app

# ...for the App Store (mainnet)
npm run build:ipa -- --flavour /path/to/my_app --appstore

# ...and upload it to App Store Connect
npm run build:ipa -- --flavour /path/to/my_app --appstore --upload
```

`--appstore` refuses a flavour without `appstore_signing` (generic has it off), `--install`, a
`DEVELOPMENT_TEAM` other than the flavour's, and uncommitted changes in the checkout or the flavour
directory. `--notes-dir` names a release notes directory outside the checkout. Its
first export needs an Apple Distribution certificate, which automatic signing creates. Then
distribute the build with TestFlight.

### Uploading to App Store Connect

- **`--upload`** (bingle_ux_rn#118) uploads the build after exporting it, using the Apple Account signed in
  to Xcode, so no password or API key is needed. One-time setup: add an Apple Account with the
  App Manager or Admin role in App Store Connect under Xcode → Settings → Accounts. The upload
  keeps the version and build number `select_network.sh` set (bingle_ux_rn#116). If it fails, the script
  exits with xcodebuild's error, and the `.ipa` is still in `deliverables/`.
- **Transporter:** Apple's free Mac app. Sign in, drag in the `.ipa`, and click Deliver.
- **altool**, which needs an app-specific password or an App Store Connect API key:
  `xcrun altool --upload-package deliverables/<file>.ipa -u <apple-account-email> -p @keychain:ALTOOL_PASSWORD`

The network is baked in at archive time, so **one `.ipa` = one network** — build separately if
you need both. Signing uses **automatic** signing with `-allowProvisioningUpdates`, so Xcode
creates/refreshes the development provisioning profile for you (given the devices are registered).

## Register a device

Development-signed builds install only on devices whose UDID (unique device identifier) is in
the provisioning profile.

1. **Get the UDID** of the target iPhone:
   ```sh
   xcrun devicectl list devices --hide-default-columns --columns Name --columns State --columns udid
   ```
   Use the **UDID** column (e.g. `00008120-…`). Plain `xcrun devicectl list devices` shows the
   CoreDevice **Identifier** (a different UUID) instead, which the portal won't accept.
   (Or: Xcode → Window → Devices and Simulators; or Finder → the device → click the details
   line under its name to reveal the UDID.)
2. **Register it**: developer.apple.com → Certificates, Identifiers & Profiles → **Devices** →
   add the UDID.
3. Re-run `npm run build:ipa`. With `-allowProvisioningUpdates`, Xcode regenerates the
   development profile to include the newly registered device.

## Install onto a device

### Option A — `devicectl` (USB or Wi-Fi)

The device must be **reachable**: `State` is `connected` in the listing above (or
`available (paired)` in plain `xcrun devicectl list devices`). A paired device works over USB
or over the same Wi-Fi as the Mac. If it shows `unavailable`, unlock it, check it's on the same
network, or plug it in by USB once.

Build and install in one step:

```sh
# Install to a specific device by UDID
npm run build:ipa -- --install <udid>

# Install to every device currently connected (State: connected)
npm run build:ipa -- --install-all
```

Or install a `.ipa` you already built (no rebuild), to as many registered devices as you like:

```sh
xcrun devicectl device install app --device <udid> deliverables/bingle_ios_0.3.26_273_generic_mainnet.ipa
```

`--device` accepts the UDID, the CoreDevice Identifier or the device name.

### Option B — Apple Configurator

Install [Apple Configurator](https://apps.apple.com/app/apple-configurator/id1037126344),
connect the device, and drag the `.ipa` onto it. Handy for non-developers doing installs.

### Option C — wider distribution

For more than a handful of testers, or to avoid UDID management, prefer **TestFlight**
instead: build your flavour for the App Store (`npm run build:ipa -- --flavour /path/to/my_app --appstore`),
upload it to App Store Connect, and testers install over the air via the TestFlight app.

## IPv6-only (NAT64) test

App Review tests apps on an IPv6-only network that uses NAT64 (Network Address Translation from IPv6 to IPv4) and DNS64 (DNS that makes up IPv6 addresses for IPv4-only names). Guideline 2.5.5 requires the app to work there (bingle_ux_rn#205). Run this test on the release candidate before submitting.

**Limit:** an IPv6-only network *without* NAT64 doesn't work yet: the engine doesn't register (binglefoundation/bingle_rust#551). The test below uses NAT64, as App Review does.

### Set up the network on a Mac

1. Connect the Mac to the internet by Ethernet (or a second interface), not by the Wi-Fi it will share.
2. Open **System Settings → General → Sharing**. Hold **Option** and click the info button next to **Internet Sharing**.
3. Tick **Create NAT64 Network**. Share from the connected interface to **Wi-Fi**, set the network name and password, and turn Internet Sharing on.
4. On the device, join that Wi-Fi. **Settings → Wi-Fi → (i)** should show an IPv6 address and no IPv4 address.

Caveats:
- Apple's Developer Technical Support (DTS) calls this set-up unmaintained, and some macOS Sequoia users find Internet Sharing doesn't pass traffic. Turning off the Mac firewall (**System Settings → Network → Firewall**) often fixes it.
- **Fallback:** a Linux box with two interfaces, running a NAT64 translator (Jool or Tayga) on the `64:ff9b::/96` prefix and a DNS64 resolver (BIND or Unbound with `dns64` on), serving an IPv6-only Wi-Fi network.

### Install

- **TestFlight:** install the release candidate from TestFlight, as testers do.
- **Development build:** install with `devicectl`, as in [Install onto a device](#install-onto-a-device). Join the NAT64 Wi-Fi only after the install, or install over USB.

### What to check

Use the release candidate, and a second account on the same network (on any normal network) to message.

1. **Onboarding:** create an account, or restore one. The registrar answers, and the handle is accepted.
2. **Algorand reads:** the conversation list and contacts load. Nodely has IPv6 (AAAA) records, so nothing should change here.
3. **STUN:** the NAT indicator doesn't show **No Connection**. With the log visible (Xcode or Metro), STUN reports a public address.
4. **Messaging:** send a message to the second account and get a reply, while both apps are open.
5. **Store-and-forward:** with the second account's app closed, send a message. It's held, not "Recipient unreachable". Open the second app and check it arrives. Then do the reverse: close this app, message it, open it, and check the message is read from the Mailbox.
6. **Long message:** send a message of several thousand characters, including emoji. It should arrive whole. Large packets can be fragmented and dropped over IPv6 (binglefoundation/bingle_rust#518).

Record the build, device, iOS version and a pass or fail for each step on bingle_ux_rn#205.

### Android

Android is unsupported for now (see the README), so this part waits until it ships. When it does, run the same checks on an Android device on the NAT64 Wi-Fi twice: once with **Private DNS** off, and once with it set to a public resolver (for example `dns.google`). Encrypted DNS can bypass DNS64, which leaves IPv4-only names unresolvable. If possible, also use a device without CLAT (Customer-side translator, part of 464XLAT).

## Troubleshooting

- **"No profiles for '…' were found" / device not eligible.** The device UDID isn't registered
  (or the profile predates it). Register the UDID and rebuild — see
  [Register a device](#register-a-device).
- **Wrong signing team.** Set it explicitly:
  ```sh
  DEVELOPMENT_TEAM=ABCDE12345 npm run build:ipa
  ```
- **`--install-all` found no devices, or an install can't reach the device.** It only picks
  devices whose `State` is `connected`. Unlock the device, check it trusts this Mac and is on the
  same Wi-Fi (or on USB), and confirm with the `devicectl` listing in
  [Register a device](#register-a-device). `xcrun devicectl device info details --device <UDID>`
  shows Developer Mode and the connection (`tunnelState`).
- **`xcrun xctrace list devices` says "Offline".** Ignore it. That's the Instruments tool's view
  and it can lag, especially when the iPhone runs a newer iOS than your Xcode. Trust `devicectl`.
- **Hit the device limit.** The membership allows up to 100 iPhones per year; use TestFlight
  for wider distribution.
- **App shows the wrong network.** Each `.ipa` bundles one network; check the filename
  (`…_mainnet.ipa` / `…_testnet.ipa`) matches what you intend.

## How it works (under the hood)

`scripts/build_ipa.sh`:

1. Runs `scripts/select_network.sh` to materialise the chosen `nodely_node.json` and
   `application_build_config.json`, and to set the version and build number.
2. `xcodebuild archive` — a clean Release archive under `tmp/ipa-build/` (gitignored).
3. `xcodebuild -exportArchive` with a generated `ExportOptions.plist`
   (`method: development`, `signingStyle: automatic`, the team ID, `-allowProvisioningUpdates`).
4. Moves the exported `.ipa` to `deliverables/` under the names above.
5. Optionally installs to devices via `xcrun devicectl device install app`.
