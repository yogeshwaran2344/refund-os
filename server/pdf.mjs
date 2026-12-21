export function createPdf(title, content) {
  const printable = line => line.replace(/₹/g, 'INR ').replace(/[–—]/g, '-').replace(/[^\x20-\x7e]/g, '?');
  const escape = line => printable(line).replace(/[()\\]/g, '\\$&');
  const lines = content.split('\n').flatMap(line => printable(line).match(/.{1,90}(?:\s|$)|.{1,90}/g) ?? ['']);
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const pages = [];
  for (let offset = 0; offset < Math.max(1, lines.length); offset += 44) {
    const page = objects.length + 1;
    pages.push(page + ' 0 R');
    const stream = `0.05 0.35 0.29 rg BT /F1 13 Tf 45 800 Td (REFUNDOS) Tj ET
0.08 0.12 0.16 rg BT /F1 21 Tf 45 765 Td (${escape(title.slice(0, 60))}) Tj ET
BT /F1 11 Tf 16 TL 45 731 Td
${lines.slice(offset, offset + 44).map(line => '(' + escape(line) + ') Tj T*').join('\n')}
ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${page + 1} 0 R >>`,
      `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
  }
  objects[1] = `<< /Type /Pages /Count ${pages.length} /Kids [${pages.join(' ')}] >>`;
  let result = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = Buffer.byteLength(result);
    result += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return String(offset).padStart(10, '0') + ' 00000 n \n';
  });
  const xref = Buffer.byteLength(result);
  return Buffer.from(result + `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
}
