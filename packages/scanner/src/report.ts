import type { Finding, ScanResult, Severity } from './types.ts';

const esc = (value: string): string =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? '');

const SEVERITY: Record<Severity, string> = {
  critical: 'Blokkade',
  serious: 'Ernstig',
  moderate: 'Matig',
  minor: 'Gering',
};
const ORDER: Severity[] = ['critical', 'serious', 'moderate', 'minor'];

/** The common problems in ACM's report of 15 December 2026, with shops failing out of ten at the first audit. */
const ACM: Record<string, string> = {
  '4.1.2': '10 van de 10',
  '1.1.1': '9 van de 10',
  '1.3.1': '9 van de 10',
  '1.4.3': '9 van de 10',
  '1.4.11': '9 van de 10',
  '2.1.1': '7 van de 10',
  '2.4.3': '7 van de 10',
  '3.3.1': '7 van de 10',
  '4.1.3': '6 van de 10',
};

export interface Group extends Finding {
  checkpoints: string[];
}

/** One entry per rule, so a header problem on five pages is one thing to fix. */
export function groupFindings(findings: Finding[]): Group[] {
  const groups = new Map<string, Group>();
  for (const f of findings) {
    const key = `${f.certainty}:${f.rule}`;
    const group = groups.get(key);
    if (!group) {
      groups.set(key, { ...f, checkpoints: [f.checkpoint], elements: [...f.elements] });
      continue;
    }
    if (!group.checkpoints.includes(f.checkpoint)) group.checkpoints.push(f.checkpoint);
    if (ORDER.indexOf(f.severity) < ORDER.indexOf(group.severity)) group.severity = f.severity;
    for (const e of f.elements) {
      if (!group.elements.some((x) => x.selector === e.selector && x.html === e.html)) group.elements.push(e);
    }
  }
  return [...groups.values()].sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity));
}

function card(g: Group): string {
  const acm = g.criteria.find((c) => ACM[c]);
  const more = g.elements.length - 5;
  return `<article class="${g.severity}">
<h3>${esc(g.title)}</h3>
<p><strong>${SEVERITY[g.severity]}</strong> · WCAG ${esc(g.criteria.join(', ') || 'algemeen')}${g.wcag22Only ? ' (alleen WCAG 2.2)' : ''} · ${esc(g.checkpoints.join(', '))}</p>
<p><strong>Oplossing:</strong> ${esc(g.fix)}</p>
${acm ? `<p>Criterium ${acm} was onvoldoende bij ${ACM[acm]} webwinkels in het eerste ACM-onderzoek.</p>` : ''}
<details><summary>${g.elements.length} ${g.elements.length === 1 ? 'onderdeel' : 'onderdelen'}: ${esc(g.title)}</summary><ul>
${g.elements
  .slice(0, 5)
  .map(
    (e) =>
      `<li><code>${esc(e.selector)}</code>${e.detail ? `<p>${esc(e.detail)}</p>` : ''}<code class="html">${esc(e.html)}</code></li>`,
  )
  .join('\n')}
</ul>${more > 0 ? `<p>En nog ${more} in findings.json.</p>` : ''}</details>
${g.helpUrl ? `<p><a href="${esc(g.helpUrl)}">Uitleg over ${esc(g.rule)} (Engels)</a></p>` : ''}
</article>`;
}

export function renderReport(result: ScanResult): string {
  const groups = groupFindings(result.findings);
  const detected = groups.filter((g) => g.certainty === 'detected');
  const review = groups.filter((g) => g.certainty === 'review');
  const date = new Date(result.startedAt).toLocaleDateString('nl-NL', { dateStyle: 'long' });
  return `<!doctype html>
<html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Toegankelijkheid bestelproces: ${esc(result.journey)}</title>
<style>
body{font:1rem/1.6 system-ui,sans-serif;color:#1c2430;background:#fff;max-width:56rem;margin:0 auto;padding:2rem 1rem}
h1{line-height:1.2}h2{margin-top:3rem}h3{margin:0}a{color:#0b4f9c}
article{border:1px solid #b8c0cc;border-left:.5rem solid #59636f;padding:1rem 1.25rem;margin:1rem 0}
article.critical{border-left-color:#a51621}article.serious{border-left-color:#a34700}
.warning{border:2px solid #a51621;padding:1rem}
code{font-size:.875rem;background:#eef1f5;padding:.1rem .3rem;overflow-wrap:anywhere}code.html{display:block;padding:.5rem;margin:.25rem 0 1rem}
li p{white-space:pre-line;margin:.25rem 0}img{width:100%;height:auto;border:1px solid #b8c0cc}
summary{cursor:pointer}:focus-visible{outline:3px solid #0b4f9c;outline-offset:3px}
.steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(16rem,100%),1fr));gap:1rem;padding:0;list-style:none}
</style></head><body><main>
<h1>Toegankelijkheid bestelproces: ${esc(result.journey)}</h1>
<p>${esc(result.baseUrl)} · ${esc(date)}</p>
${result.completed ? '' : `<p class="warning"><strong>Deze scan is niet afgerond.</strong> ${esc(result.error ?? '')} Latere stappen zijn niet gecontroleerd.</p>`}
<p><strong>${detected.length} ${detected.length === 1 ? 'probleem' : 'problemen'} gevonden</strong> en ${review.length} ${review.length === 1 ? 'punt' : 'punten'} om handmatig te controleren, in ${result.checkpoints.length} ${result.checkpoints.length === 1 ? 'stap' : 'stappen'}.</p>
<p>Een automatische scan vindt niet alle problemen. Dit rapport is een momentopname en geen bewijs dat de webwinkel aan de wet voldoet. Vul het aan met een handmatige test, bij voorkeur ook door mensen met een beperking.</p>
<h2>Gevonden problemen</h2>
${detected.map(card).join('\n') || '<p>De automatische regels vonden geen problemen.</p>'}
<h2>Handmatig controleren</h2>
<p>Deze punten kunnen vals alarm zijn. Bevestig ze voordat je ze als probleem meldt.</p>
${review.map(card).join('\n') || '<p>Geen punten.</p>'}
<h2>Gecontroleerde stappen</h2>
<ol class="steps">${result.checkpoints.map((c) => `<li><h3>${esc(c.name)}</h3><img src="${esc(c.screenshot)}" alt="Schermafbeelding van de stap ${esc(c.name)}"><p>${c.tabStops} onderdelen bereikt met de Tab-toets${c.tabLimitReached ? '. De controle stopte bij dit maximum; controleer de rest van de pagina met de hand' : ''}</p></li>`).join('')}</ol>
</main></body></html>`;
}
