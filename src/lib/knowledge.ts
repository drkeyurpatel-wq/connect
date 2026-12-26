/** Knowledge-base words and body layout. */
export const KB_KIND: Record<string, string> = { script: 'Call script', answer: 'Answer for patients', rule: 'Hospital rule', howto: 'How to, in the app' };
export const KB_KINDS = Object.entries(KB_KIND);
export const KB_DESK: Record<string, string> = { any: 'Everyone', call_centre: 'Call centre', front_desk: 'Front desk', ward: 'Ward', insurance: 'Insurance desk', followup: 'Follow-up desk' };

export type KbBlock = { type: 'p'; text: string } | { type: 'list'; items: string[] } | { type: 'say'; text: string };
/** Splits an article body into paragraphs, "- " lists and "Say:" lines. */
export function kbBlocks(body: string): KbBlock[] {
  const out: KbBlock[] = [];
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue;
    if (line.startsWith('- ')) {
      const last = out[out.length - 1];
      if (last?.type === 'list') last.items.push(line.slice(2)); else out.push({ type: 'list', items: [line.slice(2)] });
    } else if (/^say:/i.test(line)) out.push({ type: 'say', text: line.replace(/^say:\s*/i, '') });
    else out.push({ type: 'p', text: line });
  }
  return out;
}

/** Which desk a role reads first. */
export function deskForRole(roleCode: string | null | undefined): string | null {
  switch (roleCode) {
    case 'call_centre_agent': case 'call_centre_head': return 'call_centre';
    case 'front_desk': return 'front_desk';
    case 'nursing_incharge': case 'patient_coordinator': case 'room_coordinator': return 'ward';
    case 'cashless_desk': case 'billing': return 'insurance';
    case 'followup_desk': return 'followup';
    default: return null;
  }
}
