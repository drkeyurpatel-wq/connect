# Call centre: calls and the call log

For call-centre agents and the call centre head. This covers the first part of the Call Centre Module: getting every call into Health1 Connect. Recordings, transcripts and quality scores come next.

## 1. Calls

![Calls](img/cc-calls.png)

**Calls** in the top menu lists calls, newest first.

- Agents see their own calls and the calls on leads they hold. The call centre head, unit heads and group roles see every agent's calls.
- **Missed, not called back** shows the incoming calls nobody has returned yet. Each one also has a task.
- Tap a call to open its lead or patient.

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
