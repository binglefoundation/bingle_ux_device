# Using Bingle

This guide walks through using the Bingle app end-to-end on **Algorand mainnet** (the default
network): setting up an Algorand wallet with a little ALGO, activating your Bingle identity by
funding it at register time, and confirming everything works by messaging an echo test user.

If you haven't built and installed the app yet, start with the [README](README.md).

> **Mainnet is the default.** The app ships configured for mainnet, so the ALGO you use here is
> real. See [Network selection](README.md#network-selection-mainnet--testnet) if you want to run
> against testnet instead.

## 1. Get an Algorand wallet and some ALGO

Your Bingle identity lives on Algorand, and activating it costs a small on-chain amount. You'll
fund the app's identity from your own wallet, so first you need a wallet holding a little ALGO.

> **Free as in beer (BYO glassware).** For a limited time Bingle itself is free — there is no
> per-message or subscription charge. You only ever cover Algorand's on-chain fees, so a tiny ALGO
> balance (well under 1 USD) is all you need to activate and use a handle.

A popular option is the [Pera Wallet](https://perawallet.app/) mobile app. For a quick,
low-friction setup — especially for the small amounts Bingle needs — [A-Wallet](https://www.a-wallet.net/)
is a simple web wallet that works right in the browser and is perfectly acceptable for small
balances.

> **Pera web is read-only.** [Pera's web app](https://web.perawallet.app/) can only *view*
> accounts, not sign transactions, so you can't send ALGO from it. Use the **Pera mobile app** if
> you want Pera, or use **[A-Wallet](https://www.a-wallet.net/)** in the browser.

Create a new account in whichever you choose:

- **A-Wallet (browser):** open [a-wallet.net](https://www.a-wallet.net/) and create a new account —
  no install needed. Save the recovery phrase somewhere safe.
- **Pera (mobile):** install Pera on iOS or Android and create a new account.

Then add a few ALGO to that account (under 1 USD is plenty):

- **buy with fiat** on a KYC exchange that lists ALGO — e.g. [Coinbase](https://www.coinbase.com/),
  [Kraken](https://www.kraken.com/) or [Binance](https://www.binance.com/) — and **withdraw to your
  wallet address**, or
- **swap crypto you already hold** on a decentralized exchange — e.g. the Algorand DEXs
  [Tinyman](https://tinyman.org/) and [Pact](https://www.pact.fi/) (aggregated by
  [Vestige](https://vestige.fi/)) — into ALGO in your account, or
- **swap crypto with no account** via an instant-exchange service such as
  [SimpleSwap](https://simpleswap.io/) — send a coin you already hold and receive ALGO at your
  address.

> **We don't endorse any of these services.** The wallets, exchanges and swap providers above are
> listed only as examples, not recommendations. Do your own due diligence before using any of them,
> and when trying one for the first time, move only a small amount.

Keep this wallet handy — you'll send ALGO from it in step 3.

## 2. Generate your Bingle identity

Launch the app. On first run you'll see the **Activate Bingle** screen.

1. Tap **Generate Keypair**. The app creates a fresh Algorand account and holds its private key on
   the device — this is your Bingle identity, separate from the funding wallet you set up above.
2. The screen then shows **Activation Required** with:
   - a **QR code**,
   - the identity's **Algorand address** (with a copy button), and
   - the exact **amount of ALGO** to send to reach the required balance.

The app polls the blockchain and advances automatically once the address is funded, so you can
leave this screen open while you complete the next step.

## 3. Fund your identity at register time

Send the shown amount of ALGO from your funding wallet to your Bingle identity's address. From the
Activation Required screen you can:

- **Scan the QR code** with a mobile wallet like Pera — it encodes the address and the exact
  amount, so you just confirm and send.
- Tap **Open in Algorand Wallet** to hand off to a wallet app via an `algorand://` deep link
  pre-filled with the address and amount.
- **Copy** the address and paste it into your wallet, then enter the amount manually — this is the
  path to use with a browser wallet like A-Wallet.

Send at least the amount shown. Once the transfer confirms on-chain (usually a few seconds), the
app detects the balance and moves on to handle registration.

## 4. Register your handle

When the account is funded, the screen changes to let you **register a handle**.

1. Enter the handle you want (e.g. `alice`). Handles are lowercase and matched loosely on
   punctuation.
2. Tap **Register Handle**. This registers the handle to your identity on-chain.
   - If the handle is already taken, registration fails **without spending**, and you'll be asked to
     pick another.

Once registration confirms, the app activates and you land on the **Chats** screen. The active
network (e.g. `mainnet`) is shown as a small label under your handle so you always know which
network you're on.

## 5. Test your connection with an echo user

Bingle runs two always-on **echo test users** that reply with whatever you send them. They're the
quickest way to confirm your identity is registered and messaging works end-to-end:

- **`echo-test-1`**
- **`echo-test-2`**

To try one:

1. On the **Chats** screen, use the search box to look up `echo-test-1`.
2. Select the result to start a conversation — the echo user is added to your contacts
   automatically.
3. Send any message. Within a moment you should receive the same text back.

If the echo comes back, your handle is live and peer-to-peer messaging is working. You can now
search for and message any other registered handle the same way.

> **Two echo users?** `echo-test-1` and `echo-test-2` are independent endpoints — handy for
> checking that you can hold more than one conversation at once, or as a second target if one is
> temporarily unreachable.

## Troubleshooting

- **"Waiting for funding…" never clears.** Confirm you sent at least the amount shown to the exact
  address on screen, on the same network the app is running (mainnet by default). Under-sending by
  even a fraction leaves you short of the required balance.
- **"Handle already in use."** Someone already registered that handle. Pick a different one — no
  ALGO is spent on a failed registration.
- **Echo user doesn't reply.** Check that the network label under your handle matches where you
  expect to be, and that you have connectivity. Try the other echo user (`echo-test-2`).

For deeper details on the underlying network and identity model, see the Rust core project,
**[bingle_rust](https://github.com/binglefoundation/bingle_rust)**.
