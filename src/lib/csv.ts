/** Reads CSV text into rows of cells. Handles quoted cells, doubled quotes, commas and line breaks inside quotes, and a BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

/** One cell of a downloaded list: quotes doubled, and never something Excel would run as a formula. Phone numbers may start with +. */
export function csvCell(value: unknown, opts: { phone?: boolean } = {}): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (/^[=@\-\t\r]/.test(text) || (text.startsWith('+') && !(opts.phone && /^\+[0-9 ]+$/.test(text)))) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** A whole file that Excel opens with the right letters (Gujarati and Hindi included). */
export function csvFile(header: string[], rows: string[][]): string {
  return `\uFEFF${[header.map((h) => csvCell(h)).join(','), ...rows.map((r) => r.join(','))].join('\r\n')}\r\n`;
}
