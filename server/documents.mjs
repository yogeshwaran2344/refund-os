import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

const run = promisify(execFile);
const script = fileURLToPath(new URL('./ocr.ps1', import.meta.url));
export const kinds = ['Payment receipt', 'Cancellation confirmation', 'Refund confirmation', 'Bank statement', 'Return proof',
  'Pickup confirmation', 'Courier receipt', 'Merchant message', 'Merchant policy', 'Support conversation',
  'Noncash credit evidence', 'Other evidence'];
export function fileType(buffer) {
  if (buffer.subarray(0, 5).toString() === '%PDF-') return 'pdf';
  if (buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'png';
  if (buffer.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'jpg';
  return null;
}

function simplePdfText(buffer) {
  const pdf = buffer.toString('latin1');
  const fragments = [];
  for (const match of pdf.matchAll(/([^\r\n]{0,300})\s*stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    try {
      let stream = match[2];
      if (match[1].includes('/FlateDecode')) stream = inflateSync(Buffer.from(stream, 'latin1'), { maxOutputLength: 2_000_000 }).toString('latin1');
      for (const block of stream.matchAll(/\bBT\b([\s\S]*?)\bET\b/g)) {
        for (const literal of block[1].matchAll(/\(((?:\\.|[^)\\])*)\)\s*(?:Tj|'|"|(?=[\d\s(\]-]))/g)) {
          fragments.push(literal[1].replace(/\\([()\\])/g, '$1').replace(/\\[rn]/g, '\n'));
        }
      }
    } catch {}
    if (fragments.length > 1000) break;
  }
  return fragments.join('\n');
}

export async function extract(path, type, buffer) {
  let text = '';
  let method = 'Manual review';
  const options = { timeout: 30_000, maxBuffer: 1_000_000, windowsHide: true };
  if (type === 'pdf') {
    try { text = (await run(process.env.REFUNDOS_PDFTOTEXT || 'pdftotext', ['-f', '1', '-l', '6', '-layout', path, '-'], options)).stdout; } catch {}
    if (!text.trim()) text = simplePdfText(buffer);
    if (text.trim()) method = 'PDF text';
  }
  if (!text.trim()) {
    if (process.platform === 'win32') {
      try {
        text = (await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'RemoteSigned', '-File', script, path, type], options)).stdout;
      } catch {}
    } else if (type !== 'pdf') {
      try { text = (await run(process.env.REFUNDOS_TESSERACT || 'tesseract', [path, 'stdout'], options)).stdout; } catch {}
    }
    if (text.trim()) method = 'OCR';
  }
  text = text.slice(0, 30000).trim();
  return { text, suggestions: extractSuggestions(text, method), method };
}

export function extractSuggestions(text, method = 'Text') {
  const suggestions = {};
  const patterns = {
    merchant: /(?:^|\n)\s*(?:merchant(?: name)?|seller)\s*[:#-]\s*([^\n]+)/i,
    product: /(?:^|\n)\s*(?:product(?: name)?|item(?: name)?|service(?: name)?)\s*[:#-]\s*([^\n]+)/i,
    returnReference: /(?:return|cancellation)\s*(?:reference|id|number)\s*[:#-]\s*([\w-]+)/i,
    due: /(?:expected refund date|expected credit date|refund expected by)\s*[:#-]?\s*(\d{4}-\d{2}-\d{2})/i,
    transaction: /(?:original |payment )?transaction\s*(?:id|reference)\s*[:#-]\s*([\w-]+)/i,
    orderId: /order\s*(?:id|number|no\.?)\s*[:#-]\s*([\w-]+)/i,
    reference: /(?:refund reference|refund id|arn|rrn)\s*[:#-]\s*([\w-]+)/i,
    original: /(?:original amount|original payment amount|payment amount|total paid)\s*[:#-]\s*(?:₹|INR|Rs\.?)?\s*([\d,]+(?:\.\d{1,2})?)/i,
    expected: /(?:expected refund amount|expected refund|expected credit)\s*[:#-]\s*(?:₹|INR|Rs\.?)?\s*([\d,]+(?:\.\d{1,2})?)/i,
    merchantRefund: /(?:^|\n)\s*(?:merchant refund amount|refund amount|amount refunded)\s*[:#-]\s*(?:₹|INR|Rs\.?)?\s*([\d,]+(?:\.\d{1,2})?)/i,
    paid: /(?:purchase date|payment date|transaction date)\s*[:#-]\s*(\d{4}-\d{2}-\d{2})/i,
    cancelled: /(?:cancellation (?:date|confirmed)|cancell?ed on|return (?:request date|requested on|date))\s*[:#-]?\s*(\d{4}-\d{2}-\d{2})/i,
    initiated: /(?:^|\n)\s*(?:refund initiation date|initiation date|refund initiated on)\s*[:#-]?\s*(\d{4}-\d{2}-\d{2})/i,
    method: /payment method\s*[:#-]\s*(UPI|Credit card|Debit card|Bank transfer|Wallet|Other)/i
  };
  for (const [key, pattern] of Object.entries(patterns)) {
    const match = pattern.exec(text);
    if (match) suggestions[key] = {
      value: key === 'method'
        ? ['UPI','Credit card','Debit card','Bank transfer','Wallet','Other'].find(value => value.toLowerCase() === match[1].toLowerCase())
        : ['original', 'expected', 'merchantRefund'].includes(key) ? match[1].replaceAll(',', '') : match[1].trim().slice(0, 100),
      confidence: method === 'OCR' ? 'Review OCR' : 'Label matched'
    };
  }
  // Suggest a bank entry only when the document contains one explicit label.
  // Multiple entries require the user to select and enter the relevant credit.
  const bankLabels = {
    creditAmount: /(?:^|\n)\s*(?:bank credit amount|credit amount)\s*[:#-]\s*(?:₹|INR|Rs\.?)?\s*([\d,]+(?:\.\d{1,2})?)/gi,
    creditDate: /(?:^|\n)\s*(?:bank credit date|credit date)\s*[:#-]\s*(\d{4}-\d{2}-\d{2})/gi,
    bankReference: /(?:^|\n)\s*(?:bank reference|credit reference|utr)\s*[:#-]\s*([\w-]+)/gi
  };
  for (const [key, pattern] of Object.entries(bankLabels)) {
    const matches = [...text.matchAll(pattern)];
    if (matches.length === 1) suggestions[key] = { value: matches[0][1].replaceAll(',', ''), confidence:'Label matched · review' };
  }
  // Conservative suggestions for ordinary descriptions. Values remain subject to review.
  const prose = {
    merchant: /\b(?:bought|purchased|ordered)\b[^.!?\n]{0,70}?\bfrom\s+([A-Z][\w& .'-]{1,55}?)(?=\s+(?:on|for|and|but|which|that)\b|[,.!?\n]|$)/,
    orderId: /\border\s+(?:number|id|no\.?)\s+(?:is\s+|#\s*)?([\w-]*\d[\w-]*)/i,
    original: /\b(?:paid|payment of)\s+(?:₹|INR\s*|Rs\.?\s*)([\d,]+(?:\.\d{1,2})?)/i,
    expected: /\b(?:expect(?:ed)?|promised)\s+(?:a\s+)?refund\s+(?:of\s+)?(?:₹|INR\s*|Rs\.?\s*)([\d,]+(?:\.\d{1,2})?)/i
  };
  for (const [key, pattern] of Object.entries(prose)) {
    const match = !suggestions[key] && pattern.exec(text);
    if (match) suggestions[key] = { value: match[1].trim().replaceAll(',', ''), confidence:'Text suggestion · review' };
  }
  return suggestions;
}
