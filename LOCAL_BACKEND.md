# Switching the Bingle backend: npm vs. local

The app talks to the Bingle Rust core through **`react-native-bingle-jsi`**, the JSI
bridge built from the `bingle_jsi` crate in
[bingle_rust](https://github.com/binglefoundation/bingle_rust). You can consume it two
ways:

- **npm (default):** the published package
  [`react-native-bingle-jsi`](https://www.npmjs.com/package/react-native-bingle-jsi),
  which ships prebuilt native binaries. Use this unless you're actively changing the
  bridge.
- **Local:** a `file:` dependency pointing at a `bingle_jsi` checkout on disk. Use this
  when developing the Rust/JS API alongside the app, so your changes are picked up
  without publishing to npm.

## Single source of truth

The **`react-native-bingle-jsi` entry in `package.json`** decides which mode you're in,
and everything else follows it automatically:

- **`metro.config.js`** — if the dependency is a `file:` path it watches and resolves
  that out-of-tree checkout; otherwise it stays clean and resolves from `node_modules`.
- **`scripts/resolve_jsi_dir.sh`** (used by `run_ios.sh --rebuild`) — requires a `file:`
  dependency and rebuilds *that* checkout's native libs. It errors in npm mode, so
  `--rebuild` is a local-mode-only operation.

So switching modes is really just: **edit that one dependency, reinstall, refresh pods,
and clear caches.**

## Switch to a local checkout

1. Get a `bingle_jsi` checkout on disk (part of the bingle_rust repo). Note its path,
   e.g. `~/dev/binglefoundation/bingle_rust/bingle_jsi`.

2. In `package.json`, point the dependency at it with a `file:` path **relative to the
   project root** (must be the `bingle_jsi` directory itself — the one containing
   `ts/index.ts`):

   ```jsonc
   "react-native-bingle-jsi": "file:../bingle_rust/bingle_jsi"
   ```

3. Reinstall so `node_modules` links to the checkout, then rebuild native libs + pods:

   ```sh
   npm install
   npm run run:ios -- --rebuild
   ```

   `--rebuild` resolves the `file:` path via `resolve_jsi_dir.sh`, runs the checkout's
   `scripts/build_ios.sh`, cleans `DerivedData`, and reinstalls pods against the local
   podspec. (If you only changed JS, a plain `npm run run:ios` is enough after the first
   `--rebuild`; native/Rust changes need `--rebuild` again.)

4. Clear stale caches and restart Metro (see [Clearing caches](#clearing-caches-when-switching)):

   ```sh
   npm start --reset-cache
   ```

Metro auto-detects the `file:` dependency and watches the checkout, so JS edits in
`bingle_jsi` hot-reload.

## Switch back to the npm version

1. In `package.json`, set the dependency back to the published version, the one that matches
   the bingle_rust release you build against (`npm view react-native-bingle-jsi version` shows
   the latest):

   ```jsonc
   "react-native-bingle-jsi": "^<version>"
   ```

2. Reinstall and refresh pods so CocoaPods picks up the prebuilt native binaries from the
   npm package:

   ```sh
   npm install
   npm run pod-install
   ```

3. Clear caches and restart Metro:

   ```sh
   npm start --reset-cache
   ```

> **Don't use `--rebuild` in npm mode.** `resolve_jsi_dir.sh` expects a `file:`
> dependency and will fail on a version string — that's intentional, since there's no
> local checkout to build.

## Clearing caches when switching

Switching changes where the module lives, so stale Watchman watches or Metro caches can
break the next run (a common symptom is Metro crashing on a watch of a path that no
longer exists). After changing modes, run:

```sh
watchman watch-del-all
watchman shutdown-server
rm -rf tmp/metro-cache tmp/metro-file-map
```

## Gotchas

- **Always `npm run pod-install` after a switch.** The local checkout and the npm package
  provide different podspecs; pods must be re-resolved or the native side won't match.
- **Keep versions aligned.** A local checkout should track the same version you'd use from
  npm (the version in `package.json`) to avoid API drift between the bridge and the app.
- **`file:` path points at `bingle_jsi` itself**, not the parent `bingle_rust` repo.
  `resolve_jsi_dir.sh` sanity-checks this by looking for `ts/index.ts`.
