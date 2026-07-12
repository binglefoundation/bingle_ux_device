# Issue #15 — UX plan (Workstream B, bingle_ux_rn)

Fixes the app side of *"Algo balance shown incorrectly when semi-funded"*.
The rust/jsi side is already merged (bingle_rust #23, #24):

- `register_keypair` fails **fast** on a duplicate handle **before spending** (~0.04 ALGO no
  longer burned), and throws a typed `HandleTaken` error whose message contains
  `"Handle already in use"`.
- `keypairStatus().required_algo` is now the **top-up to reach adequate funding**
  (`REQUIRED_ALGO - balance`), not a flat 1.5.

## What already works (verify, don't rebuild)

- `src/screens/ActivationScreen.tsx:109` — `const fundAmount = requiredAlgo || 1.5;` already
  consumes `requiredAlgo`. With the rust change this is now the shortfall automatically.
- `src/screens/ActivationScreen.tsx:113-131` — `handleRegister` already catches the handle
  conflict (`error.message.includes('Handle already in use')`), shows an inline error, keeps
  the entered handle, and does **not** call `onActivated`.
- `__tests__/ActivationScreen.test.tsx` — already covers conflict → error shown → retry with a
  new handle → activate.

So the typed error and the top-up flow through with the existing code. The gaps below are the
actual work.

## Gap B1 — stale status/balance after a failed register (the title bug)

`handleRegister` (`ActivationScreen.tsx:113`) never re-queries status in its `catch`/`finally`.
After a failed attempt the screen keeps the pre-attempt `status`/`requiredAlgo`/`address` until
the next `BLOCKCHAIN_RETRY_INTERVAL` poll (`useEffect` at line 64), so the displayed
funding/balance state can be wrong right after the failure — exactly the reported symptom.

**Change:** after a failed `registerKeypair` (at least for non-`NoBlockchain` errors), re-query
`client.getKeypairStatus()` and update `status` / `requiredAlgo` / `address`. Extract the
status-fetch in the `useEffect` into a `refreshStatus()` callback and call it from both places
so there's one source of truth.

**Test (TDD):**
- `registerKeypair` rejects (non-handle error) → `getKeypairStatus` is called again and the
  screen re-renders with the refreshed `status`/`requiredAlgo` (e.g. `FUNDED` → `UNFUNDED` with a
  new top-up).

## Gap B2 — semi-funded funding amount + copy

With `requiredAlgo` now a delta, the UNFUNDED screen (`ActivationScreen.tsx:150-194`) asks for the
shortfall. Two tidy-ups:

- `fundAmount = requiredAlgo || 1.5` → use `requiredAlgo ?? 1.5` (nullish) so a legitimately small
  value is never clobbered by `||`, and round for display (e.g. `fundAmount.toFixed(2)`), since the
  delta can be `1.46`.
- Copy at line 154: make clear it's the amount **needed to reach the required balance** (top-up),
  not a fixed activation fee.

**Test (TDD):**
- status `UNFUNDED`, `requiredAlgo: 0.3` → the funding copy and the `algorand://…?amount=` URL use
  `0.3` (not `1.5`).

## Gap B3 — harden the handle-conflict detection (optional but recommended)

`ActivationScreen.tsx:123` and `client.ts` match on `error.message.includes(...)`. It works today
(the typed `HandleTaken` message still contains `"Handle already in use"`), but string-matching the
Display text is brittle.

**Change:** in `src/api/client.ts` `registerKeypair` (line 424), catch the jsi error and rethrow a
stable typed error (mirror the existing `NoBlockchain` pattern — `throw new Error('HandleTaken')`,
or a small `class HandleTakenError extends Error`). Then match on that in `ActivationScreen`. Keep
the `"Handle already in use"` fallback for one release so nothing regresses.

**Test (TDD):**
- `BingleJsi.registerKeypair` rejects with a `HandleTaken`-shaped error → `client.registerKeypair`
  rejects with the stable typed error; `ActivationScreen` shows the conflict message and stays on
  the FUNDED screen.

## Suggested order & files

1. B1 (`refreshStatus()` extraction + re-query on failure) — `src/screens/ActivationScreen.tsx`,
   `__tests__/ActivationScreen.test.tsx`. Highest value; directly fixes the title.
2. B2 (amount/copy) — same screen + scss/copy; add the amount assertion to the test.
3. B3 (typed error) — `src/api/client.ts` + screen + a `client.registerKeypair` test.

## Verification

- `npm test` (jest) green, including the new cases.
- Manual: fund an account to ~1.0 ALGO (below 1.5), confirm the activation screen requests only the
  ~0.5 shortfall; enter a handle already taken, confirm the conflict message shows, no balance is
  spent, and the displayed state stays consistent (no spurious flip) after the failure.

## Out of scope

- Deriving the funding target dynamically from live cost (min-balances + price + fees). The rust
  side keeps `REQUIRED_ALGO = 1.5` as the target; B only consumes `requiredAlgo`.
