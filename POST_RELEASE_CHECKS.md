# Post-release checks

Checks that need a released build: a production-signed app on a real device. Continuous integration (CI) can't cover them.

## How to use this list

- **Adding a check:** a pull request (PR) that leaves a check for after release adds an entry here, in the same PR. Write it in the PR description as "Part of #N" so the issue stays open.
- **Running a check:** one release build covers every entry below, in the order given, so later ones reuse earlier installs. Run the upgrade checks before any check that needs a new install.
  - If it passes, post the result (version, build number, device and iOS version) on the issue, then remove the entry in a PR. Close the issue when nothing else is left on it.
  - If it fails, post what happened on the issue and keep the entry.
- **Entry format:** `### #N short title`, then **Merged in**, **Needs**, **Steps** and **Passes when**.
- **App Store build** means a flavour signed with `--appstore`, here installed from TestFlight. The entries need one that registers for push. The generic flavour doesn't, so its builds can't run those checks.
- **Never test with the only copy of an account.** Export the recovery phrase first. A build for the other network replaces the app and hides the account, so install only a MainNet build over a MainNet one. Deleting the app keeps the account key in the Keychain, and a reinstall offers it ("Welcome back"), but the conversations are lost.
- **The sandbox's Age Assurance scenarios** (Settings › Developer › Sandbox Apple Account) apply to development-signed builds only. A TestFlight build gets the real Apple Account's answer, so check age paths on a Debug build.

## Waiting for a release

### #56 a minor with Communication Limits on is stopped

- **Merged in:** the PR for #56; first ships in the next build of a flavour with `age_restrictions` `true`.
- **Needs:** a Debug build of such a flavour, run from Xcode with Metro, so the app's log is visible; the Declared Age Range capability on the flavour's App ID; an iPhone on iOS 26.4 or later. The sandbox's Age Assurance scenarios don't set Communication Limits, so this needs a real child Apple Account in a Family Sharing group, with Screen Time's Communication Limits turned on by the organiser, signed in on the test iPhone in a region with requirements. Without one, the jest tests are the only check.
- **Steps:**
  1. Launch the Debug build on the child's iPhone, and share the age range when asked.
  2. Turn Communication Limits off in Screen Time, and tap Check again.
- **Passes when:** step 1 shows "… can't be used with Communication Limits on" with Check again, and logs `Age range check: communicationLimits.`; step 2 opens the app.

### #17 the connection indicator shows the family: "6" on IPv6, "4" on IPv4 only

- **Merged in:** the PR for #17; first ships in the next build. Needs `react-native-bingle-jsi` 0.4.2 or later.
- **Failed on 0.4.5 (552), 21 Dec 2026,** on two engine findings, bingle_rust #723: a message over IPv6 to a recipient on another relay showed as failed for 3 minutes, and on NAT64 the IPv4 row lagged about a minute. The indicator itself was right on all three networks. Run again on a build with #723's fix.
- **Needs:** a Debug build of either network on an iPhone with an account, with mobile data off; the natlab lab Wi-Fi, whose presets `dual`, `nat64` and `v4only` give the three networks (turn Wi-Fi off and on after each); a second account on a different relay from the phone (compare `bingle_cli`'s `registered relay` line with the phone's).
- **Steps:**
  1. On `dual`, open the app and wait for the indicator at the top left of the conversation list to stop showing "Checking network…" (the grey question mark). Tap it.
  2. On `nat64`, wait for the indicator to settle, and tap it.
  3. On `v4only`, wait for the indicator to settle, and tap it.
  4. On each network, send three messages each way with the second account.
- **Passes when:**
  - on `dual` the icon carries a "6", and the popover's IPv4 and IPv6 rows both show a connection (neither "No connection", "No IPv6" nor "Checking");
  - on `nat64` the icon carries a "6", and the IPv4 row reads "Through NAT64 (IPv6-only network)" within a few seconds of settling;
  - on `v4only` the icon carries a "4", and the IPv6 row reads "No IPv6" or "No connection";
  - the icon is never the red "No connection" while messages go through, and every message arrives promptly, none shown as failed.

### bingle_ux_rn#223 a new install registers, then asks for notifications

- **Merged in:** bingle_ux_rn#232 and bingle_ux_rn#233; first ships in the next MainNet App Store build. Optional: run it last, and only if a new MainNet account is wanted. A MainNet registration is permanent, costs the registration service funds, and is allowed once for each Apple Account.
- **Needs:** a device that has never had the app, on an Apple Account that hasn't registered; a second MainNet account.
- **Steps:**
  1. Install from TestFlight and open the app.
  2. Agree to the terms, register, and finish the recovery phrase steps.
  3. Allow notifications, close the app, and send it a message from the second account.
- **Passes when:** the terms are shown first, registration succeeds with no Algo shown, the notification prompt comes only after the recovery phrase steps, and the message brings a notification.
