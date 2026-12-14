# Post-release checks

Checks that need a released build: a production-signed app on a real device. Continuous integration (CI) can't cover them.

## How to use this list

- **Adding a check:** a pull request (PR) that leaves a check for after release adds an entry here, in the same PR. Write it in the PR description as "Part of #N" so the issue stays open.
- **Running a check:** one release build covers every entry below, in the order given, so later ones reuse earlier installs. Run the upgrade checks before any check that needs a new install.
  - If it passes, post the result (version, build number, device and iOS version) on the issue, then remove the entry in a PR. Close the issue when nothing else is left on it.
  - If it fails, post what happened on the issue and keep the entry.
- **Entry format:** `### #N short title`, then **Merged in**, **Needs**, **Steps** and **Passes when**.
- **App Store build** means a flavour signed with `--appstore`, here installed from TestFlight. The entries need one that registers for push. The generic flavour doesn't, so its builds can't run those checks.
- **Never test with the only copy of an account.** Export the recovery phrase first. A build for the other network replaces the app and hides the account, so install only a MainNet build over a MainNet one.

## Waiting for a release

### #26 the engine is told about a Wi-Fi address change

- **Merged in:** the PR for #26; first ships in the next build. Run it with binglefoundation/bingle_rust's device checks (#624, #551), on the same build. On 0.4.1 it fired on the network switch in step 4, but not for the IPv4 changes in steps 2 and 3, which were made in Settings with the app in the background.
- **Needs:** a TestNet Debug build on an iPhone, run from Xcode, since the engine's `info` lines appear only in a Debug build's log; a dual-stack Wi-Fi network; a Mac sharing a NAT64 network (Internet Sharing with "Create NAT64 Network").
- **Steps:**
  1. Start the app signed in on the dual-stack Wi-Fi and wait until it shows it is connected.
  2. In the iPhone's Wi-Fi settings, set IPv4 to a manual address with no router, and save.
  3. Set IPv4 back to automatic (DHCP).
  4. Join the Mac's NAT64 share, then rejoin the dual-stack Wi-Fi, without turning Wi-Fi off.
- **Passes when:** steps 2, 3 and both switches in step 4 each log `Network may have changed (...); telling the engine` (`wifi address changed`, unless the connection type changed), followed by the engine's `[Engine::network_change] rediscovering NAT64 and re-resolving STUN servers`, and no address appears in the app's own line.

### #30 a pending message doesn't rewrite the state file

- **Merged in:** the PR for #30; first ships in the next build. Run it with the 0.4.2 device checks, on the same build.
- **Needs:** a TestNet Debug build on an iPhone, run from Xcode, so the engine's log lines appear; a second account to chat with (`bingle_cli chat` on a Mac).
- **Steps:**
  1. Open a chat and send a message that stays pending, for example with the other account offline, and leave the chat open for a minute.
  2. Start the other account, so the message is delivered.
  3. From the other account, send a message while the chat is still open on the phone.
- **Passes when:**
  - in step 1, the Xcode console shows no `Saving state to` lines, apart from one when the message's status changes;
  - in step 3 the message appears, and the conversation shows no unread count when you go back to the list.

### #31 a TestNet build registers over the IP family with the best connectivity

- **Merged in:** the PR for #31; `react-native-bingle-jsi` 0.4.2 has the engine side (binglefoundation/bingle_rust#664). This is the app step (d2) of the 0.4.2 device checks for binglefoundation/bingle_rust#601. Run it on the same TestNet Debug build as #26, before its network changes. Part of #31.
- **Needs:** a TestNet Debug build from the generic flavour, whose `environment_testnet.json` sets `"best_ip_family": true`, on an iPhone run from Xcode, since the engine's `info` lines appear only in a Debug build's log; a dual-stack Wi-Fi network (IPv4 behind a NAT, native IPv6); a second TestNet account to message. MainNet builds leave the key out, which jest checks, so they need no device step.
- **Steps:**
  1. On the dual-stack Wi-Fi, open the app signed in and wait until it shows it is connected.
  2. Search the log for `best IP family`, `ip_family_in_use` and `keep-alive to relay`.
  3. Leave the app in the foreground, idle, for three minutes, then send it a message from the second account.
- **Passes when:**
  - the TestNet build logs `best IP family for the relay registration is V6`, then `ip_family_in_use=V6` with the IPv4 NAT type it found, and `keep-alive to relay … every 20s`;
  - the message in step 3 arrives at once.

### #17 the connection indicator shows the family: "6" on IPv6, "4" on IPv4 only

- **Merged in:** the PR for #17; first ships in the next build. Needs `react-native-bingle-jsi` 0.4.2 or later. It can run on the same build and networks as #26 above.
- **Needs:** a build of either network on an iPhone with an account; a dual-stack Wi-Fi network; a Mac sharing a NAT64 network (Internet Sharing with "Create NAT64 Network"); a network with IPv4 only (IPv6 turned off on the router, or cellular without IPv6).
- **Steps:**
  1. On the dual-stack Wi-Fi, open the app and wait for the indicator at the top left of the conversation list to stop showing "Checking network…" (the grey question mark). Tap it.
  2. Join the Mac's NAT64 share, wait for the indicator to settle, and tap it.
  3. Join the IPv4-only network, wait for the indicator to settle, and tap it.
  4. On each network, send a message to a second account.
- **Passes when:**
  - on the dual-stack Wi-Fi the icon carries a "6", and the popover's IPv4 and IPv6 rows both show a connection (neither "No connection", "No IPv6" nor "Checking");
  - on the NAT64 share the icon carries a "6", and the IPv4 row reads "Through NAT64 (IPv6-only network)";
  - on the IPv4-only network the icon carries a "4", and the IPv6 row reads "No IPv6" or "No connection";
  - the icon is never the red "No connection" while messages go through, and every message arrives.

### bingle_ux_rn#223 an upgrade keeps the account, and doesn't ask for the terms again

- **Merged in:** bingle_ux_rn#232 (terms by flavour), bingle_ux_rn#235, bingle_ux_rn#236 and bingle_ux_rn#240; first ships in the next MainNet App Store build.
- **Needs:** a phone with a MainNet App Store build from before bingle_ux_rn#232, with an account, conversations, and the current terms version accepted; its recovery phrase exported.
- **Steps:**
  1. Note the handle, the conversations and their unread counts, and the build number in About.
  2. Install the new build over it from TestFlight. Don't delete the app.
  3. Open it.
- **Passes when:**
  - the conversations, unread counts and handle are the same, with no recovery phrase asked for;
  - the Terms of Use aren't shown;
  - About shows the new version, and a higher build number;
  - the icon, name and colors are unchanged.
- **If the account is missing:** don't delete the app or restore. Check the network first: About shows it.

### bingle_ux_rn#223 push still works after the upgrade

- **Merged in:** bingle_ux_rn#233 (push registration is a build option), bingle_ux_rn#236 (entitlements); first ships in the next MainNet App Store build.
- **Needs:** the upgraded phone above, with notifications allowed; a second MainNet account.
- **Steps:**
  1. Open the app once, then close it from the app switcher.
  2. Send it a message from the second account.
- **Passes when:** a notification arrives that names no sender and has no message text, it raises the icon badge by one, and the message is there when the app is opened.

### bingle_ux_rn#223 registration still works after the upgrade

- **Merged in:** bingle_ux_rn#232 to bingle_ux_rn#240; first ships in the next MainNet App Store build.
- **Needs:** the upgraded phone above; a second MainNet account.
- **Steps:**
  1. From the second account, search for the upgraded phone's handle and send it a message.
  2. Reply from the upgraded phone.
- **Passes when:** the handle is found, and both messages arrive.

### bingle_ux_rn#222 the system log has no message text, handles or push tokens

- **Merged in:** bingle_ux_rn#222; first ships in the next MainNet App Store build. The engine's own fix is binglefoundation/bingle_rust#559, which `react-native-bingle-jsi` 0.3.42 doesn't have. Repeat the check on the first build that does.
- **Needs:** the upgraded phone above, connected to a Mac; a second MainNet account.
- **Steps:**
  1. In Console on the Mac, choose the phone, and turn on **Action > Include Info Messages** and **Action > Include Debug Messages**. Without them the check passes whatever the app logs.
  2. Start streaming, and filter on the process `bingle_ux`. Check that some lines appear when the app is opened.
  3. Open the app, then send and receive a message, each with a distinctive word.
  4. Search the streamed lines for both words, both handles and the string `token`.
- **Passes when:** neither word, neither handle and no push token appears.

### bingle_ux_rn#226 a production build is signed with the right entitlements

- **Merged in:** bingle_ux_rn#236. Checked on a TestNet App Store build (0.3.42); repeat it on the first MainNet one.
- **Needs:** the `.ipa` from the upload.
- **Steps:**
  1. Unpack it: `mkdir -p tmp/ipa_check && unzip -q -o <ipa> -d tmp/ipa_check`
  2. Read the entitlements: `codesign -d --entitlements - --xml tmp/ipa_check/Payload/bingle_ux.app | plutil -p -`
- **Passes when:** `aps-environment` is `production`, `com.apple.developer.devicecheck.appattest-environment` is `production`, the app group is `group.` followed by the bundle ID, and `get-task-allow` is false.

### #20 a build that doesn't set the key publishes no IPv6 endpoint on an IPv4-only network

- **Merged in:** bingle_ux_rn#245, and #20's change to leave the engine's default; `react-native-bingle-jsi` 0.4.1 turns the test on by default. The native IPv6 half passed on 0.4.1 (bingle_rust #587's check, 11 Dec): the test ran without the key. Only the IPv4-only half is left. Part of #20.
- **Needs:** a Debug build from a flavour whose environment file doesn't set `ipv6_triangle_test` (the generic flavour, on either network), on a device with an account, with its log visible (Xcode or Metro); an IPv4-only network (for example Wi-Fi with IPv6 turned off on the router, or a hotspot without IPv6).
- **Steps:**
  1. On the IPv4-only network, open the app and leave it in the foreground for two minutes.
  2. Search the log for `IPv6 triangle` and `endpoint6`, then send a message each way.
- **Passes when:** no `endpoint6` is published, and both messages arrive.

### bingle_ux_rn#211 the engine is told when the network changes

- **Merged in:** bingle_ux_rn#211; `react-native-bingle-jsi` 0.3.43 has `networkChange()`. The build must have run `npm run pod-install` after the merge, as NetInfo is a new native dependency. Without it the app still opens, and logs `NetInfo is not linked`.
- **Needs:** a Debug build on a device with an account, with Wi-Fi and cellular data, and its log visible (Xcode or Metro); a second account to message.
- **Steps:**
  1. Open the app on Wi-Fi, and check the log has no `NetInfo is not linked`.
  2. Turn Wi-Fi off, then on again, waiting for each connection.
  3. Switch to another app for a few seconds and back; then for more than 30 seconds and back.
  4. After each step, send a message to the second account.
- **Passes when:**
  - each switch between Wi-Fi and cellular logs `Network may have changed (connection type ...)` once;
  - the long app switch logs `Network may have changed (back from the background)` and the short one doesn't;
  - no `BingleJsi.networkChange() failed` is logged, and every message arrives.

### bingle_ux_rn#223 a new install registers, then asks for notifications

- **Merged in:** bingle_ux_rn#232 and bingle_ux_rn#233; first ships in the next MainNet App Store build. Optional: run it last, and only if a new MainNet account is wanted. A MainNet registration is permanent, costs the registration service funds, and is allowed once for each Apple Account.
- **Needs:** a device that has never had the app, on an Apple Account that hasn't registered; a second MainNet account.
- **Steps:**
  1. Install from TestFlight and open the app.
  2. Agree to the terms, register, and finish the recovery phrase steps.
  3. Allow notifications, close the app, and send it a message from the second account.
- **Passes when:** the terms are shown first, registration succeeds with no Algo shown, the notification prompt comes only after the recovery phrase steps, and the message brings a notification.
