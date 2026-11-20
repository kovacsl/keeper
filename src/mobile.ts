import type { GameState } from './types';
import { RES_KEYS } from './types';
import { costOf } from './content/buildings';
import { coastLocations, voyageCost, LEG_SECONDS, locationDef } from './content/coast';
import { brightness, formatCost, lampWord, maxPop } from './util';
import { GATHER, LAMP, canAct, canBuild, canTend, lampHasRoomFor, sailCheck, visibleBuildings } from './sim';

type PageView = 'work' | 'coast';
type Block = { html: string; text?: string };
let view: PageView = 'work';
let voyageWasActive = false;
let lastState: GameState | undefined;
let root: HTMLElement;
let statusEl: HTMLElement;
let logEl: HTMLElement;
let resourcesEl: HTMLElement;
let artEl: HTMLElement;
let headingEl: HTMLElement;
let contentEl: HTMLElement;
let navEl: HTMLElement;
const rendered: Record<string, string> = {};
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));

/** Work and coast actions remain visible; reading and assignments use the shared dialog. */
export function mountPage(app: HTMLElement): void {
  root = document.createElement('section');
  root.className = 'mobile-ui';
  root.innerHTML = `<header class="m-header"><span class="m-title">KEEPER</span><button class="m-reset" data-act="reset">Start over</button></header><div class="m-overview"><div class="m-log" aria-label="Recent keeper's log"></div><aside class="m-stores" aria-label="Lamp and stores"><div class="m-status"></div><div class="m-resources"></div></aside></div><div class="m-art" aria-hidden="true"></div><main class="m-body"><h2 class="m-heading"></h2><div class="m-content"></div></main><footer class="m-footer"><nav class="m-nav" aria-label="Game sections"></nav></footer>`;
  app.appendChild(root);
  const q = (selector: string) => root.querySelector<HTMLElement>(selector)!;
  statusEl = q('.m-status');
  logEl = q('.m-log');
  resourcesEl = q('.m-resources');
  artEl = q('.m-art');
  headingEl = q('.m-heading');
  contentEl = q('.m-content');
  navEl = q('.m-nav');
  root.addEventListener('click', event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-mobile]');
    if (!button || button.disabled) return;
    const [action, value] = button.dataset.mobile!.split(':');
    if (action === 'view') view = value as PageView;
    if (lastState) renderPage(lastState);
  });
  window.addEventListener('resize', () => { if (lastState) renderPage(lastState); });
}

export function resetPage(): void {
  view = 'work'; voyageWasActive = false;
  for (const key of Object.keys(rendered)) delete rendered[key];
}

function put(el: HTMLElement, key: string, html: string): void {
  if (rendered[key] === html) return;
  const active = el.contains(document.activeElement) ? document.activeElement as HTMLButtonElement : null;
  const selector = active?.dataset.mobile ? `[data-mobile="${active.dataset.mobile}"]` : active?.dataset.act ? `[data-act="${active.dataset.act}"]` : '';
  rendered[key] = html;
  el.innerHTML = html;
  if (selector) {
    const replacement = el.querySelector<HTMLButtonElement>(selector);
    if (replacement && !replacement.disabled) replacement.focus({ preventScroll: true });
    else el.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }
}
function button(label: string, act: string, disabled = false, cost = '', description = ''): Block {
  const help = description ? ` title="${esc(description)}" aria-description="${esc(description)}"` : '';
  const html = `<button class="m-action" data-act="${esc(act)}"${disabled ? ' disabled' : ''}${help}><span>${esc(label)}</span>${cost ? `<span class="m-cost">${esc(cost)}</span>` : ''}</button>`;
  return { html: act === 'gather' ? `<div class="m-action-wrap">${html}<progress class="m-cooldown" max="${GATHER.cooldown}" value="0" aria-label="Gather driftwood cooldown" hidden></progress></div>` : html };
}
/** Update the existing button instead of rebuilding it on every simulation tick. */
function updateCooldown(s: GameState): void {
  const button = contentEl.querySelector<HTMLButtonElement>('[data-act="gather"]');
  const progress = contentEl.querySelector<HTMLProgressElement>('.m-cooldown');
  if (!button || !progress) return;
  const remaining = Math.max(0, Math.min(GATHER.cooldown, s.cooldowns.gather || 0));
  progress.hidden = remaining <= 0;
  progress.value = GATHER.cooldown - remaining;
  progress.setAttribute('aria-valuetext', remaining > 0 ? 'Gathering driftwood' : 'Ready');
  button.setAttribute('aria-label', remaining > 0 ? 'Gather driftwood, recovering' : `Gather driftwood, +${GATHER.amount} wood`);
}
function prose(text: string): Block { return { text, html: `<div class="m-prose">${esc(text)}</div>` }; }
function stack(html: string): string { return `<div class="m-items">${html}</div>`; }
function nav(s: GameState): string {
  const locked = !!(s.scene || s.ending);
  const choices: [string, string, boolean][] = [['work','Lighthouse',false],['people','People',s.phase < 2],['coast','Coast',!s.buildings.boat],['logbook','Logbook',!s.pages.length]];
  return choices.map(([id, label, disabled]) => {
    const popup = id === 'people' || id === 'logbook';
    return `<button ${popup ? `data-panel="${id}" aria-haspopup="dialog" aria-controls="keeper-dialog"` : `data-mobile="view:${id}"`}${locked || disabled ? ' disabled' : ''}${!popup && view === id ? ' aria-current="page"' : ''}>${label}</button>`;
  }).join('');
}
function status(s: GameState): string {
  const pct = Math.round(Math.max(0, Math.min(1, brightness(s))) * 100);
  const word = lampWord(s);
  return `<div class="m-lamp-head" title="Wood reaches ${Math.round(LAMP.woodCap * 100)}%; oil burns brighter"><span>Lamp · ${esc(word)}</span><strong>${pct}%</strong></div><div class="m-lamp-bar" role="meter" aria-label="Lamp brightness" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-valuetext="${esc(word)}, ${pct} percent; wood reaches ${Math.round(LAMP.woodCap * 100)} percent, oil is needed for brighter light"><span style="width:${pct}%"></span><i style="left:${LAMP.woodCap * 100}%" aria-hidden="true"></i></div>`;
}
function resources(s: GameState): string {
  const items = RES_KEYS.filter(k => s.seenRes[k]).map(k => `<div><span>${k}</span><b>${Math.floor(s.res[k])}</b></div>`);
  if (s.phase >= 2) items.push(`<div><span>people</span><b>${s.population}/${maxPop(s)}${s.waiting ? ` +${s.waiting}` : ''}</b></div>`);
  return items.join('');
}
function sceneArt(id: string): string {
  const images: Record<string, string> = { firstSurvivor: 'survivor', loc_village: 'village', loc_nearest: 'distant-lighthouse', loc_wreck: 'wreck', loc_cave: 'cave', loc_ruin: 'ruin', loc_far: 'distant-lighthouse', loc_open_sea: 'coast', seaStorm: 'storm', storm: 'storm', bottle: 'coast', ship: 'coast', dimRequest: 'settlement', raiders: 'coast' };
  return images[id] || 'lighthouse';
}

export function renderPage(s: GameState): void {
  lastState = s;
  if (!root) return;
  if (!voyageWasActive && s.voyage && !s.scene) view = 'work';
  voyageWasActive = !!s.voyage;
  statusEl.hidden = !!s.ending;
  put(statusEl, 'status', status(s));
  put(resourcesEl, 'resources', resources(s));
  put(navEl, 'nav', nav(s));
  put(logEl, 'log', s.log.slice(-16).reverse().map(e => `<div class="m-log-entry ${e.type || ''}" data-log-id="${e.id}">${esc(e.text)}</div>`).join(''));
  const art = s.scene ? sceneArt(s.scene.eventId) : s.ending === 'sail' || s.voyage || view === 'coast' ? 'coast' : s.phase >= 2 ? 'settlement' : 'lighthouse';
  put(artEl, 'art', `<div class="m-art-frame"><img src="${import.meta.env.BASE_URL}art/book-${art}.webp" width="1536" height="1024" alt=""></div>`);
  root.classList.toggle('m-coast-view', art === 'coast');
  let title = '';
  let pages: string[] = [];
  if (s.ending) {
    title = 'The keeper’s account';
    pages = ['<button class="m-action" data-panel="story">Read the ending</button>'];
  } else if (s.scene) {
    title = s.voyage ? 'Along the coast' : 'At the lighthouse';
    pages = [''];
  } else if (view === 'work') {
    title = s.voyage ? 'Following the coast' : 'Keep the light burning.';
    const entries: Block[] = [];
    if (s.voyage) {
      const voyage = s.voyage;
      const destination = locationDef(voyage.dest)?.name ?? 'the coast';
      const progress = Math.max(0, Math.min(100, Math.floor(voyage.elapsed / voyage.total * 100)));
      entries.push(prose(`${voyage.leg === 'out' ? 'Sailing to' : 'Returning from'} ${destination}.\n\nWork resumes on your return.`), { html: `<div class="m-voyage">${progress}%<div class="m-voyage-bar" role="progressbar" aria-label="Voyage progress" aria-valuenow="${progress}" aria-valuemin="0" aria-valuemax="100"><span style="width:${progress}%"></span></div></div>` });
    } else {
      entries.push(button('Gather driftwood', 'gather', (s.cooldowns.gather || 0) > 0 || !canAct(s), `+${GATHER.amount} wood`));
      entries.push(button(lampHasRoomFor(s,'wood') ? 'Feed the brazier' : 'Brazier full', 'tend:wood', !canTend(s,'wood'), '1 wood'));
      if (s.seenRes.oil) entries.push(button(lampHasRoomFor(s,'oil') ? 'Fill the reservoir' : 'Reservoir full', 'tend:oil', !canTend(s,'oil'), '1 oil'));
      for (const b of visibleBuildings(s)) {
        const n = s.buildings[b.id] || 0;
        entries.push(button(`${b.name}${n ? ` · ${n}` : ''}`, `build:${b.id}`, !canBuild(s,b), formatCost(costOf(s,b)), `Build ${b.name}. ${b.desc}`));
      }
      pages = [`<div class="m-action-grid" aria-label="Daily work and buildings">${entries.map(e => e.html).join('')}</div>`];
    }
    if (!pages.length) pages = [entries.map(e => e.html).join('')];
  } else if (view === 'coast') {
    title = 'The coast';
    const destinations = coastLocations.map(loc => {
      const chk = sailCheck(s,loc.id);
      const visited = !!s.seenEvents[loc.id];
      const supplies = formatCost(voyageCost(loc.dist));
      const info = visited ? 'visited' : chk.reason && chk.reason !== 'not enough supplies' && chk.reason !== 'busy' ? 'locked' : supplies;
      const description = `${loc.name}. ${chk.reason || `${supplies}, about ${loc.dist * LEG_SECONDS * 2} seconds`}.`;
      return button(`${visited ? '✓ ' : ''}${loc.name.replace(/^The /, '')}`, `sail:${loc.id}`, !chk.ok, info, description).html;
    });
    pages = [`<div class="m-action-grid" aria-label="Coastal destinations">${destinations.join('')}</div>`];
  }
  put(headingEl, 'heading', esc(title));
  const resume = s.scene ? '<button class="m-action m-resume-story" data-panel="story">Continue story</button>' : '';
  put(contentEl, 'body', stack(resume + (pages[0] || '')));
  root.classList.toggle('m-dense', contentEl.querySelectorAll('.m-action').length > 8);
  updateCooldown(s);
}
