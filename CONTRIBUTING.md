# Contributing

Thanks for helping with Bingle's app. This page covers building it, the checks a pull request must pass, and how changes reach a release.

## Building

You need Node 22 or later, and for iOS, Xcode with CocoaPods. The [README](README.md#getting-started) has the details, including how to use your own Apple team and bundle ID.

```sh
npm run setup
```

This installs the npm dependencies and runs `pod install`. The messaging engine comes prebuilt in the `react-native-bingle-jsi` npm package. To build it from a [bingle_rust](https://github.com/binglefoundation/bingle_rust) checkout instead, see [LOCAL_BACKEND.md](LOCAL_BACKEND.md).

Then start Metro with `npm start`, and run the app with `npm run ios`. Android isn't supported yet.

## Checks

A pull request must pass both checks, locally and in CI:

```sh
npx jest
npm run quality:strict
```

- **jest** runs the test suite. Put tests in `__tests__/`, and add or update tests for any change in behaviour.
- **`quality:strict`** runs Prettier, ESLint and the TypeScript compiler, and fails on any warning. `bash scripts/run_quality_checks.sh fix` fixes formatting and lint problems where it can.

CI also runs an `npm audit` gate, which fails on a high or critical advisory.

## Branches and pull requests

- `staging` is the default branch. Branch from it, and open your pull request against it.
- `deployed` holds what has been released. A release promotes `staging` to it.
- Keep each pull request to one change. Describe the problem, what you changed and how you tested it.
- Link the issue the pull request addresses, and say what's left if it doesn't close it.
- Use the [Conventional Commits](https://www.conventionalcommits.org/) form for titles, for example `fix(chat): keep the draft when the app is backgrounded`.
- Changes that need a check on a device after release go in [POST_RELEASE_CHECKS.md](POST_RELEASE_CHECKS.md), in the same pull request.

## Security problems

Don't open a public issue or pull request for a vulnerability. [SECURITY.md](SECURITY.md) explains how to report one privately.

## Licence

By contributing, you agree that your contribution is licensed under this repository's [licence](LICENSE): MIT for code, and CC BY 4.0 for changes to the Bingle logo files listed in [LICENSE-ASSETS.md](LICENSE-ASSETS.md).
