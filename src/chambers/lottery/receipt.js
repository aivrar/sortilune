/** Render and download a shareable Lottery result receipt. */

import { shortHash } from '../../lib/format.js';

const W = 1600;
const H = 1000;

export async function exportLotteryReceipt(item) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d');
  if (!c) throw new Error('canvas rendering is unavailable');

  c.fillStyle = '#0a0e14';
  c.fillRect(0, 0, W, H);
  c.strokeStyle = '#29313d';
  c.lineWidth = 2;
  c.strokeRect(48, 48, W - 96, H - 96);

  c.textBaseline = 'top';
  c.textAlign = 'left';
  c.fillStyle = '#d4a574';
  c.font = '600 28px system-ui, sans-serif';
  c.fillText('SORTILUNE', 88, 82);
  c.fillStyle = '#8b94a3';
  c.font = '18px ui-monospace, Consolas, monospace';
  c.fillText(`LOTTERY RECEIPT · ${String(item.type || 'result').toUpperCase()}`, 88, 124);

  c.textAlign = 'right';
  c.fillText(item.drawn_at || new Date().toISOString(), W - 88, 124);

  c.textAlign = 'left';
  c.fillStyle = '#8b94a3';
  c.font = '18px ui-monospace, Consolas, monospace';
  c.fillText('RESULT', 88, 214);
  c.fillStyle = '#e8ecf1';
  c.font = '400 52px system-ui, sans-serif';
  wrapText(c, item.summary || 'Result', 88, 252, W - 176, 66, 5);

  const provenance = item.provenance || {};
  const rows = [
    ['source', provenance.source_name || provenance.source_id || 'unknown'],
    ['source_id', provenance.source_id || 'unknown'],
    ['fetched_at', provenance.fetched_at || 'unknown'],
    ['raw', provenance.raw || ''],
    ['signature', provenance.signature || ''],
    ['pulse_index', provenance.extra?.pulse_index != null ? String(provenance.extra.pulse_index) : ''],
    ['pulse_uri', provenance.extra?.pulse_uri || ''],
  ].filter(([, value]) => value);

  c.fillStyle = '#8b94a3';
  c.font = '18px ui-monospace, Consolas, monospace';
  c.fillText('PROVENANCE', 88, 610);
  rows.forEach(([key, value], i) => {
    c.fillStyle = '#8b94a3';
    c.fillText(key.padEnd(14), 88, 650 + i * 38);
    c.fillStyle = '#e8ecf1';
    c.fillText(key === 'raw' || key === 'signature' ? shortHash(value, 42) : String(value), 330, 650 + i * 38);
  });

  c.textAlign = 'right';
  c.fillStyle = '#8b94a3';
  c.font = '16px ui-monospace, Consolas, monospace';
  c.fillText('The archive JSON contains the complete, untruncated provenance.', W - 88, H - 88);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('receipt export failed');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `sortilune-${item.type || 'lottery'}-${Date.now()}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return blob;
}

function wrapText(c, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = String(text).split(/\s+/);
  let line = '';
  let lineNumber = 0;
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && c.measureText(candidate).width > maxWidth) {
      c.fillText(line, x, y + lineNumber * lineHeight);
      lineNumber++;
      line = word;
      if (lineNumber >= maxLines - 1) break;
    } else {
      line = candidate;
    }
  }
  if (lineNumber < maxLines) c.fillText(line, x, y + lineNumber * lineHeight);
}
