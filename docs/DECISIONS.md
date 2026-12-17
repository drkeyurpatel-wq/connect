# H1 Connect — decisions

Choices made where the plan was silent or two parts pulled apart. Newest first.

## 17 Dec 2026

- **`public.appointments` is treated as a website table.** The brief lists it with the prototype CRM tables, but it was created by the website-forms migration, takes anonymous inserts from the site and relays to LeadSquared. It is left untouched.
- **Old form addresses stay as they are for now.** `/api/public/leads` and `/api/webhooks/website-form` keep writing to `public.leads` until the Phase 1 intake replaces them, so "website API routes stay working" holds through Phase 0.
- **Event payloads carry ids, never names or mobile numbers.** The plan says events carry "a small payload"; keeping personal details out lets other Health1 software read events without a second layer of masking.
- **Retry gaps for webhooks are 1, 5, 15, 60 and 240 minutes.** The plan fixes 5 attempts and back-off but no timings.
- **API keys carry scopes and an optional centre limit.** The plan says "keys per integration"; scopes keep a billing key from reading leads.

Open points waiting for the owner are in `docs/AUDIT.md`, section 7.
