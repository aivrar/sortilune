/**
 * Decision receipt: render a PNG summary of a decision result.
 * The complete machine-readable record remains the archive JSON.
 *
 * Output: 1600x1000 px (16:10), dark amber/blue palette. The receipt
 * shows the question, the chosen option, full provenance, the decision ID,
 * and verification instructions.
 */

import { shortHash } from '../../lib/format.js';

const W = 1600;
const H = 1000;
const PALETTE = {
  bg: '#0a0e14',
  surface: '#141923',
  border: '#1f2630',
  text: '#e8ecf1',
  faint: '#8b94a3',
  accent: '#d4a574',
  highlight: '#7fb3d5',
};

export function renderDecisionReceipt(decision) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d');
  c.imageSmoothingEnabled = true;

  // bg
  c.fillStyle = PALETTE.bg;
  c.fillRect(0, 0, W, H);

  // subtle starfield
  drawStarfield(c, decision.id || 'seed');

  // outer border
  c.strokeStyle = PALETTE.border;
  c.lineWidth = 1;
  c.strokeRect(40, 40, W - 80, H - 80);

  // brand
  c.fillStyle = PALETTE.accent;
  c.font = '500 22px "Inter", system-ui, sans-serif';
  c.textBaseline = 'top';
  c.textAlign = 'left';
  c.fillText('SORTILUNE', 80, 80);

  c.fillStyle = PALETTE.faint;
  c.font = '14px "JetBrains Mono", "Cascadia Code", Consolas, monospace';
  c.fillText('DECISION  RECEIPT', 80, 112);

  // date right
  c.textAlign = 'right';
  c.fillStyle = PALETTE.faint;
  c.fillText(decision.drawn_at || new Date().toISOString(), W - 80, 112);

  // tick line
  c.strokeStyle = PALETTE.border;
  c.beginPath(); c.moveTo(80, 152); c.lineTo(W - 80, 152); c.stroke();

  // question
  c.textAlign = 'left';
  c.textBaseline = 'top';
  c.fillStyle = PALETTE.faint;
  c.font = '14px "JetBrains Mono", monospace';
  c.fillText('THE QUESTION', 80, 188);
  c.fillStyle = PALETTE.text;
  c.font = '300 36px "Inter", system-ui, sans-serif';
  wrapText(c, decision.question || '(no question)', 80, 220, W - 160, 46);

  // tick
  c.strokeStyle = PALETTE.border;
  c.beginPath(); c.moveTo(80, 360); c.lineTo(W - 80, 360); c.stroke();

  // options
  c.fillStyle = PALETTE.faint;
  c.font = '14px "JetBrains Mono", monospace';
  c.fillText('OPTIONS', 80, 388);
  c.fillStyle = PALETTE.text;
  c.font = '22px "Inter", system-ui, sans-serif';
  const opts = decision.options || [];
  const optLineH = 32;
  const optsToShow = opts.slice(0, 8);
  optsToShow.forEach((o, i) => {
    const text = o.text + (o.weight && o.weight !== 1 ? `  ·  weight ${o.weight}` : '');
    const isChosen = Number.isInteger(decision.chosen_index)
      ? decision.chosen_index === i
      : o.text === decision.chosen;
    c.fillStyle = isChosen ? PALETTE.accent : PALETTE.text;
    c.fillText((isChosen ? '◆  ' : '○  ') + text, 80, 420 + i * optLineH);
  });
  if (opts.length > optsToShow.length) {
    c.fillStyle = PALETTE.faint;
    c.fillText(`+ ${opts.length - optsToShow.length} more option${opts.length - optsToShow.length === 1 ? '' : 's'} in archive JSON`, 80, 420 + optsToShow.length * optLineH);
  }

  // tick
  c.strokeStyle = PALETTE.border;
  c.beginPath(); c.moveTo(80, 700); c.lineTo(W - 80, 700); c.stroke();

  // chosen result block
  c.fillStyle = PALETTE.faint;
  c.font = '14px "JetBrains Mono", monospace';
  c.fillText('CHOSEN BY', 80, 720);
  c.fillStyle = PALETTE.highlight;
  c.font = '18px "Inter", system-ui, sans-serif';
  c.fillText(decision.provenance?.source_name || 'Unknown source', 80, 740);

  // chosen value on the right side
  c.textAlign = 'right';
  c.fillStyle = PALETTE.faint;
  c.font = '14px "JetBrains Mono", monospace';
  c.fillText('THE CHOICE', W - 80, 720);
  c.fillStyle = PALETTE.accent;
  c.font = '300 52px "Inter", system-ui, sans-serif';
  c.fillText(truncate(decision.chosen || '—', 48), W - 80, 744);

  // provenance footer block (mono)
  c.textAlign = 'left';
  c.fillStyle = PALETTE.faint;
  c.font = '12px "JetBrains Mono", monospace';
  const provLines = [
    `decision_id     ${decision.id || ''}`,
    `receipt_hash    ${shortHash(decision.verification_hash || '', 24)}`,
    `hash_algorithm  ${decision.verification_algorithm || 'legacy'}`,
    `source          ${decision.provenance?.source_id || ''}`,
    `fetched_at      ${decision.provenance?.fetched_at || ''}`,
    `raw             ${shortHash(decision.provenance?.raw || '', 24)}`,
  ];
  if (decision.provenance?.signature) {
    provLines.push(`signature       ${shortHash(decision.provenance.signature, 24)}`);
  }
  if (decision.provenance?.extra?.pulse_index) {
    provLines.push(`pulse_index     #${decision.provenance.extra.pulse_index}`);
  }
  provLines.forEach((line, i) => c.fillText(line, 80, 820 + i * 18));

  // verify line
  c.textAlign = 'right';
  c.fillStyle = PALETTE.faint;
  c.fillText('Full inputs and provenance are stored in the archive JSON · sortilune', W - 80, 940);

  return canvas;
}

/** Export the canvas to a PNG blob and trigger a download. */
export async function exportDecisionReceipt(decision, filename) {
  const canvas = renderDecisionReceipt(decision);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('receipt export failed');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || `decision-${decision.id || Date.now()}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return blob;
}

function wrapText(c, text, x, y, maxW, lineH) {
  const words = String(text).split(/\s+/);
  let line = '';
  let curY = y;
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (c.measureText(test).width > maxW && line) {
      c.fillText(line, x, curY);
      line = w;
      curY += lineH;
    } else {
      line = test;
    }
  }
  if (line) c.fillText(line, x, curY);
}

function truncate(s, n) { return s.length <= n ? s : s.slice(0, n - 1) + '…'; }

function drawStarfield(c, seed) {
  // deterministic-ish dots based on seed string
  let s = 0;
  for (const ch of String(seed)) s = (s * 31 + ch.charCodeAt(0)) | 0;
  const rng = () => {
    s = (s * 1103515245 + 12345) | 0;
    return ((s >>> 16) & 0xffff) / 0xffff;
  };
  c.fillStyle = 'rgba(232, 236, 241, 0.18)';
  for (let i = 0; i < 90; i++) {
    const x = rng() * W;
    const y = rng() * H;
    const r = 0.6 + rng() * 0.9;
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }
}
