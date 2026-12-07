# Bilocost Security — Telegram notifications

This module sends limited administrative alerts to one Telegram chat. It does not send customer phone numbers, email addresses, message contents, identity documents, OTPs, or payment credentials.

## 1. Create and protect the bot token

1. In Telegram, open the official **@BotFather** account.
2. Revoke the previously exposed token and generate a replacement.
3. Open a private chat with the Bilocost bot and send `/start`.
4. Never paste the replacement token into GitHub, source files, screenshots, or a ChatGPT conversation.

## 2. Store the token in Firebase Secret Manager

From a trusted terminal already authenticated to Google/Firebase, run:

```bash
firebase functions:secrets:set BILOCOST_TELEGRAM_BOT_TOKEN --project bilocost-a8136
```

Paste the new token only into the hidden interactive prompt. Do not append it to the command or shell history.

## 3. Deploy the Cloud Functions

The repository includes the GitHub Actions workflow `.github/workflows/firebase-functions.yml`. It deploys functions on a push to `main` affecting `functions/**`, or by manual dispatch.

The workflow expects the GitHub Actions secret `FIREBASE_SERVICE_ACCOUNT_BILOCOST_A8136` containing the service-account JSON. It deploys to Firebase project `bilocost-a8136`.

Alternatively, from a trusted terminal with Firebase CLI access:

```bash
cd functions
npm install
cd ..
firebase deploy --only functions --project bilocost-a8136
```

Do not deploy from an untrusted computer. Grant the deployment identity only the IAM permissions required for Cloud Functions, Artifact Registry/Cloud Build, and Secret Manager.

## 4. Discover and configure the Telegram chat

1. Ensure the administrator account has the Firebase Auth custom claim `admin: true`.
2. Invoke callable function `discoverBilocostTelegramChats` while signed in as that administrator.
3. Select the private chat ID corresponding to the bot conversation where `/start` was sent.
4. Invoke `configureBilocostTelegramChat` with that chat ID.
5. Invoke `testBilocostTelegram` and confirm the test message arrives.

The callable functions are admin-only. Do not expose these controls to ordinary users.

## 5. Verify events

Create a test order and a test report in a staging environment. Confirm the administrator receives one Telegram alert for each event. The order alert contains only its reference, item title, amount, and status; the report alert contains only its reference.

## Operational limitations

- This integration is an administrative alert channel, not a payment processor or fraud-prevention engine.
- Telegram delivery is best-effort. Function logs must be monitored for delivery failures.
- The bot token is stored as a Firebase secret and must be available to the deployed trigger functions.
- Telegram `getUpdates` discovery requires polling mode; if a webhook is configured for this bot, remove/disable it before using discovery.
- Never put a customer-facing delivery OTP, account recovery code, or identity document into Telegram.
