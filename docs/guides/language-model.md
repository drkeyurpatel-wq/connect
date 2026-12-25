# The language model: what it does and how to switch it on

Health1 Connect works without it. Risk, reasons, prepared steps and simple questions come from the app's own rules. With a language model staff can also

- ask in longer sentences, in Gujarati or in Hindi ("કયા ઓપરેશન દર્દીઓને હજુ તારીખ મળી નથી"), and
- have a message worded simpler, shorter, warmer, or in another language before they send it.

## Switching it on

In Vercel → project **connect** → Settings → Environment Variables, for Production and Preview:

| Name | Value |
| --- | --- |
| `ANTHROPIC_API_KEY` | A key from the Claude Console of Health1's own account. Enter it only in Vercel. |
| `ANTHROPIC_MODEL` | The name of the model to use |
| `AI_CALLS_A_DAY` | Optional. How often one person may use it in 24 hours. 200 when left out. |

Then redeploy. Settings → Connections shows whether the key works. It is a paid service: each question or wording costs a small amount, so start with one hospital.

## What leaves the hospital

A sentence without names, numbers, dates, links, doctors or hospitals. Each of these is replaced by a mark on our server before anything is sent, and put back when the answer returns. An answer that lost a mark or brings a number of its own is thrown away. Every text is written down in the log before it leaves; people with the right to read the audit log can see it.

## Switching it off

AI desk → Language model: for each hospital, asking and wording separately. Or remove the key.

## What it never does

It does not see a patient's record, does not write into one, does not send messages and gives no medical advice.
