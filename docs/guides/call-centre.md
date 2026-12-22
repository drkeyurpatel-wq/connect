# Call centre: calls and the call log

For call-centre agents and the call centre head. This covers the first part of the Call Centre Module: getting every call into Health1 Connect. Sections 4 to 7 cover recordings, quality scores and agent cards. Transcripts and automatic scoring come later.

## 1. Calls

![Calls](img/cc-calls.png)

**Calls** in the top menu lists calls, newest first.

- Agents see their own calls and the calls on leads they hold. The call centre head, unit heads and group roles see every agent's calls.
- **Missed, not called back** shows the incoming calls nobody has returned yet. Each one also has a task.
- Tap a call to open it: who, when, the recording and the score. From there you can open the lead or the patient.
- A call that has been scored shows its score on the list, in red when it is below 60 or a critical fail.

## 2. Upload the call log (call centre head)

![Upload result](img/cc-upload-result.png)

Until the telephony system sends calls by itself, upload its call log, ideally once a day or more often.

1. Export the calls from DialShree and save the file as **CSV**.
2. **Calls → Upload call log**, choose the file and the centre, press **Upload call log**.
3. The next screen shows how many calls were added and what needs attention.

What the app does with each call:

| The call | What happens |
| --- | --- |
| Number belongs to one person | The call is attached to them and to their lead. |
| Number belongs to several family members | Attached to the most recently active one and marked for a look. |
| Incoming call from a number we do not know | A new lead is made, named "Caller" with the last four digits. If the call was answered the lead is already Contacted; if it was missed, the lead has a **Call the new enquiry** task. |
| Missed call from someone we know | A task **Call back a missed call**, due in 15 minutes. |
| A later call to that number connects | The missed call is marked returned and its task closes by itself. |
| Outgoing call to a number not on record | Kept in the list with the number hidden except the last four digits. |

Uploading the same file again adds nothing.

## 3. Matching calls to agents

A call is matched to a staff member by their name in the telephony system. An admin enters it once under **Settings → Staff → Name in the telephony system**. Calls of an agent who is not matched show "agent not matched".

## 4. What is not there yet

- Recordings, transcripts, summaries and quality scores.
- Agent cards and the calls-to-admissions funnel.
- Calls arriving by themselves from DialShree; that needs the vendor's API.
- The column names of the real DialShree export have not been seen. The reader understands the usual names; if an upload says a column is missing, send a sample file.

## 4. Recordings (call centre head)

Recordings are kept in a private store. Only people who may see a call can play its recording, and **every play is written to the log** with the name and time.

- **One call**: open the call, choose the audio file under **Recording**, press **Add the recording**.
- **A day's recordings**: **Calls → Upload recordings**, choose all the files, press **Send the recordings**. Upload the call log first. Each file name must contain the call id from the phone system, as it appears in the call log. Files that match no call are listed and skipped.
- A call takes one recording, up to 50 MB. A recording cannot be replaced or removed from the app.

## 5. Scoring a call (call centre head, unit head)

![A scored call](img/call-score.png)

Open an answered call. Under **Quality score**, mark each line **Yes**, **Partly** (half the weight) or **No**, and write what was said if it helps the agent. Tick a critical fail if one happened: the score becomes 0 and the call is flagged.

- **Change the score**: give the new score and the reason. The first score stays on the call beside the new one.
- **Score the call again**: the earlier score is kept and shown as an earlier score.
- You cannot score your own call. Missed calls are not scored.
- Agents see the scores of their own calls, with the notes.

## 6. Agents

![Agent cards](img/call-agents.png)

**Calls → Agents** shows one card per agent for the days chosen (the last 7 days to start with): answered calls, average score, the share of calls that led to a booked appointment, and the three lowest-scored calls, each of which opens. An agent sees only their own card.

## 7. The scorecard (call centre head)

![Changing the scorecard](img/call-scorecard.png)

**Settings → Call scorecard** shows the version in use. To change it:

1. **Start a new version**. This makes a copy.
2. Change the wording and weights, add or remove lines and critical fails. The weights must add up to 100.
3. **Use this version from now on**.

Calls already scored keep their score and the version it was made with.

