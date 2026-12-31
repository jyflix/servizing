/** One page of plain text as a PDF, so that a document in the demo opens like any other. */
export function pdf(title: string, lines: string[]): Uint8Array {
  // The built-in fonts know Latin letters only, and three characters have a meaning of their own.
  const safe = (text: string) => text.replace(/[^\x20-\x7e]/g, '').replace(/[\\()]/g, '\\$&')
  const text = [`BT /F2 18 Tf 56 770 Td (${safe(title)}) Tj ET`, ...lines.map((line, i) => `BT /F1 11 Tf 56 ${736 - i * 19} Td (${safe(line)}) Tj ET`)].join('\n')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
  ]
  let out = '%PDF-1.4\n'
  const starts = objects.map((body, i) => {
    const at = out.length
    out += `${i + 1} 0 obj\n${body}\nendobj\n`
    return at
  })
  const table = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`
  return new TextEncoder().encode(out)
}
