import type { GameState } from './types';
import { RES_KEYS } from './types';
import { jobs, RATES } from './content/jobs';
import { PAGES, PAGE_COUNT } from './content/pages';
import { endings, endingStats } from './content/endings';
import { idle, jobCount } from './state';
import { canAfford, formatCost, maxPop } from './util';
import { canAssign, currentScene, jobSlots, rates, sceneText, visibleOptions } from './sim';

type Panel = 'people' | 'logbook' | 'story';
let panel: Panel | null = null;
let state: GameState | undefined;
let eventKey = '';
let page = 0;
let chapter = 1;
let dialog: HTMLDialogElement;
let title: HTMLElement;
let summary: HTMLElement;
let body: HTMLElement;
let choices: HTMLElement;
let pager: HTMLElement;
let measure: HTMLElement;
let bookSelect: HTMLSelectElement;
let dimensions = '';
const rendered: Record<string, string> = {};
const pageCache = new Map<string, string[]>();
const naturalHeights = new Map<string, number>();
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const rate = (n: number) => Number(n.toFixed(2)).toString();

export function mountDialogs(app: HTMLElement): void {
  dialog = document.createElement('dialog');
  dialog.className = 'keeper-dialog';
  dialog.id = 'keeper-dialog';
  dialog.setAttribute('aria-labelledby', 'keeper-dialog-title');
  dialog.setAttribute('closedby', 'closerequest');
  dialog.innerHTML = `<div class="kd-frame"><header class="kd-header"><div><h2 id="keeper-dialog-title"></h2><div class="kd-summary"></div></div><form method="dialog"><button class="kd-close" autofocus>Close</button></form></header><label class="kd-book-select" hidden>Page <select aria-label="Logbook page"></select></label><div class="kd-body"></div><nav class="kd-pager" aria-label="Reading passages"></nav><div class="kd-choices" aria-label="Event choices"></div></div>`;
  app.appendChild(dialog);
  const q = (selector: string) => dialog.querySelector<HTMLElement>(selector)!;
  title = q('h2'); summary = q('.kd-summary'); body = q('.kd-body');
  pager = q('.kd-pager'); choices = q('.kd-choices');
  bookSelect = dialog.querySelector('select')!;
  measure = document.createElement('div');
  measure.className = 'kd-measure';
  measure.setAttribute('aria-hidden', 'true');
  measure.inert = true;
  document.body.appendChild(measure);
  app.addEventListener('click', event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-panel]');
    if (!button || button.disabled) return;
    panel = button.dataset.panel as Panel;
    page = 0;
    if (state) renderDialogs(state);
  });
  dialog.addEventListener('click', event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-reading]');
    if (!button || button.disabled) return;
    page += Number(button.dataset.reading);
    if (state) renderDialogs(state);
  });
  bookSelect.addEventListener('change', () => {
    chapter = Number(bookSelect.value); page = 0;
    if (state) renderDialogs(state);
  });
  dialog.addEventListener('cancel', () => { panel = null; });
  dialog.querySelector('form')!.addEventListener('submit', () => { panel = null; });
  dialog.addEventListener('close', () => {
    dialog.returnValue = '';
    if (!dialog.open) panel = null;
  });
  new ResizeObserver(() => { if (dialog.open && state) renderDialogs(state); }).observe(body);
  document.fonts.ready.then(() => { pageCache.clear(); naturalHeights.clear(); if (dialog.open && state) renderDialogs(state); });
}

export function resetDialogs(): void {
  panel = null; page = 0; chapter = 1; eventKey = ''; dimensions = ''; pageCache.clear();
  if (dialog?.open) dialog.close();
}

function put(el: HTMLElement, key: string, html: string): void {
  if (rendered[key] === html) return;
  const active = el.contains(document.activeElement) ? document.activeElement as HTMLButtonElement : null;
  const selector = active?.dataset.act ? `[data-act="${active.dataset.act}"]` : active?.dataset.reading ? `[data-reading="${active.dataset.reading}"]` : '';
  rendered[key] = html;
  el.innerHTML = html;
  if (selector) {
    const replacement = el.querySelector<HTMLButtonElement>(selector);
    if (replacement && !replacement.disabled) replacement.focus({ preventScroll: true });
    else el.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }
}

function people(s: GameState): string {
  const speeds: Record<string, string> = {
    keeper: 'oil first', gardener: `+${RATES.gardener.food} food/s`, fisher: `+${RATES.fisher.fish} fish/s`,
    woodcutter: `+${RATES.woodcutter.wood} wood/s`, presser: `−${RATES.presser.fishIn} fish/s\n+${RATES.presser.oilOut} oil/s`, lookout: 'more arrivals',
  };
  const rows = jobs.filter(j => jobSlots(s, j.id) > 0).map(j => `<div class="kd-job" title="${esc(j.desc)}"><span class="kd-job-name">${esc(j.name)}</span><span class="kd-job-rate" aria-label="${esc(j.desc)}">${esc(speeds[j.id])}</span><div class="kd-job-controls"><button data-act="job:${j.id}:-1" aria-label="Remove ${esc(j.name)}"${!canAssign(s,j.id,-1) ? ' disabled' : ''}>−</button><span aria-label="Assigned ${esc(j.name)}">${jobCount(s,j.id)}/${jobSlots(s,j.id)}</span><button data-act="job:${j.id}:1" aria-label="Assign ${esc(j.name)}"${!canAssign(s,j.id,1) ? ' disabled' : ''}>+</button></div></div>`);
  const production = rates(s);
  const totals = RES_KEYS.filter(k => s.seenRes[k]).map(k => `${k} ${production[k] > 0 ? '+' : ''}${rate(production[k])}/s`).join(' · ');
  const notes: string[] = [];
  if (s.voyage) notes.push('Posts can change on your return.');
  if (s.flags.starving && s.population) notes.push('People are hungry.');
  if (!jobCount(s, 'keeper') && s.population) notes.push('Nobody is keeping the lamp.');
  return `<div class="kd-roster" aria-label="Worker assignments and production per worker">${rows.join('')}</div><div class="kd-net">Net production · ${esc(totals)}</div>${notes.length ? `<div class="kd-note">${notes.join(' ')}</div>` : ''}`;
}

/** Short events hug their contents; long passages use the available screen. */
function sizeReading(text: string): void {
  const width = Math.floor(body.getBoundingClientRect().width);
  const key = `${width}:${text}`;
  let natural = naturalHeights.get(key);
  if (natural === undefined) {
    measure.style.width = `${width}px`; measure.textContent = text;
    natural = measure.getBoundingClientRect().height;
    if (naturalHeights.size > 40) naturalHeights.clear();
    naturalHeights.set(key, natural);
  }
  const frame = dialog.querySelector<HTMLElement>('.kd-frame')!;
  const frameStyle = getComputedStyle(frame);
  const fixed = Number.parseFloat(frameStyle.paddingTop) + Number.parseFloat(frameStyle.paddingBottom)
    + dialog.querySelector('.kd-header')!.getBoundingClientRect().height
    + bookSelect.parentElement!.getBoundingClientRect().height + choices.getBoundingClientRect().height;
  const cap = Math.min(34 * Number.parseFloat(getComputedStyle(document.documentElement).fontSize), Number.parseFloat(getComputedStyle(dialog).maxHeight) - 2);
  const needsPages = natural + fixed + 3 > cap;
  dialog.style.setProperty('--kd-pager-height', needsPages ? '44px' : '0px');
  dialog.style.setProperty('--kd-reading-height', `${Math.min(cap, natural + fixed + 3)}px`);
}

/** Split prose against its actual dialog dimensions; choices never enter these pages. */
function prosePages(text: string): string[] {
  const rect = body.getBoundingClientRect();
  const size = `${Math.floor(rect.width)}:${Math.floor(rect.height)}`;
  if (size !== dimensions) { dimensions = size; page = 0; pageCache.clear(); }
  const key = `${size}:${text}`;
  const cached = pageCache.get(key);
  if (cached) return cached;
  measure.style.width = `${Math.floor(rect.width)}px`;
  const fits = (value: string) => {
    measure.textContent = value;
    return measure.getBoundingClientRect().height <= Math.max(1, Math.floor(rect.height) - 2);
  };
  let rest = Array.from(text);
  const result: string[] = [];
  while (rest.length) {
    let low = 1, high = rest.length, count = 1;
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      if (fits(rest.slice(0, mid).join(''))) { count = mid; low = mid + 1; }
      else high = mid - 1;
    }
    if (count < rest.length) {
      let boundary = count;
      while (boundary > 0 && !/\s/u.test(rest[boundary - 1])) boundary--;
      if (boundary) count = boundary;
    }
    result.push(rest.slice(0, count).join('')); rest = rest.slice(count);
  }
  if (!result.length) result.push('');
  if (pageCache.size > 40) pageCache.clear();
  pageCache.set(key, result);
  return result;
}

export function renderDialogs(s: GameState): void {
  state = s;
  const nextEvent = s.ending ? `ending:${s.ending}` : s.scene ? `${s.scene.eventId}:${s.scene.sceneId}` : '';
  if (nextEvent !== eventKey) {
    eventKey = nextEvent; page = 0;
    if (nextEvent) panel = 'story';
    else if (panel === 'story') panel = null;
  }
  if (!panel) { if (dialog.open) dialog.close(); return; }
  dialog.dataset.panel = panel;
  const isBook = panel === 'logbook';
  bookSelect.parentElement!.hidden = !isBook;
  let heading = '', subtitle = '', text = '', buttons = '';
  if (panel === 'people') {
    heading = 'People';
    subtitle = `${s.population}/${maxPop(s)} beds · ${idle(s)} gathering (+${rate(idle(s) * RATES.gatherer.wood)} wood/s) · rates per worker${s.waiting ? ` · ${s.waiting} waiting` : ''}`;
  } else if (isBook) {
    heading = "The keeper’s logbook";
    subtitle = `${s.pages.length} of ${PAGE_COUNT} pages found`;
    put(bookSelect, 'book-options', Array.from({ length: PAGE_COUNT }, (_, i) => `<option value="${i + 1}">Page ${i + 1}${s.pages.includes(i + 1) ? ` · ${esc(PAGES[i + 1].where)}` : ' · torn out'}</option>`).join(''));
    bookSelect.value = String(chapter);
    text = s.pages.includes(chapter) ? PAGES[chapter].text : '— torn out —';
  } else if (s.ending) {
    heading = endings[s.ending].title;
    text = `${endings[s.ending].getText(s)}\n\n${endingStats(s)}`;
    buttons = '<button data-act="again">Play again</button>';
  } else {
    const scene = currentScene(s);
    if (!scene || !s.scene) { panel = null; dialog.close(); return; }
    heading = s.scene.eventId === 'firstSurvivor' ? 'Someone at the door' : s.voyage ? 'Along the coast' : 'At the lighthouse';
    text = sceneText(s, scene);
    buttons = visibleOptions(s, scene).map((o, index) => `<button data-act="opt:${index}"${!canAfford(s,o.cost) ? ' disabled' : ''}>${esc(o.label)}${o.cost ? `<small>${esc(formatCost(o.cost))}</small>` : ''}</button>`).join('');
  }
  put(title, 'title', esc(heading)); put(summary, 'summary', esc(subtitle));
  put(choices, 'choices', buttons);
  if (panel === 'people') {
    put(body, 'body', people(s)); put(pager, 'pager', '');
    if (!dialog.open) dialog.showModal();
    return;
  }
  if (!dialog.open) dialog.showModal();
  sizeReading(text);
  const pages = prosePages(text);
  page = Math.max(0, Math.min(page, pages.length - 1));
  put(body, 'body', `<div class="kd-prose">${esc(pages[page])}</div>`);
  put(pager, 'pager', pages.length <= 1 ? '' : `<button data-reading="-1" aria-label="Earlier passage"${page === 0 ? ' disabled' : ''}>←</button><span>${page + 1} / ${pages.length}</span><button data-reading="1" aria-label="Later passage"${page === pages.length - 1 ? ' disabled' : ''}>→</button>`);
}
