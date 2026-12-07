/** Safe CSV export.
 *  - quotes every cell and doubles embedded quotes (names like  Ravi "RK" Kumar  broke the old export)
 *  - neutralises spreadsheet formulas: a cell starting with = + - @ (or tab/CR) is
 *    executed by Excel/Sheets, so a member named  =HYPERLINK(...)  could run code. */
function cell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}

export function downloadCsv(filename: string, header: string[], rows: unknown[][]): void {
  // BOM so Excel opens UTF-8 (₹, Indian names) correctly.
  const blob = new Blob(['\ufeff', toCsv(header, rows)], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
