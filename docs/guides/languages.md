# Screens in Gujarati and Hindi

For every staff member, and for the person who looks after the wording.

## 1. Change your language

Tap your name at the top right, then pick **English**, **ગુજરાતી** or **हिन्दी**. The screen loads again in that language and stays that way on every phone and computer you sign in on, until you change it.

Each person picks their own language. It changes nothing for anyone else.

## 2. What changes and what does not

- **Changes**: the menu, the work lists, the names of tasks and steps, the reasons why a patient is at the top, what the AI desk prepared and why, the questions on the call, all buttons, and the messages that say what is missing or not allowed.
- **Stays as it is**: names of patients, doctors, wards and insurers, numbers, dates, names of tests and operations, what a patient said in their own words, and notes typed by staff.
- **Still in English**: the screens only managers and the office use (settings, marketing, referring doctors, reports, cockpit, scoreboard), and the articles in "What to say".

## 3. Check and correct the wording

The list holds about 4,070 labels. The build assistant wrote the Gujarati and Hindi. **No native speaker has checked it yet**, so read it before your staff rely on it.

1. **Settings → Screen labels** lists every label with its English, Gujarati and Hindi.
2. Open a label, correct the wording, tick **Checked by someone who speaks the language**, save.
3. To translate something that is still in English on a screen, add a row whose English is exactly the words on the screen, with the Gujarati and Hindi beside it. The key can be any short name in small letters, for example `w.my_new_label`.

A change shows on every screen after about five minutes.

## 4. Labels with a number or a name in them

| Write in the English box | Stands for | In the other languages |
| --- | --- | --- |
| `# days late` | "3 days late", "12 days late" | write `#` where the number goes |
| `Chase * for an answer` | "Chase Star Health for an answer" | write `*` where the name goes |
| `# of #`, `* asks: *` | two numbers or two names | if they change places, write `#1`, `#2` or `*1`, `*2` |

Two more things work by themselves: in "Tell the patient the result: CRP and ESR" only the words before the colon have to be in the list, and in "2 free consults a year · up to 4 family members" each piece is looked up on its own.

## 5. For the build team

The words live in `supabase/seed/translations.tsv` and `.sql`. New ones are put into a database with `scripts/load-words.mjs`, which signs in like a person. It adds what is missing and never changes a wording that is already there, so corrections made on the screen are kept. After adding words run `node scripts/known-words.mjs`: it rebuilds the list of everyday words that may be sent to the language model, so that a patient's name is never one of them.
