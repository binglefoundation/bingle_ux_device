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

### #71 the app works with notifications declined (guideline 4.5.4)

- **Merged in:** nothing new: this checks the current behaviour before App Store submission (the private guidelines task, bingle_admin 43).
- **Needs:** a TestNet build of any flavour on an iPhone; `bingle_cli chat` on the Mac as a second account; for step 1, a phone where the app hasn't asked for notifications yet (a fresh install, or after **Settings, General, Transfer or Reset iPhone, Reset, Reset Location & Privacy**).
- **Steps:**
  1. On a fresh install, register or restore an account, and tap **Don't Allow** at the notifications prompt.
  2. Close the app. Send it a message from `bingle_cli chat`, wait a minute, then open the app.
  3. Turn notifications on in **Settings, Bingle Client, Notifications**, close the app, and send another message. Look at the notification on the lock screen.
- **Passes when:**
  - step 1 asks only once, after onboarding, and declining doesn't block anything or ask again;
  - in step 2, no notification appears, and the message shows within a few seconds of opening the app;
  - in step 3, the notification names no sender and shows no message text.

### #69 no reachability request to Google on iOS

- **Merged in:** the PR for #69; first ships in the next build of any flavour.
- **Needs:** a Debug build on an iPhone on the natlab Wi-Fi (its `capture` command sees the phone's DNS lookups), with mobile data off.
- **Steps:**
  1. Start the app and leave it connected in the foreground.
  2. On the Mac: `ssh richard@bung-pi4.local sudo natlab capture --seconds 180 --if lab port 53 2>&1 | grep -c clients3.google.com`
  3. During those three minutes, turn Wi-Fi off and on once, and check the log has `Network may have changed (…); telling the engine`.
- **Passes when:** step 2 prints `0`, where a build before #69 looks the name up about once a minute, and step 3 shows network changes are still reported.

### #56 a minor with Communication Limits on is stopped

- **Merged in:** the PR for #56; first ships in the next build of a flavour with `age_restrictions` `true`.
- **Needs:** the #54 setup below. The sandbox's Age Assurance scenarios don't set Communication Limits, so this needs a real child Apple Account in a Family Sharing group, with Screen Time's Communication Limits turned on by the organiser, signed in on a test iPhone in a region with requirements. Without one, the jest tests are the only check.
- **Steps:**
  1. Launch a Debug build of the flavour on the child's iPhone, and share the age range when asked.
  2. Turn Communication Limits off in Screen Time, and tap Check again.
- **Passes when:** step 1 shows "… can't be used with Communication Limits on" with Check again, and logs `Age range check: communicationLimits.`; step 2 opens the app.

### #54 the age check asks where the law requires it, and stops a user under 13

- **Merged in:** the PR for #54; first ships in the next build of a flavour with `age_restrictions` `true`.
- **Checked before merge:** on an iPhone 15 on iOS 27.2.1, with a MainNet Debug build of a flavour with `age_restrictions` on, and an existing account, on 18 December 2026. Steps 1 to 5 below passed. The sandbox showed no sheet to decline, so the declined screen is covered only by the jest tests.
- **Needs:**
  - an iPhone on iOS 26.4 or later, with Developer Mode on;
  - a Sandbox Apple Account, signed in only under Settings › Developer › Sandbox Apple Account (not as the iPhone's main Apple Account);
  - the Declared Age Range capability on the flavour's App ID (Certificates, Identifiers and Profiles);
  - a Debug build of the flavour, run from Xcode, with Metro started from the same checkout, so the app's log is visible. A MainNet build keeps the existing account; don't delete the app during the check, since that deletes the account.
- **The sandbox:** scenarios are under Settings › Developer › Sandbox Apple Account › Manage › Age Assurance ("Off", "User under 13", "User 13-15", "User 16-17", "User 18+", each with a significant-change outcome for #56). The sandbox reports a region with requirements only on the first launch after a scenario is chosen; after that it reports none. So before each step that needs requirements, choose Off and then the scenario.
- **Steps:**
  1. Choose User under 13 and launch: Apple's sheet (if shown) is answered by the scenario. The app shows "… is for ages 13 and over" with Check again, and logs `required true` and `Age range check: under13.`
  2. Choose Off then User under 13, and relaunch: still blocked with no sheet; the log shows `Age range check: under13, saved.`
  3. Choose Off then User 13-15, and tap Check again: the app opens; the log shows `Age range check: allowed.`
  4. Choose Off then User 13-15, and relaunch: the app opens with no sheet; the log shows `allowed, saved`.
  5. Choose Off and relaunch: the app opens; the log shows `required false`.
  6. The generic flavour on the same iPhone: no age calls in any scenario.
- **Passes when:** each step behaves as described, and the log shows only the requirements and the outcome, never the range's ages.

### #26 the engine is told about a Wi-Fi address change, including one made while the app is in the background

- **Merged in:** part 1 (a change NetInfo reports while the app is open) in #27; part 2 (a change made while the app is in the background, found by `NetInfo.refresh()` on return) in the PR for #26 part 2. Both first ship in the next build. On 0.4.4 (17 Dec 2026), on dual-stack Wi-Fi, the IPv4 changes in steps 2 and 3 logged nothing from the app, and the engine caught up through its own polling about 80 s later. Step 4, joining another Wi-Fi in Settings, is the case users hit. Steps 2 and 3 are a test device's way to change the address without a disconnect; in real use, IPv4 going while IPv6 stays mostly comes with a drop first.
- **Needs:** a TestNet Debug build of the generic flavour on an iPhone with no cellular data, run from Xcode, since the engine's `info` lines appear only in a Debug build's log; `npm run logs` on the Mac to read them; the natlab network lab, whose Wi-Fi network (the lab SSID) gives a known dual-stack network, plus a second Wi-Fi network the iPhone already knows (the home Wi-Fi).
- **Steps:**
  1. On the lab's Pi, run `sudo natlab preset dual`, and check `natlab status` shows IPv4 `home` and IPv6 `open`. Join the iPhone to the lab SSID, start the app signed in, and wait until the indicator shows the shield with a "6". Start `npm run logs -- --filter 'Network may have changed|Engine::network_change'`.
  2. In the iPhone's Wi-Fi settings for the lab SSID, set Configure IP to Manual with address 10.99.99.99, subnet mask 255.255.255.0 and no router, and save. Return to the app within 30 s. Run `npm run logs` again if it stopped, since Metro is reached over IPv4.
  3. Set Configure IP back to Automatic, and return to the app within 30 s.
  4. In Settings, join the home Wi-Fi, and return to the app within 30 s.
  5. With the app in the foreground, open Control Center, long-press the Wi-Fi button, and choose the lab SSID.
- **Passes when:**
  - steps 2, 3 and 4 each log `Network may have changed (wifi address changed); telling the engine` within a couple of seconds of the return, followed by the engine's `[Engine::network_change] rediscovering NAT64 and re-resolving STUN servers`, and not 80 s later from the engine's own polling;
  - step 5 logs the same pair while the app stays in the foreground (`connection type none to wifi` is also a pass, if iOS dropped the connection in between);
  - each change logs the app's line once, not twice, and no address appears in it.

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

### #13 a moderator reply shows as the moderators' conversation

- **Merged in:** the PR for #13; first ships in the next build. It can run on the same build as #17 above.
- **Needs:** a build with reporting on and a `report_handle` set, on an iPhone with an account that has received another account's message; the report account's monitor (bingle_ux_rn#158) to send from it.
- **Steps:**
  1. Long-press a received message, choose **Report**, and send the report. Check the conversation list.
  2. From the report account's monitor, send the reporting user a message, with the app open on the conversation list.
  3. Open the new conversation, and long-press the moderator's message.
  4. Search for the report account's handle.
- **Passes when:**
  - after step 1, no conversation with the report account appears;
  - in step 2, a conversation named "<app name> moderators", with a shield before the name, appears without a restart, previewing the moderator's message;
  - in step 3, the report from step 1 shows as "Report sent: a message from …", not JSON, under the moderators' name; the long-press offers no Report or Block, and the header menu has no Block;
  - in step 4, the search shows that same entry once, not the raw handle.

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
