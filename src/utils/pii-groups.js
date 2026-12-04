// Groups SovGuard sender-PII findings so one decision covers every mention:
// a name and its later mentions ("Elon Musk" … "Elon") share `group`; other
// kinds group by identical text (the same email pasted twice). Without the
// buyer's text (server-reported file findings) the masked preview is the key.
export function groupFindings(findings, sourceText) {
  const rows = [];
  const byKey = new Map();
  findings.forEach((f, i) => {
    const text = sourceText && f.end <= sourceText.length ? sourceText.slice(f.start, f.end) : null;
    const key = f.group
      ? `group:${f.group}`
      : `${f.kind}:${(text ?? f.preview ?? '').trim().toLowerCase().replace(/\s+/g, ' ')}`;
    let row = byKey.get(key);
    if (!row) {
      row = { key, kind: f.kind, label: f.label, highRisk: false, display: text ?? f.preview, indices: [] };
      byKey.set(key, row);
      rows.push(row);
    }
    row.highRisk = row.highRisk || f.highRisk;
    row.indices.push(i);
  });
  return rows;
}
