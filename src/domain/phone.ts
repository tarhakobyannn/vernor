// Armenian phone numbers: +374 followed by 8 digits. Accepts the ways people type them:
// "091 23 45 67", "91234567", "+374 91 234567", "00374 91 23 45 67", "374-91-23-45-67".

const AM = /^\+374(\d{8})$/;

export function normalizeArmenianPhone(input: string): string | null {
  let d = input.replace(/[^\d+]/g, "");
  if (d.startsWith("00")) d = "+" + d.slice(2);
  if (d.startsWith("+")) {
    // already international
  } else if (d.startsWith("374") && d.length === 11) d = "+" + d;
  else if (d.startsWith("0") && d.length === 9) d = "+374" + d.slice(1);
  else if (d.length === 8) d = "+374" + d;
  const m = d.match(AM);
  if (!m) return null;
  // Operator / area code may not start with 0.
  if (m[1].startsWith("0")) return null;
  return d;
}

/** "+37491234567" → "+374 91 23 45 67" */
export function formatArmenianPhone(e164: string): string {
  const m = e164.match(AM);
  if (!m) return e164;
  const n = m[1];
  return `+374 ${n.slice(0, 2)} ${n.slice(2, 4)} ${n.slice(4, 6)} ${n.slice(6, 8)}`;
}
