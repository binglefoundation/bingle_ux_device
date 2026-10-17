# Building & installing an iOS `.ipa`

This explains how to build a **signed, standalone `.ipa`** of the Bingle app and install it
onto one or more physical iPhones — without rebuilding for each device, and without the
device being tethered to your Metro dev server.

The build is driven by **`scripts/build_ipa.sh`** (`npm run build:ipa`). It archives a
**Release** build (so the JS bundle and the selected network config are baked in) and exports
a **development**-signed `.ipa` to `deliverables/`.

Development signing (rather than Ad Hoc) is deliberate: it gives the app the
`aps-environment: development` entitlement, so it registers for **sandbox** Apple Push
Notification service (APNs) tokens, which is what the notify gateway targets. An Ad Hoc or
distribution build gets production tokens, which the gateway rejects as `BadDeviceToken`.

> **iOS only.** Android is in development and unsupported (see the README).

## What you get

```
deliverables/bingle_ios_<version>_<network>.ipa
```

e.g. `deliverables/bingle_ios_0.3.21_mainnet.ipa`. `<version>` comes from `package.json`, and
`<network>` is whichever network was bundled (mainnet by default). `deliverables/` is
gitignored — `.ipa`s are build artifacts and should not be committed.

## Prerequisites

- **macOS with Xcode** (26.x) and the command-line tools, which provide `xcrun devicectl`.
- **Pods installed** — run `npm run setup` (or `npm run pod-install`) once first. The script
  errors early if `ios/bingle_ux.xcworkspace` is missing.
- **An Apple Developer Program membership** (paid) and its **Team**. The project defaults to
  Team ID `TEAMID0000`; override with the `DEVELOPMENT_TEAM` env var if you sign under a
  different team.
- **Each target device registered** in the Apple Developer portal (see
  [Register a device](#register-a-device)). A development-signed build only installs on
  devices in its provisioning profile (up to 100 iPhones per membership year).

## Build

```sh
# Mainnet (default)
npm run build:ipa

# Testnet
npm run build:ipa -- --testnet          # or: -- --network testnet
```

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
xcrun devicectl device install app --device <udid> deliverables/bingle_ios_0.3.21_mainnet.ipa
```

`--device` accepts the UDID, the CoreDevice Identifier or the device name.

### Option B — Apple Configurator

Install [Apple Configurator](https://apps.apple.com/app/apple-configurator/id1037126344),
connect the device, and drag the `.ipa` onto it. Handy for non-developers doing installs.

### Option C — wider distribution

For more than a handful of testers, or to avoid UDID management, prefer **TestFlight**
instead: re-export with the App Store method and upload to App Store Connect, and
testers install over the air via the TestFlight app. That's a different signing/distribution
path than this script (which uses development signing) — see Apple's TestFlight docs.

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
   `application_build_config.json`.
2. `xcodebuild archive` — a clean Release archive under `tmp/ipa-build/` (gitignored).
3. `xcodebuild -exportArchive` with a generated `ExportOptions.plist`
   (`method: development`, `signingStyle: automatic`, the team ID, `-allowProvisioningUpdates`).
4. Moves the exported `.ipa` to `deliverables/bingle_ios_<version>_<network>.ipa`.
5. Optionally installs to devices via `xcrun devicectl device install app`.
