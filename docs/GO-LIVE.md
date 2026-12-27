# Going live: checklist

Written 26 Dec 2026. What has to happen before staff use Health1 Connect for real patients. One hospital first, then the next.

## 1. Settings outside the app
- Vercel → Settings → Environment Variables, for Production and Preview:
  - `SUPABASE_SERVICE_ROLE_KEY`: without it a patient cannot open a document from the link. Everything else works.
  - `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL`: only for long questions and for wording. Without them the rules-based parts work.
- Supabase → Authentication: sign-up by e-mail off, protection against known passwords on.
- Supabase → Settings → Compute: the database runs on the smallest paid size (1 GB of memory, processors shared with other customers). That is enough for the first hospital. **Before all six hospitals work with it, take "Large"** (8 GB, two processors of its own, about 110 US dollars a month in December 2026; the change stops the database for about two minutes, so do it at night). Watch it at Supabase → Observability: when the processor is above 60 % during the day, it is time. A paid change, so the owner decides.

## 2. Clear the demo data (needs the owner's OK)
- Shilaj holds demo patients, wards, beds, chairs, doctors marked "(demo)" and seven demo logins (mobiles 90000 00090 to 96).
- `supabase/seed/demo/99_remove.sql` hides all of it and switches the demo logins off. Nothing real is touched; nothing is erased for good. Run as it stands it only tries, and lists what would go.
- **Everything entered with a demo login goes too**, also a real patient or a real doctor. So nobody enters real people with a demo login, and the list of what was entered by hand is read before it is done.
- The owner's own login has to be ready first: afterwards no demo login works any more.
- The demo PIN stands in old saved versions of the project: switch the demo logins off even if the demo data is kept for training.

## 3. Set up the hospital (unit head or app admin, in this order)
**Settings → Is the hospital ready?** shows at any time what is still missing, in the best order, with the way to each piece.

**The short way**: fill in `docs/setup/Health1-Connect-setup-sheet.xlsx` (hospitals, wards and beds, theatres, doctors, OPD timings, staff, prices) and have it loaded in one go. By hand it goes like this:

1. **Places**: wards, beds, theatres, day-care chairs.
2. **Doctors**: speciality, OPD days and times, length of a visit. Without OPD times nobody can be booked.
3. **Staff**: Settings → Staff → **Add a person** (name, mobile, role; for a doctor also which doctor it is), then **Make a PIN link** and **Send on WhatsApp**. They open the link on their own phone and choose a 6-digit PIN. Every desk needs somebody: work for a desk where nobody sits is seen by nobody. One person can have several roles.
4. **Working hours of the desks** and **time limits**.
5. **Prices**: packages, health checks, loyalty tiers (all starting values today).
6. **The number patients should call** and the one for emergencies (Settings → Centres), and the Google review link of the hospital.
7. **Visiting hours**, papers before an admission, steps of going home.

## 4. Have it checked
- **Medical Director**: words that point to a speciality or an emergency, the question for an emergency, call scripts, leaflets, outcome questions.
- **A native speaker** for Gujarati and one for Hindi: Settings → Screen labels.
- **Insurance desk**: the list of insurers and TPAs.

## 5. The first two weeks
- **Days 1 to 3**: call centre and front desk. Every enquiry and every OPD patient goes in. Paper stays beside it.
- **Days 4 to 7**: doctors write what they advise at the end of the visit. This is what makes the rest work. Tests desk and counsellor start.
- **Week 2**: admission desk, wards, theatre, going home, follow-up calls.
- Every morning **Daily huddle**, every evening **Not followed up**. Once a week **Where we lose patients**.
- Each desk gets its page from `docs/guides/desks.md`, printed.

## 6. Waiting on outside accounts (the app works without them)
- WhatsApp: a person sends the prepared message from their phone.
- DialShree: the call log is uploaded once a day.
- Meta and Google: enquiries come through the website, landing pages and by phone.
- Bills: typed in on loyalty cards; no income on any screen.
