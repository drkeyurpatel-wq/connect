# The language model: what it does and how to switch it on

Health1 Connect works without it. Risk, reasons, prepared steps and simple questions come from the app's own rules. With a language model staff can also

- ask in longer sentences, in Gujarati or in Hindi ("કયા ઓપરેશન દર્દીઓને હજુ તારીખ મળી નથી"), and
- have a message worded simpler, shorter, warmer, or in another language before they send it, and
- get three suggestions for the text of an advertisement (Campaigns, one campaign, Texts of the advertisements).

## Switching it on

In Vercel → project **connect** → Settings → Environment Variables, for Production and Preview:

| Name | Value |
| --- | --- |
| `ANTHROPIC_API_KEY` | A key from the Claude Console of Health1's own account. Enter it only in Vercel. |
| `ANTHROPIC_MODEL` | The name of the model to use |
| `AI_CALLS_A_DAY` | Optional. How often one person may use it in 24 hours. 200 when left out. |

Then redeploy. Settings → Connections shows whether the key works. It is a paid service: a question or a wording costs about one rupee.

**Before staff use it**, whoever looks after the app runs the test cases once. They take about a minute and cost a few rupees:

```bash
ANTHROPIC_API_KEY=… ANTHROPIC_MODEL=… npx vitest run tests/model.live.test.ts
```

Run them again before the model or one of the texts it works with is changed. They have not been run with a real key yet.

## What it may cost

Settings → **Budget of the language model**: at most so many rupees in one month, for all hospitals together, and the price of the model. It starts at ₹5,000. When the budget is used up, the model is not asked any more until the next month, and the app works by its own rules. The AI desk shows what this month has cost.

## What leaves the hospital

A sentence without names, numbers, dates, links, doctors or hospitals. Each of these is replaced by a mark on our server before anything is sent, and put back when the answer returns. An answer that lost a mark or brings a number of its own is thrown away. Every text is written down in the log before it leaves; people with the right to read the audit log can see it.

For the text of an advertisement it gets what the campaign and its landing page say, and what you type into the box. Nothing about a patient belongs there.

## Switching it off

AI desk → Language model: for each hospital, asking and wording separately. Or remove the key.

## What it never does

It does not see a patient's record, does not write into one, does not send messages and gives no medical advice.
