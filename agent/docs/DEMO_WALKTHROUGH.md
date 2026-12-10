# PayProof Demo Walkthrough

A complete, reproducible demo package for the Aevum Builder Challenge #1 submission: storyboard,
narration, per-scene recording instructions, a caption-only variant, safety rules, and the tools
available on this machine.

The demo must show the **real application on QDay Aevum testnet** with a **real tUSD8 testnet
payment**. No fabricated transactions, no mocked explorer pages, no edited-in success screens.

---

## Pre-demo checklist

1. PostgreSQL is running: `npm run db:status` (starts it if needed: `npm run db:start`).
2. API + SPA are running: `npm run dev` (API `:4000`, SPA `:5173`).
3. The payment watcher is running in its own terminal:
   `QDAY_WATCHER_ENABLED=true npm run worker:payments -w server`
   (The API does **not** start it. Without it the invoice never leaves PENDING.)
4. Merchant account exists and is signed in; a merchant wallet is linked (SIWE).
5. A **separate customer browser profile** has MetaMask installed, is on QDay Aevum (chain 44005),
   and holds enough tUSD8 testnet tokens to pay the invoice.
6. QDay Explorer (`https://explorer-test.qday.info`) is open in a tab for the transaction reveal.
7. Notifications are off; bookmarks bar hidden; no personal tabs, email addresses, or secrets on
   screen. Use a dedicated browser window/profile for the recording.
8. Invoice amount is a round, readable number, e.g. `12.5 tUSD8`.

Recording resolution: 1920×1080 (or 2880×1800 on this HiDPI machine, downscaled to 1080p in
editing). Keep the browser zoom at 100–110% so text is legible.

---

## A. Demo storyboard

| #   | Scene                                           | Purpose                                         | Length    |
| --- | ----------------------------------------------- | ----------------------------------------------- | --------- |
| 1   | Title / landing page                            | Introduce PayProof and the problem              | 0:00–0:20 |
| 2   | Merchant login and dashboard                    | Show a real account and the merchant workspace  | 0:20–0:40 |
| 3   | Wallet page: link merchant wallet               | Show SIWE ownership proof, never a private key  | 0:40–1:05 |
| 4   | Create invoice                                  | Show amount, recipient snapshot, expiry         | 1:05–1:30 |
| 5   | Invoice detail + public link                    | Show the customer-facing link and PENDING state | 1:30–1:45 |
| 6   | Public page as customer                         | Show allow-listed facts, no customer data       | 1:45–2:05 |
| 7   | Connect customer wallet                         | MetaMask connect + QDay network check           | 2:05–2:35 |
| 8   | Pay in tUSD8                                    | Exact amount, explicit wallet approval          | 2:35–3:00 |
| 9   | Transaction on QDay Explorer                    | Prove the payment is real on-chain              | 3:00–3:20 |
| 10  | PayProof detects and confirms; verified receipt | Watcher matches + confirmations → PAID          | 3:20–3:50 |
| 11  | Outro                                           | Architecture recap and where to find the code   | 3:50–4:10 |

---

## B. Narration script (AI voiceover, ~4 minutes)

> **Scene 1.** Every invoice payment has the same question behind it: did the money actually
> arrive? PayProof answers it on-chain. It is an invoice verification app built on QDay Aevum.
>
> **Scene 2.** Here is the merchant side. A business signs in, and the dashboard shows its
> invoices, its linked wallets, and its payment activity.
>
> **Scene 3.** To receive payments, the merchant links a business wallet. PayProof asks the wallet
> to sign a one-time SIWE message, which proves ownership of the address. The app never sees a
> private key or a seed phrase.
>
> **Scene 4.** Next, the merchant creates an invoice: an amount in tUSD8, a short description, and
> an expiry date. PayProof freezes the invoice content, snapshots the receiving wallet, and
> generates a public verification link.
>
> **Scene 5.** The invoice starts as PENDING. Its detail page shows exactly what the customer will
> see, and no payment is claimed until the chain confirms one.
>
> **Scene 6.** The customer opens the public link in a separate browser profile. They see the
> issuer, the amount, the receiving address, and the expiry. Nothing else: no customer records, no
> internal identifiers.
>
> **Scene 7.** The customer connects their own wallet, here MetaMask. PayProof checks that it is on
> QDay Aevum, chain 44-0-0-5, and offers to switch networks if it is not.
>
> **Scene 8.** The page shows the exact ERC-20 transfer, amount, and recipient before anything is
> sent. The customer approves it in their wallet. PayProof never signs for them.
>
> **Scene 9.** The transaction is real. Here it is on QDay Explorer: the tUSD8 transfer, the
> recipient, and the confirmed block.
>
> **Scene 10.** Meanwhile, PayProof's payment watcher has been reading QDay logs. It matches the
> transfer by recipient, token, and the exact base-unit amount, waits for the required twelve
> confirmations, and only then marks the invoice PAID. The customer sees a verified receipt with
> the transaction hash, and the merchant sees the same status.
>
> **Outro.** PayProof: invoices that verify themselves on-chain. The full source, tests, and
> documentation are in the repository.

Pause 1–2 seconds at each scene transition. Keep sentences short; do not exaggerate.

---

## C. Recording instructions per scene

Record each scene as a separate clip so a mistake only costs one take. Start each clip 1–2 seconds
before the action and hold 2 seconds after it.

### Scene 1: Title (20 s)

- **Screen:** Landing page at `http://localhost:5173`.
- **Action:** Scroll slowly from hero to the feature section. No clicks.
- **Visible:** PayProof name, tagline, a clean browser with no bookmarks bar.
- **Hide:** Tabs, bookmarks, OS notifications, user avatar.
- **Narrator:** "Every invoice payment has the same question behind it: did the money actually
  arrive? PayProof answers it on-chain."
- **Duration:** 0:00–0:20.

### Scene 2: Merchant login and dashboard (20 s)

- **Screen:** `/login`, then `/app` dashboard.
- **Action:** Log in as the merchant, wait for the dashboard, hover the invoice stat cards.
- **Visible:** Merchant email (use a demo address such as `demo@payproof.test`), invoice counters.
- **Hide:** Real personal email, password (type it quickly or pre-fill; blur before submitting if
  recorded), browser autofill dropdown.
- **Narrator:** "Here is the merchant side. A business signs in, and the dashboard shows its
  invoices, its linked wallets, and its payment activity."
- **Duration:** 0:20–0:40.

### Scene 3: Link merchant wallet (25 s)

- **Screen:** `/app/wallets`.
- **Action:** Click "Link wallet", approve MetaMask connect, sign the SIWE message, show the
  linked wallet row with "Active" badge.
- **Visible:** Wallet address (truncated is fine), Active status, "Proof, not just an address"
  info card.
- **Hide:** MetaMask account menu, balances, any other account in the wallet.
- **Narrator:** "To receive payments, the merchant links a business wallet. PayProof asks the
  wallet to sign a one-time SIWE message, which proves ownership of the address. The app never
  sees a private key or a seed phrase."
- **Duration:** 0:40–1:05.

### Scene 4: Create invoice (25 s)

- **Screen:** `/app/invoices/new`.
- **Action:** Fill amount `12.5`, description "Design retainer", leave default expiry, submit.
  Show the success state and the new invoice row.
- **Visible:** Filled form, PENDING badge after creation.
- **Hide:** Customer email/name fields if you prefer not to show them; anything personal.
- **Narrator:** "Next, the merchant creates an invoice: an amount in tUSD8, a short description,
  and an expiry date. PayProof freezes the invoice content, snapshots the receiving wallet, and
  generates a public verification link."
- **Duration:** 1:05–1:30.

### Scene 5: Invoice detail + public link (15 s)

- **Screen:** `/app/invoices/:id`.
- **Action:** Copy the public verification link. Do not open it yet.
- **Visible:** PENDING status, amount, recipient, public ID, copy button.
- **Hide:** Customer details if present.
- **Narrator:** "The invoice starts as PENDING. Its detail page shows exactly what the customer
  will see, and no payment is claimed until the chain confirms one."
- **Duration:** 1:30–1:45.

### Scene 6: Public page as customer (20 s)

- **Screen:** Open the copied link in the **second browser profile** (customer).
- **Action:** Scroll slowly through the invoice record card.
- **Visible:** Issuer name, amount, receiving address, chain, expiry, content hash.
- **Hide:** Merchant session tabs; use a separate window so the merchant session is not visible.
- **Narrator:** "The customer opens the public link in a separate browser profile. They see the
  issuer, the amount, the receiving address, and the expiry. Nothing else: no customer records, no
  internal identifiers."
- **Duration:** 1:45–2:05.

### Scene 7: Connect customer wallet (30 s)

- **Screen:** Same public page, customer profile with MetaMask.
- **Action:** Click "Connect wallet", approve in MetaMask. If the wallet is on another network,
  show the "Wrong network" alert and click "Switch to QDay Aevum Testnet", approving the switch
  (and the add-network prompt if it appears).
- **Visible:** Connected address, network name and chain ID, the switch prompt.
- **Hide:** Wallet balances, account list, other extensions.
- **Narrator:** "The customer connects their own wallet, here MetaMask. PayProof checks that it is
  on QDay Aevum, chain 44-0-0-5, and offers to switch networks if it is not."
- **Duration:** 2:05–2:35.

### Scene 8: Pay in tUSD8 (25 s)

- **Screen:** Public page with connected wallet.
- **Action:** Click "Pay 12.5 tUSD8", show MetaMask's confirmation popup with the exact amount and
  recipient, approve. Wait for "Payment submitted" and the transaction hash to appear.
- **Visible:** Exact amount and recipient in the wallet popup, submitted hash, polling notice.
- **Hide:** Gas balance details if sensitive; never show a seed phrase or "reveal private key".
- **Narrator:** "The page shows the exact ERC-20 transfer, amount, and recipient before anything
  is sent. The customer approves it in their wallet. PayProof never signs for them."
- **Duration:** 2:35–3:00.

### Scene 9: QDay Explorer (20 s)

- **Screen:** Explorer tab: `https://explorer-test.qday.info/tx/<hash>`.
- **Action:** Open from the invoice page's "View on explorer" link (preferred) or paste the real
  hash. Scroll to the token transfer section.
- **Visible:** Real transaction hash, block, tUSD8 transfer to the merchant address, success
  status.
- **Hide:** Nothing sensitive on explorer; keep the URL bar visible for credibility.
- **Narrator:** "The transaction is real. Here it is on QDay Explorer: the tUSD8 transfer, the
  recipient, and the confirmed block."
- **Duration:** 3:00–3:20.

### Scene 10: Detection, confirmation, verified receipt (30 s)

- **Screen:** Public invoice page + watcher terminal (side by side or cut).
- **Action:** Show the watcher log line for the completed pass, then the page auto-refreshing to
  PAID / "Verified paid" with the receipt details and the merchant side showing the same status.
- **Visible:** `Payment watcher pass completed` log, PAID badge, paid-at timestamp, transaction
  hash, confirmation state.
- **Hide:** Anything in the terminal other than the watcher lines (clear the terminal first).
- **Narrator:** "Meanwhile, PayProof's payment watcher has been reading QDay logs. It matches the
  transfer by recipient, token, and the exact base-unit amount, waits for the required twelve
  confirmations, and only then marks the invoice PAID. The customer sees a verified receipt with
  the transaction hash, and the merchant sees the same status."
- **Duration:** 3:20–3:50.

### Scene 11: Outro (20 s)

- **Screen:** Architecture diagram from `docs/PHASE_TWO_ARCHITECTURE.md` or a simple slide.
- **Action:** Static or slow zoom.
- **Narrator:** "PayProof: invoices that verify themselves on-chain. The full source, tests, and
  documentation are in the repository."
- **Duration:** 3:50–4:10.

---

## D. Captions (no-narration version)

Use these as on-screen text cards or subtitles. One caption per scene, maximum two lines.

1. **PayProof** — invoice payments, verified on-chain on QDay Aevum.
2. **Merchant workspace** — invoices, wallets, and payment activity in one dashboard.
3. **Wallet ownership is proven** with a one-time SIWE signature. No keys, no seed phrases.
4. **Create an invoice** in tUSD8 with an expiry and a frozen content hash.
5. **PENDING means unpaid.** The invoice only changes when the chain confirms a payment.
6. **Public verification link** — issuer, amount, recipient, expiry. No customer data.
7. **Customer connects their own wallet** on QDay Aevum (chain 44005).
8. **Exact ERC-20 transfer** — amount and recipient reviewed before wallet approval.
9. **Real transaction** on QDay Explorer: tUSD8 transfer, confirmed block.
10. **Watcher matches recipient + token + exact amount**, waits 12 confirmations, marks **PAID**.
11. **PayProof** — invoices that verify themselves on-chain.

---

## E. Demo safety

- Use **QDay Aevum testnet only** (chain 44005, tUSD8 at
  `0x456569838f1d43009A91ebA4263147Afd7233483`). Never use real funds.
- The completed-payment scene must use a **real successful testnet payment** that is visible on
  QDay Explorer. Never fabricate a transaction, fake an explorer page, or edit a success screen.
- If a take fails, re-record; do not cut in a different transaction than the one shown.
- Do not display: private keys, seed phrases, passwords, `.env` contents, API keys, session
  cookies, personal email addresses, or unrelated browser tabs.
- Use dedicated demo accounts and a throwaway customer wallet funded only with testnet tokens.
- The demo must be reproducible: follow the same steps again with a fresh invoice and get the
  same states. Document any manual step (e.g. waiting for confirmations) in the video.
- Confirmations take time: with a 15 s watcher poll and 12 confirmations, expect a short wait.
  Keep the clip honest by speeding up only idle waiting, with a visible "waiting for
  confirmations" caption, never by skipping the watcher output.

---

## F. Recording and editing tools on this machine

Checked availability:

| Tool                       | Status                   | Use                                                                |
| -------------------------- | ------------------------ | ------------------------------------------------------------------ |
| `ffmpeg` 8.0               | Available                | Cut, concatenate, downscale to 1080p, burn captions, mux voiceover |
| Google Chrome              | Available                | The app, MetaMask, and QDay Explorer                               |
| `gh`                       | Available, authenticated | Upload the finished video as a GitHub release asset if needed      |
| OBS / wf-recorder / Kooha  | **Not installed**        | Screen capture                                                     |
| espeak / piper / local TTS | **Not installed**        | Voiceover                                                          |

This session runs on **Wayland**, where `ffmpeg` alone cannot capture the screen. Practical options:

1. **GNOME built-in screencast** (no install): press `Ctrl+Alt+Shift+R`, record, press again to
   stop. The file lands in `~/Videos`. Then edit with `ffmpeg`.
2. **OBS Studio** (recommended for scene switching; requires installing, ask first):
   `sudo apt install obs-studio` on Ubuntu, capture "Screen (PipeWire)".
3. **wf-recorder** (lightweight Wayland capture; requires installing):
   `wf-recorder -f demo.mp4` while recording.

Voiceover options:

- Generate the narration with an external AI voice service (e.g. ElevenLabs or the voice tool you
  already use), export a WAV/MP3, and mux it with `ffmpeg`.
- Or publish the caption-only cut: the captions in section D are written to stand alone.

Example `ffmpeg` assembly (fill in real filenames):

```bash
# Concatenate scene clips (same resolution/fps first)
printf "file 'scene01.mp4'\nfile 'scene02.mp4'\n..." > list.txt
ffmpeg -f concat -safe 0 -i list.txt -c copy demo-raw.mp4

# Downscale a HiDPI capture to 1080p
ffmpeg -i demo-raw.mp4 -vf scale=1920:-2 -c:v libx264 -crf 20 demo-1080p.mp4

# Mux the AI voiceover
ffmpeg -i demo-1080p.mp4 -i voiceover.wav -c:v copy -c:a aac -shortest demo-final.mp4

# Burn caption-only subtitles (SRT)
ffmpeg -i demo-1080p.mp4 -vf "subtitles=captions.srt" -c:a copy demo-captions.mp4
```

Honest limitation: this package does **not** include a rendered video file. It provides the
storyboard, script, captions, and recording instructions; the recording itself needs the real
application, a funded customer wallet, and a screen-capture tool.
