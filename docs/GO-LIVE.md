# Going live: checklist

Written 22 Dec 2026. What has to happen before staff at Shilaj use Health1 Connect for real patients.

## 1. Put the app on the main address (needs the owner's OK)
- Merge pull request #1, then #2, into `main`. Vercel then builds the production site at the project's main address.
- The preview address is behind Vercel's own sign-in, so staff cannot use it; the main address is what staff open.
- The app finds the database by itself (public address and publishable key are built in). Only one setting is still missing in Vercel: `SUPABASE_SERVICE_ROLE_KEY` (Settings → Environment Variables, Production and Preview). Without it everything works except a patient opening a document file from their documents link.

## 2. Clear the demo data (needs the owner's OK)
- Shilaj holds demo patients (H1-00001031 onwards), demo wards, beds, chairs, doctors marked "(demo)" and seven demo logins (mobiles 90000 00090 to 96).
- `supabase/seed/demo/99_remove.sql` soft-deletes all of it and switches the demo logins off. Nothing real is touched; nothing is erased for good.
- The demo PIN appears in old commits: switch the demo logins off (the script does) even if the demo data is kept for training.

## 3. Real set-up in Settings (the unit head or app admin)
- **Places**: wards, beds, theatres, day-care chairs for Shilaj.
- **Doctors**: consultants with their speciality and OPD days.
- **Staff**: Settings → Staff, add each person (name, mobile), give a role in "Roles given to staff", then "Send PIN link". They open the link on their phone and set a 6-digit PIN.
- **Prices**: package prices, health-check plan prices, loyalty tier fees (all starting values today).
- **Times**: visiting hours, grievance time limits, target times (Settings → Target times) if Health1's differ.
- **Words to check**: call scripts and patient leaflets are drafts; tick "checked" when a team lead or doctor has read them.

## 4. Waiting on outside accounts (the app works without them)
- WhatsApp provider: until then staff send links (family updates, leaflets, passes, documents) by hand from their phone.
- DialShree: call logs are uploaded by hand.
- Meta / Google: leads come in through the website form, the landing pages and staff entry.
- Billing (HMIS): bills on loyalty cards are typed in; no revenue on dashboards.

## 5. First week
- Start with the front desk, call centre and follow-up desk at Shilaj; add the wards once beds are set up.
- Each morning, open Daily huddle; each week, the Staff scoreboard.
