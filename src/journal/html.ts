import type { JournalDocument, JournalFact, JournalSection } from '../domain/journal.js';

export function renderJournalHtml(document: JournalDocument): string {
  const title = escapeHtml(document.title);
  const sections = document.sections.map(renderSection).join('\n');
  const cover = document.options.cover ? `<header class="cover">
    <p class="eyebrow">Sortilune journal</p>
    <h1>${title}</h1>
    <p>${escapeHtml(document.subtitle)}</p>
    <p class="cover-date">Prepared ${escapeHtml(formatDate(document.manifest.created_at))}</p>
  </header>` : `<header class="compact-title"><h1>${title}</h1><p>${escapeHtml(document.subtitle)}</p></header>`;
  const manifest = escapeHtml(JSON.stringify(document.manifest, null, 2));
  return `<!doctype html>
<html lang="en" data-theme="${document.options.theme}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="generator" content="Sortilune journal-html/v1">
  <title>${title}</title>
  <style>${journalCss()}</style>
</head>
<body>
  ${cover}
  <main aria-label="Journal entries">${sections || '<p class="empty">No records were selected.</p>'}</main>
  <footer>Created locally by Sortilune · journal-html/v1</footer>
  <pre id="sortilune-export-manifest" hidden>${manifest}</pre>
</body>
</html>`;
}

export function journalFilename(document: JournalDocument): string {
  const stem = document.title.normalize('NFKD').replaceAll(/[^a-zA-Z0-9]+/gu, '-').replaceAll(/^-|-$/gu, '').toLowerCase().slice(0, 80);
  return `${stem || 'sortilune-journal'}.html`;
}

function renderSection(section: JournalSection): string {
  const date = section.date ? `<time datetime="${escapeAttribute(section.date)}">${escapeHtml(formatDate(section.date))}</time>` : '';
  const paragraphs = section.paragraphs.map((value) => `<p>${escapeHtml(value).replaceAll('\n', '<br>')}</p>`).join('');
  const facts = section.facts.length ? `<dl>${section.facts.map(renderFact).join('')}</dl>` : '';
  const provenance = section.provenance.length ? `<details><summary>Source notes</summary>${section.provenance.map((value) => `<pre>${escapeHtml(value)}</pre>`).join('')}</details>` : '';
  return `<article id="entry-${escapeAttribute(section.id)}">
    <div class="entry-heading"><div><p class="eyebrow">${escapeHtml(section.kicker)}</p><h2>${escapeHtml(section.title)}</h2></div>${date}</div>
    <div class="entry-copy">${paragraphs}</div>${facts}${provenance}
  </article>`;
}

function renderFact(fact: JournalFact): string {
  return `<div><dt>${escapeHtml(fact.label)}</dt><dd>${escapeHtml(fact.value).replaceAll('\n', '<br>')}</dd></div>`;
}

function escapeHtml(value: string): string {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function escapeAttribute(value: string): string { return escapeHtml(value).replaceAll('`', '&#96;'); }

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat('en', { dateStyle: 'long', timeStyle: value.includes('T') ? 'short' : undefined }).format(date)
    : value;
}

function journalCss(): string {
  return `:root{color-scheme:light;--ink:#24211f;--muted:#706b65;--paper:#f8f4ec;--line:#d8d0c4;--accent:#8b6548;font:16px/1.65 Georgia,"Times New Roman",serif}*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink)}body,main,.cover,.compact-title,footer{max-width:920px;margin-inline:auto}.cover{min-height:72vh;display:grid;align-content:center;padding:12vh 8%;border-bottom:1px solid var(--line);page-break-after:always}.cover h1,.compact-title h1{font-size:clamp(2.6rem,8vw,5.5rem);line-height:1.02;margin:.2em 0}.cover-date,footer,time,.eyebrow,dt{color:var(--muted)}.eyebrow{font:700 .72rem/1.2 ui-monospace,monospace;letter-spacing:.14em;text-transform:uppercase}.compact-title{padding:4rem 6% 2rem;border-bottom:1px solid var(--line)}main{padding:2rem 6% 5rem}article{padding:2.4rem 0;border-bottom:1px solid var(--line);break-inside:avoid-page}.entry-heading{display:flex;gap:2rem;justify-content:space-between;align-items:start}.entry-heading h2{margin:.2rem 0 1rem;font-size:2rem;line-height:1.2}.entry-heading time{white-space:nowrap;font: .82rem ui-monospace,monospace}.entry-copy{font-size:1.08rem}.entry-copy p{white-space:normal}dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0;border:1px solid var(--line);margin:1.5rem 0}dl div{padding:.7rem 1rem;border-bottom:1px solid var(--line)}dt{font:700 .68rem ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase}dd{margin:.15rem 0 0;overflow-wrap:anywhere}details{margin-top:1rem}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#eee8de;padding:1rem;font:.75rem/1.5 ui-monospace,monospace}footer{padding:1.5rem 6%;border-top:1px solid var(--line);font-size:.8rem}.empty{padding:4rem 0}[data-theme=midnight]{color-scheme:dark;--ink:#e8e5df;--muted:#aaa6a0;--paper:#11161e;--line:#343b46;--accent:#8fc9b5}[data-theme=midnight] pre{background:#1a212b}@media(max-width:620px){dl{grid-template-columns:1fr}.entry-heading{display:block}.entry-heading time{display:block;margin-bottom:1rem}}@media print{@page{size:auto;margin:18mm}body{background:#fff;color:#111}.cover{min-height:85vh}.compact-title,main,.cover,footer{max-width:none;padding-inline:0}article{break-inside:avoid-page}details{display:block}details summary{display:none}footer{page-break-before:avoid}[data-theme=midnight]{--ink:#111;--muted:#555;--paper:#fff;--line:#bbb}a{color:#111}}`;
}
