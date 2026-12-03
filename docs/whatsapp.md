# WhatsApp Business Platform + coexistence: what to prepare

Coexistence (keeping the WhatsApp Business mobile app while using Cloud API on the same number)
is only available through Meta's Embedded Signup, run by a Tech Provider or Solution Partner.
Pasting a token by hand does not give coexistence.

Start these now; they take the longest and do not depend on code:

1. Meta Business portfolio for the SaaS company, with business verification completed.
2. A Meta app (type Business) with the WhatsApp product, owned by that portfolio.
3. Enrol as a Tech Provider; complete App Review for `whatsapp_business_management`
   and `whatsapp_business_messaging`, plus Access Verification.
4. Create an Embedded Signup configuration with WhatsApp Business app onboarding enabled.
5. Set the webhook URL to `https://<domain>/api/webhooks/meta` with `META_WEBHOOK_VERIFY_TOKEN`.

Known limits to design around (verify against Meta's current docs before release):

- A coexistence number has a fixed throughput of 20 messages per second.
- Messages sent from the mobile app arrive as `smb_message_echoes` webhooks and must be shown
  in the CRM timeline without being re-sent.
- Eligibility depends on Meta (country, app version, number history).

Reference: https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users

## What is built now

- Super admin screen: Meta app card (App ID, App Secret, verify token). The webhook URL is `https://<domain>/api/webhooks/meta`; subscribe the `messages` field (and `smb_message_echoes`, `history`, `smb_app_state_sync` once coexistence is enabled).
- Company Settings: manual WhatsApp connection (Phone number ID, WABA ID, access token). The token is verified against Meta and stored encrypted.
- Inbox: conversations, replies inside the 24-hour window, approved templates outside it, delivery receipts.

Still to do after Meta approves the app: Embedded Signup (one-click connect with coexistence), contact and history sync within 24 hours of onboarding, media download, long-lived system-user tokens.

## Embedded Signup (one-click connect, coexistence)

Built: the "Connect a WhatsApp Business account" button in company Settings. It loads Meta's SDK, runs Embedded Signup
(`featureType: whatsapp_business_app_onboarding`, `sessionInfoVersion: 3`), exchanges the code for the business token,
subscribes the app to the account, registers the number only when it is not an app number, then requests contact and
history sync. Webhook fields handled: `messages`, `smb_message_echoes`, `smb_app_state_sync`, `history`.

Setup in the Meta app (once):
1. Facebook Login for Business > Configurations > Create from template > "WhatsApp Embedded Signup Configuration With 60 Expiration Token". Copy the configuration ID into the super admin "Meta app" card.
2. Facebook Login for Business > Settings > Client OAuth settings: Client OAuth login, Web OAuth login, Enforce HTTPS, Embedded Browser OAuth Login, Strict Mode and Login with the JavaScript SDK = Yes; add `https://<domain>/` to Allowed domains and Valid OAuth redirect URIs.
3. WhatsApp > Configuration (webhooks): also subscribe `smb_message_echoes`, `smb_app_state_sync`, `history`, `account_update`.

Not yet verified against Meta's live flow (only against a local stand-in for the API).
