# Issue #18 — UX plan (Workstream B, bingle_ux_rn)

*Error on send with no network; app then hangs on the initial spinner and never recovers.*

## Rust side (already done — bingle_rust PR #29)

- **A1**: `queue_message` no longer needs the blockchain — the sender's own handle is cached, so
  queuing a message succeeds offline (the background drain loop already retries delivery). The
  `NoBlockchain` thrown from the send path is gone.
- **A2**: `keypairStatus()` returns the **last-known** status during a transient
  `HostUnreachable` outage instead of throwing `NoBlockchain`, so an already-ACTIVE session stays
  ACTIVE through a blip (only a genuine first run with no cache still reports `NO_BLOCKCHAIN`).

Net effect: the two reported symptoms are largely fixed at the source. What remains on the app
side is defensive hardening plus the **spinner-recovery** bug, which is independent of the
network coupling.

## B1 — a failed send must not crash the chat screen

`src/screens/ChatScreen.tsx:211` `handleSend`:

```ts
try {
  await client.queueMessage(handle, textToSend);
  await fetchData();
} catch (error) {
  setInputText(textToSend);
  showBoundary(error);          // ← any error tears down the screen via ErrorBoundary
}
```

With A1, `queueMessage` no longer throws `NoBlockchain`, so the common case is fixed. But
`showBoundary(error)` on *any* failure is still fragile — a transient send hiccup should leave
the message pending (the drain loop retries) rather than crash to `ErrorScreen`.

- Change: on a transient/`NoBlockchain` error, keep the typed text or leave the message pending
  and surface an inline, non-fatal notice; reserve `showBoundary` for genuinely fatal errors.
- 🔴 Test: `queueMessage` rejects with a transient error → no `ErrorBoundary`, the message stays
  pending/recoverable.

## B2 — recover from the spinner instead of hanging (the main remaining bug)

`App.tsx`:
- `isActivated` starts `null` → renders the spinner (`App.tsx:130`).
- `checkActivation()` runs **once**, on mount (`useEffect(() => { checkActivation(); }, [])`,
  `App.tsx:114`).
- The `ErrorBoundary` `onReset` (`App.tsx:120`) sets `isActivated(null)` and
  `blockchainError(false)` but **never re-runs `checkActivation()`**.

So after any ErrorBoundary reset the app sits on the spinner forever, and nothing re-checks when
the network returns — exactly "hangs on the initial spinner, no further logs after the STUN poll".

- Change:
  1. Re-run `checkActivation()` from `onReset` (so a reset always re-resolves to a screen).
  2. While `isActivated === null`, run a bounded retry (reuse `BLOCKCHAIN_RETRY_INTERVAL`) so the
     spinner can never be terminal.
  3. Optionally re-check on connectivity restore (RN `NetInfo`) for faster recovery.
- 🔴 Test: after `onReset`, `checkActivation` is invoked and, once `getKeypairStatus` resolves,
  the app leaves the spinner (renders ActivationScreen / conversation list).

## B3 — don't blank an active session on a transient blip (mostly covered by A2)

`client.ts getKeypairStatus` (`src/api/client.ts:402`) emits `bingle:blockchainError` on a
`NoBlockchain` result, and `App.tsx:99` flips the whole app to `BlockchainErrorScreen`.

With A2, `keypairStatus()` no longer returns `NoBlockchain` for an already-known account, so this
path stops firing mid-session. Remaining hardening:
- Only route to `BlockchainErrorScreen` from the **activation / first-run** flow, not from an
  already-ACTIVE session; treat a mid-session blip as "keep going, messages queue".
- 🔴 Test: an ACTIVE session that receives a one-off `NO_BLOCKCHAIN` poll does not unmount the
  conversation list.

## Suggested order

B2 (spinner recovery — the real remaining bug) → B1 (don't crash on a transient send error) → B3
(guard the active session). Each with the red test first.

## Verification

- `npm test` green including the new cases.
- Manual repro: airplane-mode → send a message (stays "Sending", no error dialog, queued) →
  restore network → the message delivers and the app never sticks on the spinner or the blockchain
  error screen.
