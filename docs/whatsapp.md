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
