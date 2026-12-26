(function () {
'use strict';

/* ---------- Data ---------- */
const KEY = 'overload.v1', TIMER_KEY = 'overload.timer';
const GROUPS = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const RESTS = [60, 90, 120];
const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'], TYPES = { n: 'Non-veg', d: 'Drumstick', v: 'Veg' };
const LB = 2.2046226218;

const fresh = () => ({
  v: 1, unit: 'lb', theme: 'dark', rest: 90, autoRest: true, lastBackup: null,
  plan: JSON.parse(JSON.stringify(DEFAULT_PLAN)), // 7 days, Sunday first: {title, items: [{ids, k}]}
  custom: [],   // {id, name, group, archived?}
  pictures: {}, // exercise id -> URL or data URL
  logs: [],     // {ex, date, sets: [{w, u, r, done}]}
  weights: [],  // {date, w, u, bf?, waist?} waist in cm
  targets: { ...DEFAULT_TARGETS },
  vegDays: [...DEFAULT_VEG_DAYS],
  foods: JSON.parse(JSON.stringify(DEFAULT_FOODS)),
  eaten: {}     // date -> {type?, items: [{id, food?, meal, name, qty, p, c, f, b, k, x}]}, values copied so later plan edits leave past days alone
});

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const isDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(new Date(s + 'T12:00'));
const okUnit = u => u === 'kg' ? 'kg' : 'lb';
const okNum = n => typeof n === 'number' && isFinite(n) && n >= 0 && n < 100000 ? n : null;
const okPicture = u => typeof u === 'string' && /^(https?:\/\/|data:image\/(png|jpeg|webp|gif);base64,)/i.test(u);

// Everything read from storage or a backup passes through here.
function clean(d) {
  const s = fresh();
  if (!d || typeof d !== 'object' || !Array.isArray(d.logs) || !Array.isArray(d.weights)) return null;
  s.unit = okUnit(d.unit);
  if (['dark', 'light', 'auto'].includes(d.theme)) s.theme = d.theme;
  if (RESTS.includes(d.rest)) s.rest = d.rest;
  s.autoRest = d.autoRest !== false;
  if (isDate(d.lastBackup)) s.lastBackup = d.lastBackup;
  if (Array.isArray(d.plan) && d.plan.length === 7) s.plan = d.plan.map(x => ({
    title: String((x && x.title) || '').slice(0, 60),
    items: (x && Array.isArray(x.items) ? x.items : []).filter(it => it && Array.isArray(it.ids))
      .map(it => ({ ids: it.ids.filter(q => typeof q === 'string' && /^[\w-]+$/.test(q)), k: it.k === 'c' ? 'c' : 'i' })).filter(it => it.ids.length)
  }));
  s.custom = (Array.isArray(d.custom) ? d.custom : []).filter(c => c && typeof c.id === 'string' && /^[\w-]+$/.test(c.id) && c.name && GROUPS.includes(c.group))
    .map(c => ({ id: c.id, name: String(c.name).slice(0, 60), group: c.group, ...(c.archived ? { archived: true } : {}) }));
  for (const [k, v] of Object.entries(d.pictures || {})) if (/^[\w-]+$/.test(k) && okPicture(v)) s.pictures[k] = v;
  s.logs = d.logs.filter(l => l && typeof l.ex === 'string' && /^[\w-]+$/.test(l.ex) && isDate(l.date) && Array.isArray(l.sets))
    .map(l => ({ ex: l.ex, date: l.date, sets: l.sets.filter(Boolean).map(x => ({ w: okNum(x.w), u: okUnit(x.u), r: okNum(x.r), done: !!x.done })) }));
  s.weights = d.weights.filter(w => w && isDate(w.date) && okNum(w.w)).map(w => ({ date: w.date, w: w.w, u: okUnit(w.u), ...(okNum(w.bf) ? { bf: w.bf } : {}), ...(okNum(w.waist) ? { waist: w.waist } : {}) }));
  if (d.targets && ['k', 'p', 'c', 'f', 'b'].every(q => okNum(d.targets[q]))) for (const q of ['k', 'p', 'c', 'f', 'b']) s.targets[q] = d.targets[q];
  if (Array.isArray(d.vegDays)) s.vegDays = [0, 1, 2, 3, 4, 5, 6].filter(x => d.vegDays.includes(x));
  const macros = x => ({ name: String(x.name || 'Food').slice(0, 60), qty: String(x.qty || '').slice(0, 60), p: okNum(x.p) || 0, c: okNum(x.c) || 0, f: okNum(x.f) || 0, b: okNum(x.b) || 0, k: okNum(x.k) });
  const okId = x => x && typeof x.id === 'string' && /^[\w-]+$/.test(x.id) && MEALS.includes(x.meal);
  if (Array.isArray(d.foods)) s.foods = d.foods.filter(okId).map(x => ({ id: x.id, meal: x.meal, days: ['n', 'd', 'v'].filter(q => Array.isArray(x.days) && x.days.includes(q)), ...macros(x) }));
  if (d.eaten && typeof d.eaten === 'object') for (const [date, e] of Object.entries(d.eaten)) if (isDate(date) && e && Array.isArray(e.items))
    s.eaten[date] = { ...(['n', 'd', 'v'].includes(e.type) ? { type: e.type } : {}), items: e.items.filter(okId).map(x => ({ id: x.id, ...(typeof x.food === 'string' && /^[\w-]+$/.test(x.food) ? { food: x.food } : {}), meal: x.meal, ...macros(x), x: okNum(x.x) || 1 })) };
  sortWeights(s);
  return s;
}
function sortWeights(s) { s.weights.sort((a, b) => a.date < b.date ? -1 : 1); }

let unreadable = false;
function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { return fresh(); }
  if (!raw) return fresh();
  try { const c = clean(JSON.parse(raw)); if (c) return c; } catch (e) { /* fall through */ }
  unreadable = true;
  try { localStorage.setItem(KEY + '.damaged', raw); } catch (e) { /* no room */ }
  return fresh();
}
let state = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
  catch (e) { toast('Phone storage for this app is full. Remove some pictures or export a backup.'); return false; }
}
addEventListener('storage', e => { if (e.key === KEY) { state = load(); applyTheme(); render(); } });

/* ---------- Helpers ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => iso(new Date());
const asDate = s => new Date(s + 'T12:00');
const dayDiff = (a, b) => Math.round((asDate(b) - asDate(a)) / 864e5);
const nice = (s, o) => asDate(s).toLocaleDateString(undefined, o || { month: 'short', day: 'numeric', ...(s.slice(0, 4) !== today().slice(0, 4) ? { year: 'numeric' } : {}) });
const ago = s => { const n = dayDiff(s, today()); return n === 0 ? 'Today' : n === 1 ? 'Yesterday' : nice(s, { weekday: 'long', month: 'short', day: 'numeric', ...(s.slice(0, 4) !== today().slice(0, 4) ? { year: 'numeric' } : {}) }); };
const conv = (w, from, to) => w == null ? null : from === to ? w : Math.round((to === 'kg' ? w / LB : w * LB) * 10) / 10;
const show = x => conv(x.w, x.u, state.unit);
const parse = v => { const t = String(v).trim().replace(',', '.'); if (t === '') return null; return okNum(Number(t)); };

const allExercises = () => [
  ...EXERCISES,
  ...state.custom.map(c => ({ ...c, custom: true }))
];
const exById = id => allExercises().find(e => e.id === id);
// A day's plan with deleted exercises left out
const planFor = d => state.plan[d].items.map((it, i) => ({ k: it.k, i, ex: it.ids.map(exById).filter(e => e && !e.archived) })).filter(it => it.ex.length);
// Set and rep target: the selected day first, then any day that has the exercise
function targetFor(id) {
  for (const d of [planDay, 0, 1, 2, 3, 4, 5, 6]) { const it = state.plan[d].items.find(x => x.ids.includes(id)); if (it) return { ...TARGETS[it.k], k: it.k }; }
  return null;
}
const getLog = (ex, date) => state.logs.find(l => l.ex === ex && l.date === date);
const doneSets = l => l.sets.filter(s => s.done);
const prevLog = (ex, date) => state.logs.filter(l => l.ex === ex && l.date < date && doneSets(l).length).sort((a, b) => a.date < b.date ? 1 : -1)[0];
const setText = (s, ex) => {
  const w = show(s), r = s.r ?? 0;
  if (ex && ex.timed) return `${r}s${w ? ` +${w}` : ''}`;
  return w ? `${w} × ${r}` : `${r} reps`;
};
const bestSet = l => doneSets(l).reduce((b, s) => !b || (conv(s.w, s.u, 'kg') || 0) > (conv(b.w, b.u, 'kg') || 0) || ((conv(s.w, s.u, 'kg') || 0) === (conv(b.w, b.u, 'kg') || 0) && s.r > b.r) ? s : b, null);

const P = {
  dumbbell: '<path d="M6.500 7v10M3.500 9.500v5M17.500 7v10M20.500 9.500v5M6.500 12h11"/>',
  scale: '<path d="M4 17l5-6 4 3 7-8"/><path d="M4 21h16"/>',
  history: '<path d="M4 6h3M4 12h3M4 18h3M11 6h9M11 12h9M11 18h9"/>',
  up: '<path d="M6 14l6-6 6 6"/>',
  food: '<path d="M4 11h16a8 8 0 0 1-5 7.400V20H9v-1.600A8 8 0 0 1 4 11zM8 7.500c0-1.500 1.500-1.500 1.500-3M13 7.500c0-1.500 1.500-1.500 1.500-3"/>',
  gear: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.600"/><circle cx="8" cy="17" r="2.600"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', back: '<path d="M15 5l-7 7 7 7"/>', check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>', picture: '<rect x="3.500" y="5" width="17" height="14" rx="2.500"/><path d="M4 16l4.500-4.500L13 16l2.500-2.500L20 18"/><circle cx="15.500" cy="9.500" r="1.200"/>',
  trash: '<path d="M5 7h14M10 7V4.500h4V7M7 7l1 12.500h8L17 7"/>', pause: '<path d="M9 6v12M15 6v12"/>', play: '<path d="M8 5.500v13l10.500-6.500z"/>'
};
const icon = (n, s = 24) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;
const dot = g => `<span class="plate-dot" style="--dot:var(--${g})"></span>`;

function picture(e, moving) {
  const url = state.pictures[e.id], col = `var(--${e.group})`;
  if (url) return `<img src="${esc(url)}" alt="${esc(e.name)}" ${moving ? '' : 'loading="lazy"'} data-pic referrerpolicy="no-referrer">`;
  if (e.fig) return moving ? `<svg viewBox="0 0 240 190" role="img" aria-label="${esc(e.name)} from start to finish"><g id="fig"></g></svg>` : Figure.still(e.fig, col);
  return `<span class="flex h-full w-full items-center justify-center text-5xl font-bold" style="color:${col}">${esc(e.name.charAt(0).toUpperCase())}</span>`;
}
// A picture URL that fails to load falls back to a plain message.
document.addEventListener('error', e => {
  if (e.target.matches && e.target.matches('img[data-pic]')) {
    const s = document.createElement('span'); s.className = 'p-3 text-center text-sm text-soft'; s.textContent = 'Picture did not load'; e.target.replaceWith(s);
  }
}, true);

let toastT;
function toast(msg, undo) {
  clearTimeout(toastT);
  $('#toast').innerHTML = `<div class="pointer-events-auto flex min-h-[48px] items-center justify-between gap-3 rounded-xl bg-act px-4 py-1 text-[15px] font-medium text-onact"><span>${esc(msg)}</span>${undo ? '<button class="min-h-[44px] px-2 font-bold underline" data-act="undo">Undo</button>' : ''}</div>`;
  undoFn = undo || null;
  toastT = setTimeout(() => { $('#toast').innerHTML = ''; undoFn = null; }, undo ? 6000 : 3500);
}
let undoFn = null;

function applyTheme() {
  const light = state.theme === 'light' || (state.theme === 'auto' && matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  $('meta[name=theme-color]').content = light ? '#eef2f6' : '#17212c';
}
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { applyTheme(); if (route().name === 'weight') render(); });

/* ---------- Routing ---------- */
function route() {
  const [name, id, date] = location.hash.replace(/^#\/?/, '').split('/');
  if (name === 'exercise' && exById(id)) return { name, id, date: isDate(date) && date <= today() ? date : null };
  return { name: ['food', 'weight', 'history', 'settings'].includes(name) ? name : 'workouts' };
}
const scrolls = {};
let shown = null, mode = 'plan', filter = 'All', planDay = new Date().getDay(), planSeen = today(), chart = null, stopAnim = null, range = 'all', logDate = null, openedFrom = '#/workouts';

function render() {
  const r = route(), key = location.hash || '#/workouts';
  if (stopAnim) { stopAnim(); stopAnim = null; }
  if (chart) { chart.destroy(); chart = null; }
  if (shown && shown !== key && !shown.startsWith('#/exercise')) openedFrom = shown;
  $('#view').innerHTML = ({ workouts: viewWorkouts, exercise: viewExercise, food: viewFood, weight: viewWeight, history: viewHistory, settings: viewSettings })[r.name](r);
  const tab = { exercise: openedFrom.startsWith('#/history') ? 'history' : 'workouts', settings: '' }[r.name] ?? r.name;
  $('#nav').innerHTML = [['workouts', 'Workouts', 'dumbbell'], ['food', 'Food', 'food'], ['weight', 'Weekly Weight', 'scale'], ['history', 'History', 'history']]
    .map(([id, t, i]) => `<a href="#/${id}" ${tab === id ? 'aria-current="page"' : ''} class="flex min-h-[60px] flex-col items-center justify-center gap-1 whitespace-nowrap text-[13px] ${tab === id ? 'font-bold text-ink' : 'font-medium text-soft'}">${icon(i)}<span style="font-stretch:88%">${t}</span></a>`).join('');
  if (r.name === 'exercise') startAnim(exById(r.id));
  if (r.name === 'weight') drawChart();
  if (shown !== key) { scrollTo(0, key.startsWith('#/exercise') ? 0 : scrolls[key] || 0); if (shown) $('#view').focus({ preventScroll: true }); shown = key; }
}
addEventListener('scroll', () => { if (shown) scrolls[shown] = scrollY; }, { passive: true });
addEventListener('hashchange', () => { if ($('#sheet').open) $('#sheet').close(); render(); });

const header = (title, right = '') => `<header class="flex min-h-[56px] items-center justify-between gap-2"><h1 class="text-[28px] leading-tight">${title}</h1><div class="-mr-2 flex">${right}<a href="#/settings" class="icon-btn" aria-label="Settings">${icon('gear')}</a></div></header>`;

/* ---------- Workouts ---------- */
const lastLine = e => {
  const now = getLog(e.id, today()), n = now ? doneSets(now).length : 0, p = prevLog(e.id, today());
  return n ? `<span class="font-semibold text-good">${n} ${n === 1 ? 'set' : 'sets'} done today</span>` : p ? `Last ${esc(e.timed || !show(bestSet(p)) ? setText(bestSet(p), e) : `${show(bestSet(p))} ${state.unit} × ${bestSet(p).r}`)}` : 'Not logged yet';
};
function viewWorkouts() {
  if (planSeen !== today()) { planSeen = today(); planDay = new Date().getDay(); }
  return header('Workouts', `<button class="icon-btn" data-act="new-ex" aria-label="Add exercise">${icon('plus')}</button>`)
    + `<div class="seg mt-1" role="group" aria-label="View">${[['plan', 'My plan'], ['library', 'All exercises']].map(([v, t]) => `<button data-act="mode" data-v="${v}" aria-pressed="${mode === v}">${t}</button>`).join('')}</div>`
    + (mode === 'plan' ? viewPlan() : viewLibrary());
}
function viewPlan() {
  const now = new Date().getDay(), items = planFor(planDay), day = state.plan[planDay];
  const strip = `<div class="mt-4 grid grid-cols-7 gap-0.5" role="group" aria-label="Day">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button data-act="day" data-v="${d}" aria-pressed="${planDay === d}" aria-label="${DAYS[d]}${d === now ? ', today' : ''}" class="flex min-h-[52px] flex-col items-center justify-center rounded-xl text-[15px] ${planDay === d ? 'bg-act font-semibold text-onact' : 'font-medium text-soft'}">${DAYS[d].slice(0, 3)}<span class="mt-1 h-1.5 w-1.5 rounded-full ${d === now ? 'bg-current' : ''}"></span></button>`).join('')}</div>`;
  const title = `<h2 class="mt-5 text-[22px] leading-tight">${esc(day.title || DAYS[planDay])}</h2>`;
  if (!items.length) {
    let n = planDay; do n = (n + 1) % 7; while (!planFor(n).length && n !== planDay);
    return strip + title + `<p class="mt-2 text-[17px]">${n === planDay ? 'Your plan is empty. Add exercises in settings.' : `Nothing to lift. Next up is ${DAYS[n]}: ${esc(state.plan[n].title.charAt(0).toLowerCase() + state.plan[n].title.slice(1) || 'your workout')}.`}</p>${n === planDay ? '' : `<button class="btn-soft mt-4" data-act="day" data-v="${n}">See ${DAYS[n]}</button>`}`;
  }
  const isDone = it => it.ex.some(e => { const l = getLog(e.id, today()); return l && doneSets(l).length; });
  const done = items.filter(isDone).length;
  const row = e => `<a href="#/exercise/${e.id}" class="flex items-center gap-3 py-2 active:opacity-80"><div class="picture h-[76px] w-24 shrink-0 rounded-xl">${picture(e)}</div><div class="min-w-0"><div class="text-[17px] font-semibold leading-snug">${esc(e.name)}</div><div class="tnum mt-0.5 text-[15px] text-soft">${lastLine(e)}</div></div></a>`;
  const block = (k, name) => {
    const x = items.filter(it => it.k === k), t = TARGETS[k];
    return x.length ? `<section class="mt-6"><div class="flex items-baseline justify-between"><h3 class="text-lg font-bold">${name}</h3><span class="tnum text-[15px] text-soft">${t.sets} sets of ${t.lo}–${t.hi}</span></div><ul class="mt-1 divide-y divide-line/30">${x.map(it => `<li class="py-1">${it.ex.map(row).join('<div class="pl-[108px] text-sm font-medium text-soft">or</div>')}</li>`).join('')}</ul></section>` : '';
  };
  return strip + title + `<p class="mt-1 text-[15px] text-soft">${done === items.length ? 'All exercises logged today.' : done ? `${done} of ${items.length} exercises logged today.` : `${items.length} exercises. Stop 1–2 reps short of failure.`}</p>`
    + block('c', 'Compound') + block('i', 'Isolation')
    + `<button class="btn-soft mt-6 w-full" data-act="edit-day" data-v="${planDay}">Edit ${DAYS[planDay]}</button>`;
}
function viewLibrary() {
  const all = allExercises().filter(e => !e.archived), items = filter === 'All' ? all : all.filter(e => e.group === filter);
  const chips = ['All', ...GROUPS].map(g => `<button class="chip" data-act="filter" data-v="${g}" aria-pressed="${filter === g}">${GROUPS.includes(g) ? dot(g) : ''}${g}</button>`).join('');
  const tile = e => `<a href="#/exercise/${e.id}" class="block active:opacity-80"><div class="picture aspect-[5/4] rounded-2xl">${picture(e)}</div><div class="px-1 pb-1 pt-2"><div class="font-semibold leading-snug">${esc(e.name)}</div><div class="tnum mt-0.5 text-sm text-soft">${lastLine(e)}</div></div></a>`;
  return `<div class="noscroll sticky top-0 z-10 -mx-4 flex gap-1 overflow-x-auto bg-floor px-4 pb-2" style="padding-top:calc(8px + env(safe-area-inset-top))" id="chips">${chips}</div>`
    + GROUPS.map(g => {
      const x = items.filter(e => e.group === g);
      return x.length ? `<section class="mt-6"><h2 class="mb-3 flex items-center gap-2 text-lg">${dot(g)}${g}</h2><div class="grid grid-cols-2 gap-x-3 gap-y-4">${x.map(tile).join('')}</div></section>` : '';
    }).join('')
    + `<button class="btn-soft mt-8 w-full" data-act="new-ex">${icon('plus', 20)}Add your own exercise</button>`;
}

/* ---------- Exercise logger ---------- */
function rowsFor(ex, date) {
  const l = getLog(ex, date);
  if (l) return l.sets;
  const p = prevLog(ex, date);
  return Array.from({ length: p ? doneSets(p).length : 3 }, () => ({ w: null, u: state.unit, r: null, done: false }));
}
// Returns the stored log, creating it on first change so opening an exercise saves nothing.
function editable(ex, date) {
  let l = getLog(ex, date);
  if (!l) { l = { ex, date, sets: rowsFor(ex, date) }; state.logs.push(l); }
  return l;
}
function viewExercise(r) {
  const e = exById(r.id);
  logDate = r.date || today();
  const isToday = logDate === today();
  const past = state.logs.filter(l => l.ex === e.id && l.date !== logDate && doneSets(l).length).sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 6);
  const drawn = e.fig && !state.pictures[e.id];
  return `<header class="-ml-3 flex min-h-[56px] items-center"><a href="${openedFrom}" class="icon-btn" aria-label="Back">${icon('back')}</a><h1 class="min-w-0 flex-1 break-words text-2xl leading-tight">${esc(e.name)}</h1></header>
  ${isToday ? '' : `<p class="mb-3 rounded-xl bg-raised px-4 py-3 text-[15px]">You are editing <span class="font-semibold">${nice(logDate, { weekday: 'long', month: 'long', day: 'numeric' })}</span>.</p>`}
  <div class="relative"><div class="picture aspect-[8/5] rounded-2xl">${picture(e, true)}</div>
    <div class="absolute bottom-2 right-2 flex rounded-full bg-panel/85">${drawn ? `<button class="icon-btn" data-act="anim" aria-label="Pause illustration">${icon('pause', 22)}</button>` : ''}<button class="icon-btn" data-act="edit-ex" data-id="${e.id}" aria-label="${e.custom ? 'Edit exercise' : 'Change picture'}">${icon('picture', 22)}</button></div></div>
  <p class="mt-3 flex items-center gap-2 text-[15px] text-soft">${dot(e.group)}${esc(e.works || e.group)}</p>
  ${e.cues ? `<details class="mt-1"><summary class="flex min-h-[44px] cursor-pointer items-center text-[15px] font-semibold underline decoration-line underline-offset-4">How to do it</summary><ul class="list-disc space-y-2 pb-2 pl-5 text-[15px] leading-relaxed">${e.cues.map(c => `<li>${esc(c)}</li>`).join('')}</ul></details>` : ''}
  <div class="mt-4 flex items-center justify-between"><h2 class="text-lg">Sets</h2><div class="seg" role="group" aria-label="Weight unit">${unitButtons()}</div></div>
  ${goal(e)}
  <div id="sets" class="mt-3">${setsHtml(e)}</div>
  ${isToday ? nextUp(e) : ''}
  <div class="mt-6"><h2 class="text-lg">Rest between sets</h2>
    <div class="mt-2 flex items-center gap-2"><div class="seg flex-1" role="group" aria-label="Rest length">${RESTS.map(s => `<button data-act="rest" data-v="${s}" aria-pressed="${state.rest === s}">${s}s</button>`).join('')}</div><button class="btn-soft" data-act="start-rest">Start</button></div>
    <p class="mt-2 text-sm text-soft">${state.autoRest ? 'Starts by itself when you check off a set.' : 'Automatic start is off in settings.'}</p></div>
  ${past.length ? `<section class="mt-8"><h2 class="text-lg">Earlier workouts</h2><ul class="mt-1 divide-y divide-line/30">${past.map(l => `<li class="flex gap-4 py-3 text-[15px]"><span class="w-20 shrink-0 text-soft">${nice(l.date)}</span><span class="tnum">${doneSets(l).map(s => `<span class="mr-3 inline-block whitespace-nowrap">${esc(setText(s, e))}</span>`).join('')}</span></li>`).join('')}</ul></section>` : ''}`;
}
// The plan's target, plus what to do about it given last time's sets
function goal(e) {
  const t = targetFor(e.id); if (!t || e.timed) return '';
  const p = prevLog(e.id, logDate), sets = p ? doneSets(p) : [], min = +t.sets[0];
  const top = sets.length >= min && sets.every(s => s.r >= t.hi);
  const tip = top ? `You reached ${t.hi} reps on every set last time. Add ${e.body ? 'reps or some weight' : 'weight'} today.` : sets.length ? `Build up to ${t.hi} reps on every set, then add weight.` : 'Stop 1–2 reps short of failure.';
  return `<p class="mt-2 text-[15px] leading-relaxed"><span class="font-semibold">${t.sets} sets of ${t.lo}–${t.hi} reps.</span> <span class="${top ? 'font-semibold text-good' : 'text-soft'}">${tip}</span></p>`;
}
function nextUp(e) {
  const items = planFor(planDay), i = items.findIndex(it => it.ex.some(x => x.id === e.id)), n = i < 0 ? null : items[i + 1];
  return n ? `<a href="#/exercise/${n.ex[0].id}" class="btn-soft mt-5 w-full text-center leading-snug">Next: ${n.ex.map(x => esc(x.name)).join(' or ')}</a>` : i >= 0 ? '<a href="#/workouts" class="btn-soft mt-5 w-full">Last one. Back to plan</a>' : '';
}
const unitButtons = () => ['lb', 'kg'].map(u => `<button data-act="unit" data-v="${u}" aria-pressed="${state.unit === u}">${u === 'lb' ? 'lbs' : 'kg'}</button>`).join('');

function verdict(s, p) {
  if (!s.done || !p || !p.r) return '';
  const w = conv(s.w, s.u, 'kg') || 0, pw = conv(p.w, p.u, 'kg') || 0, d = Math.abs(w - pw) < 0.06 ? 0 : w - pw;
  if (d > 0 && s.r >= p.r) { const g = Math.round(((show(s) || 0) - (show(p) || 0)) * 10) / 10; return `Up ${g} ${state.unit}`; }
  if (d === 0 && s.r > p.r) return `Up ${s.r - p.r}`;
  if (d > 0) return 'Heavier';
  return d === 0 && s.r === p.r ? 'Matched' : '';
}
function setsHtml(e) {
  const rows = rowsFor(e.id, logDate), p = prevLog(e.id, logDate), prev = p ? doneSets(p) : [];
  const t = e.timed ? null : targetFor(e.id), hint = t ? `${t.lo}–${t.hi}` : '0';
  const repWord = e.timed ? 'Seconds' : 'Reps';
  const head = `<div class="setrow mb-1 text-[13px] text-soft"><span></span><span>${p ? esc(nice(p.date)) : 'Last time'}</span><span class="text-center">Weight (${state.unit === 'lb' ? 'lbs' : 'kg'})</span><span class="text-center">${repWord}</span><span class="text-center">Done</span></div>`;
  const body = rows.map((s, i) => {
    const q = prev[i], v = verdict(s, q);
    return `<div class="setrow min-h-[60px] ${s.done ? 'is-done' : ''}" data-i="${i}">
      <span class="tnum text-center font-semibold text-soft">${i + 1}</span>
      <span class="tnum text-[15px] leading-tight">${q ? `<button class="min-h-[48px] w-full text-left" data-act="copy-prev" aria-label="Copy last time, ${esc(setText(q, e))}, into set ${i + 1}">${esc(setText(q, e))}${v ? `<span class="block text-[13px] font-semibold ${v === 'Matched' ? 'text-soft' : 'text-good'}">${v}</span>` : ''}</button>` : '<span class="text-soft">None</span>'}</span>
      <input class="num" type="text" inputmode="decimal" enterkeyhint="next" autocomplete="off" data-f="w" aria-label="Set ${i + 1} weight in ${state.unit}" value="${show(s) ?? ''}" placeholder="${q ? show(q) ?? (e.body ? 'body' : '0') : e.body ? 'body' : '0'}">
      <input class="num" type="text" inputmode="numeric" enterkeyhint="done" autocomplete="off" data-f="r" aria-label="Set ${i + 1} ${repWord.toLowerCase()}" value="${s.r ?? ''}" placeholder="${q ? q.r : hint}">
      <button class="tick" role="checkbox" aria-checked="${s.done}" aria-label="Set ${i + 1} done" data-act="tick">${icon('check', 28)}</button></div>`;
  }).join('');
  const done = rows.filter(s => s.done);
  const vol = Math.round(done.reduce((a, s) => a + (show(s) || 0) * (s.r || 0), 0));
  return head + body + `<div class="mt-3 flex gap-2"><button class="btn-main flex-1" data-act="add-set">${icon('plus', 20)}Add set</button>${rows.length > 1 ? '<button class="btn-soft" data-act="drop-set">Remove last</button>' : ''}</div>`
    + (vol && !e.timed ? `<p class="tnum mt-3 text-[15px] text-soft">Total lifted: <span class="font-semibold text-ink">${vol.toLocaleString()} ${state.unit}</span></p>` : '');
}
const redrawSets = () => { $('#sets').innerHTML = setsHtml(exById(route().id)); };

let animPaused = matchMedia('(prefers-reduced-motion: reduce)').matches;
function startAnim(e) {
  const g = $('#fig'); if (!g) return;
  const col = `var(--${e.group})`; let raf, last = 0, t0 = performance.now(), held = 0;
  const paint = t => { g.innerHTML = Figure.frame(e.fig, col, t); };
  paint(1);
  const loop = now => {
    if (animPaused) { held += now - (last || now); last = now; }
    else if (now - last > 30) { last = now; paint((1 - Math.cos((now - t0 - held) / 2600 * 2 * Math.PI)) / 2); }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  setAnimButton();
  stopAnim = () => cancelAnimationFrame(raf);
}
function setAnimButton() { const b = $('[data-act=anim]'); if (b) { b.innerHTML = icon(animPaused ? 'play' : 'pause', 22); b.setAttribute('aria-label', animPaused ? 'Play illustration' : 'Pause illustration'); } }

/* ---------- Rest timer (stored as an end time, so it survives reloads and app switching) ---------- */
let timer = null, tick = null, audio = null, wake = null;
try { timer = JSON.parse(localStorage.getItem(TIMER_KEY)); if (!timer || !(timer.end > Date.now())) timer = null; } catch (e) { timer = null; }
const storeTimer = () => { try { timer ? localStorage.setItem(TIMER_KEY, JSON.stringify(timer)) : localStorage.removeItem(TIMER_KEY); } catch (e) { /* not critical */ } };
function unlockAudio() { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state !== 'running') audio.resume(); } catch (e) { audio = null; } }
async function keepAwake(on) {
  try {
    if (on && !wake && 'wakeLock' in navigator) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); if (!timer) wake.release(); }
    else if (!on && wake) wake.release();
  } catch (e) { wake = null; }
}
function startRest(sec) { unlockAudio(); timer = { end: Date.now() + sec * 1000, total: sec }; storeTimer(); keepAwake(true); drawTimer(); runTimer(); }
function stopRest() { timer = null; storeTimer(); clearInterval(tick); keepAwake(false); $('#timer').hidden = true; $('#timer').innerHTML = ''; }
function runTimer() { clearInterval(tick); tick = setInterval(updateTimer, 200); }
function drawTimer() {
  $('#timer').hidden = false;
  $('#timer').innerHTML = `<div class="overflow-hidden rounded-2xl bg-raised"><div class="flex items-center gap-1 py-1.5 pl-4 pr-1.5"><div class="flex-1"><div class="text-[13px] text-soft">Rest</div><div id="tleft" class="tnum text-[28px] font-bold leading-none" role="timer"></div></div>
    <button class="min-h-[48px] px-3 font-semibold" data-act="t-less" aria-label="15 seconds less">−15s</button><button class="min-h-[48px] px-3 font-semibold" data-act="t-more" aria-label="15 seconds more">+15s</button><button class="btn-main px-4" data-act="t-skip">Skip</button></div><div class="h-1 bg-floor"><div id="tbar" class="h-full bg-good"></div></div></div>`;
  updateTimer();
}
function updateTimer() {
  if (!timer) return;
  const left = timer.end - Date.now();
  if (left <= 0) return finishRest(left > -4000);
  const s = Math.ceil(left / 1000);
  $('#tleft').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  $('#tbar').style.width = Math.min(100, left / timer.total / 10) + '%';
}
function finishRest(onTime) {
  stopRest();
  toast('Rest is over. Start your next set.');
  if (!onTime) return;
  if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate([200, 100, 200]);
  if (audio) try { [0, .25, .5].forEach((d, i) => { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + d; o.frequency.value = i === 2 ? 1175 : 880; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.35, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .2); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + .22); }); } catch (e) { /* silent */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (timer) { updateTimer(); if (timer) keepAwake(true); } if (['workouts', 'food'].includes(route().name) && !sheet.open) render(); } });

/* ---------- Weekly weight ---------- */
// Weekly check-in rule from the macros sheet, on Monday-to-Sunday averages
const mondayOf = d => { const t = asDate(d); t.setDate(t.getDate() - (t.getDay() + 6) % 7); return iso(t); };
function checkIn() {
  const wk = {}; state.weights.forEach(w => { const m = mondayOf(w.date); (wk[m] = wk[m] || []).push(conv(w.w, w.u, 'kg')); });
  const ks = Object.keys(wk).sort(); if (ks.length < 2) return null;
  const mean = k => wk[k].reduce((a, b) => a + b, 0) / wk[k].length, [a, b] = ks.slice(-2), gap = dayDiff(a, b) / 7;
  const total = mean(b) - mean(a), rate = Math.round(total / gap * 100) / 100, u = state.unit, avg = round1(u === 'kg' ? mean(b) : mean(b) * LB), diff = Math.round((u === 'kg' ? total : total * LB) * 100) / 100;
  const [head, tip] = rate < -0.5 ? ['Losing too fast', 'Add 150–200 kcal a day.'] : rate > -0.1 ? [rate > 0.1 ? 'Weight is up' : 'Weight is flat', 'If waist and body fat have also been flat for 2 weeks or more, cut about 150 kcal a day.'] : ['On track', 'Keep your targets.'];
  return { head, tip, act: head !== 'On track', line: `Week of ${nice(b)} averages ${avg} ${u}, ${diff === 0 ? 'the same as' : `${Math.abs(diff)} ${u} ${diff < 0 ? 'below' : 'above'}`} ${gap === 1 ? 'the week before' : `the week of ${nice(a)}`}.` };
}
const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
function viewWeight() {
  const W = state.weights, u = state.unit, last = W[W.length - 1];
  let hint = '';
  if (last) { const n = dayDiff(last.date, today()); hint = n >= 7 ? `Your last weigh-in was ${n} days ago. Time for this week’s.` : n >= 0 ? `Next weekly weigh-in: ${nice(iso(new Date(asDate(last.date).getTime() + 7 * 864e5)), { weekday: 'long', month: 'short', day: 'numeric' })}.` : ''; }
  const form = `<form id="wform" class="mt-3"><div class="grid grid-cols-2 gap-3"><label class="min-w-0 text-sm text-soft">Weight (${u === 'lb' ? 'lbs' : 'kg'})<input id="wval" class="num mt-1" type="text" inputmode="decimal" autocomplete="off" placeholder="${last ? show(last) : '0'}"></label><label class="min-w-0 text-sm text-soft">Date<input id="wdate" class="field mt-1" type="date" value="${today()}" max="${today()}"></label></div><div class="mt-3 grid grid-cols-2 gap-3">${field('wbf', 'Body fat %, optional', '', last && last.bf ? last.bf : '')}${field('wwaist', 'Waist in cm, optional', '', last && last.waist ? last.waist : '')}</div><button class="btn-main mt-3 w-full">Save weight</button><p id="werr" role="alert" class="mt-2 text-[15px] text-bad empty:hidden"></p></form>`;
  if (!W.length) return header('Weekly weight') + `<p class="mt-2 text-[17px] leading-relaxed">Log your weight once a week, ideally the same morning each time. Your trend shows up here after the first entry.</p>` + form;
  const a = show(W[0]), b = show(last), diff = Math.round((b - a) * 10) / 10, ci = checkIn();
  return header('Weekly weight') + `
  <div class="mt-1 flex items-end justify-between"><div><div class="text-[15px] text-soft">Current</div><div class="tnum text-5xl font-bold leading-none" style="font-stretch:88%">${b}<span class="ml-1 text-xl font-semibold text-soft">${u}</span></div></div>
    <dl class="tnum grid grid-cols-[auto_auto] gap-x-3 text-right text-[15px]"><dt class="text-soft">Start, ${nice(W[0].date)}</dt><dd class="font-semibold">${a}</dd><dt class="text-soft">Total change</dt><dd class="font-semibold">${signed(diff)}</dd></dl></div>
  <div class="mt-5 rounded-2xl bg-panel p-3"><div class="relative h-56 min-w-0 overflow-hidden"><canvas id="chart" role="img" aria-label="Line chart of body weight from ${a} ${u} on ${nice(W[0].date)} to ${b} ${u} on ${nice(last.date)}"></canvas></div>
    <div class="seg mt-3" role="group" aria-label="Chart range">${[['8w', '8 weeks'], ['6m', '6 months'], ['all', 'All']].map(([v, t]) => `<button data-act="range" data-v="${v}" aria-pressed="${range === v}">${t}</button>`).join('')}</div></div>
  ${ci ? `<section class="mt-4 rounded-2xl bg-panel p-4"><h2 class="text-lg">${ci.head}</h2><p class="mt-1 text-[16px] leading-relaxed">${ci.tip}</p><p class="tnum mt-1 text-[15px] leading-relaxed text-soft">${ci.line}</p>${ci.act ? '<button class="btn-soft mt-3 w-full" data-act="edit-targets">Change daily targets</button>' : ''}</section>` : ''}
  <h2 class="mt-7 text-lg">Log weight</h2><p class="mt-1 text-[15px] text-soft">${hint}</p>${form}
  <h2 class="mt-7 text-lg">Entries</h2><ul class="mt-1 divide-y divide-line/30">${W.map((w, i) => ({ w, i })).reverse().map(({ w, i }) => { const d = i ? Math.round((show(w) - show(W[i - 1])) * 10) / 10 : null; return `<li class="tnum flex min-h-[52px] items-center gap-3"><span class="flex-1">${nice(w.date)}${w.bf || w.waist ? `<span class="block text-sm text-soft">${[w.bf ? w.bf + '% fat' : '', w.waist ? w.waist + ' cm' : ''].filter(Boolean).join(', ')}</span>` : ''}</span><span class="w-16 text-right text-[15px] text-soft">${d == null ? 'Start' : d ? signed(d) : 'Same'}</span><span class="w-24 text-right font-semibold">${show(w)} ${u}</span><button class="icon-btn -mr-3 text-soft" data-act="del-weight" data-v="${w.date}" aria-label="Delete ${nice(w.date)}">${icon('trash', 20)}</button></li>`; }).join('')}</ul>`;
}
function drawChart() {
  const c = $('#chart'); if (!c || !window.Chart) return;
  const cut = { '8w': 56, '6m': 183, all: 1e6 }[range];
  const pts = state.weights.filter(w => dayDiff(w.date, today()) <= cut).map(w => ({ x: asDate(w.date).getTime(), y: show(w) }));
  const css = getComputedStyle(document.documentElement), rgb = (n, a = 1) => `rgb(${css.getPropertyValue('--c-' + n).trim()} / ${a})`;
  const font = { family: 'Archivo, sans-serif', size: 13 }, day = 864e5;
  const lo = pts.length ? pts[0].x : Date.now(), hi = pts.length ? pts[pts.length - 1].x : Date.now(), pad = Math.max((hi - lo) * .03, hi === lo ? 7 * day : day);
  const label = x => new Date(x).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  chart = new Chart(c, {
    type: 'line',
    data: { datasets: [{ data: pts, borderColor: rgb('ink'), borderWidth: 2.5, tension: .25, cubicInterpolationMode: 'monotone', pointRadius: pts.length > 40 ? 0 : 4, pointHoverRadius: 7, pointBackgroundColor: rgb('ink'), pointBorderColor: rgb('panel'), pointBorderWidth: 1.5 }] },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'nearest', axis: 'x', intersect: false },
      plugins: { legend: { display: false }, tooltip: { displayColors: false, backgroundColor: rgb('act'), titleColor: rgb('onact'), bodyColor: rgb('onact'), titleFont: { ...font, weight: 400 }, bodyFont: { ...font, size: 17, weight: 700 }, padding: 10,
        callbacks: { title: i => new Date(i[0].parsed.x).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }), label: i => `${i.parsed.y} ${state.unit}` } } },
      scales: {
        x: { type: 'linear', min: lo - pad, max: hi + pad, grid: { display: false }, border: { color: rgb('line', .5) },
          afterBuildTicks: ax => { const k = Math.min(4, new Set(pts.map(p => p.x)).size); ax.ticks = k < 2 ? pts.slice(0, 1).map(p => ({ value: p.x })) : Array.from({ length: k }, (_, i) => ({ value: lo + (hi - lo) * i / (k - 1) })); },
          ticks: { color: rgb('soft'), font, maxRotation: 0, autoSkip: false, callback: label } },
        y: { grace: '15%', grid: { color: rgb('line', .22) }, border: { display: false }, ticks: { color: rgb('soft'), font, maxTicksLimit: 5, callback: v => Math.round(v * 10) / 10 } }
      }
    }
  });
}

/* ---------- Food ---------- */
let foodDate = today(), foodSeen = today();
const kcal = x => x.k != null ? x.k : x.p * 4 + x.c * 4 + x.f * 9;
const round1 = n => Math.round(n * 10) / 10;
const num = n => Math.round(n).toLocaleString();
const dayOf = date => state.eaten[date] || { items: [] };
const editDay = date => state.eaten[date] || (state.eaten[date] = { items: [] });
const typeOf = date => dayOf(date).type || (state.vegDays.includes(asDate(date).getDay()) ? 'v' : 'n');
const planned = (type, meal) => state.foods.filter(f => f.meal === meal && f.days.includes(type));
const sum = items => items.reduce((t, i) => { const x = i.x == null ? 1 : i.x; t.k += kcal(i) * x; t.p += i.p * x; t.c += i.c * x; t.f += i.f * x; t.b += i.b * x; return t; }, { k: 0, p: 0, c: 0, f: 0, b: 0 });
const portion = f => ({ id: uid(), food: f.id, meal: f.meal, name: f.name, qty: f.qty, p: f.p, c: f.c, f: f.f, b: f.b, k: f.k, x: 1 });
const shiftDay = (d, n) => { const t = asDate(d); t.setDate(t.getDate() + n); return iso(t); };

function viewFood() {
  if (foodSeen !== today()) { if (foodDate === foodSeen) foodDate = today(); foodSeen = today(); }
  const type = typeOf(foodDate), items = dayOf(foodDate).items, t = sum(items), T = state.targets, isT = foodDate === today();
  const plan = sum(MEALS.flatMap(m => planned(type, m)));
  const left = Math.round(T.k) - Math.round(t.k);
  const bar = (v, max, col) => `<div class="mt-1.5 h-2 overflow-hidden rounded-full bg-floor"><div class="h-full rounded-full ${col}" style="width:${max ? Math.min(100, v / max * 100) : 0}%"></div></div>`;
  const macro = (q, name) => `<div><div class="flex items-baseline justify-between gap-1 whitespace-nowrap text-[15px]"><span class="text-soft">${name}</span><span class="tnum"><span class="font-semibold">${num(t[q])}</span><span class="text-soft">/${num(T[q])} g</span></span></div>${bar(t[q], T[q], (q === 'p' || q === 'b') && t[q] >= T[q] ? 'bg-good' : 'bg-soft')}</div>`;
  return header('Food', `<button class="icon-btn" data-act="add-food" data-v="snack" aria-label="Add food">${icon('plus')}</button>`) + `
  <div class="-mx-2 flex items-center justify-between"><button class="icon-btn" data-act="food-day" data-v="${shiftDay(foodDate, -1)}" aria-label="Previous day">${icon('back')}</button><span class="text-[17px] font-semibold">${ago(foodDate)}</span><button class="icon-btn" data-act="food-day" data-v="${shiftDay(foodDate, 1)}" aria-label="Next day" ${isT ? 'disabled style="opacity:.3"' : ''}><span class="rotate-180">${icon('back')}</span></button></div>
  <section class="mt-1 rounded-2xl bg-panel p-4" aria-label="Totals">
    <div class="flex items-end justify-between"><div class="tnum"><span class="text-[44px] font-bold leading-none" style="font-stretch:88%">${num(t.k)}</span><span class="ml-2 text-[15px] text-soft">of ${num(T.k)} kcal</span></div><span class="tnum pb-1 text-[15px] font-semibold">${left > 0 ? `${left.toLocaleString()} left` : left ? `${(-left).toLocaleString()} over` : 'On target'}</span></div>
    ${bar(t.k, T.k, 'bg-act')}
    <div class="mt-4 grid grid-cols-2 gap-x-5 gap-y-3">${macro('p', 'Protein')}${macro('c', 'Carbs')}${macro('f', 'Fat')}${macro('b', 'Fiber')}</div></section>
  <div class="seg mt-4" role="group" aria-label="Meal plan for this day">${Object.entries(TYPES).map(([v, n]) => `<button data-act="food-type" data-v="${v}" aria-pressed="${type === v}">${n}</button>`).join('')}</div>
  <p class="tnum mt-2 text-[15px] text-soft">The full plan is ${num(plan.k)} kcal with ${num(plan.p)} g protein.</p>
  ${MEALS.map(m => mealHtml(m, type, items)).join('')}
  ${weekHtml()}
  <button class="btn-soft mt-6 w-full" data-act="edit-targets">Change daily targets</button>`;
}
function mealHtml(meal, type, items) {
  const plan = planned(type, meal), mine = items.filter(i => i.meal === meal), ids = new Set(plan.map(f => f.id)), used = new Set();
  const rows = plan.map(f => { const e = mine.find(i => i.food === f.id && !used.has(i.id)); if (e) used.add(e.id); return { f, e }; });
  const extra = mine.filter(i => !used.has(i.id)).map(e => ({ e }));
  const all = plan.length && rows.every(x => x.e), eaten = sum(mine);
  const row = ({ f, e }) => {
    const x = e || f, n = e ? e.x : 1, qty = [n !== 1 ? `${round1(n * 100) / 100} ×` : '', esc(x.qty)].filter(Boolean).join(' ');
    return `<li class="flex items-center gap-3"><button class="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 py-2 text-left" data-act="food-edit" ${e ? `data-eaten="${e.id}"` : `data-food="${f.id}"`}><span class="min-w-0 flex-1"><span class="block font-semibold leading-snug">${esc(x.name)}</span><span class="block text-sm text-soft">${qty}</span></span><span class="tnum shrink-0 text-right text-[15px]"><span class="block">${num(kcal(x) * n)} kcal</span><span class="block text-sm text-soft">${round1(x.p * n)} g protein</span></span></button>
      <button class="tick shrink-0" role="checkbox" aria-checked="${!!e}" aria-label="Ate ${esc(x.name)}" data-act="eat" ${e ? `data-eaten="${e.id}"` : `data-food="${f.id}"`}>${icon('check', 28)}</button></li>`;
  };
  return `<section class="mt-7"><div class="flex min-h-[44px] items-center justify-between gap-3"><h2 class="text-lg">${meal[0].toUpperCase() + meal.slice(1)}${eaten.k ? ` <span class="tnum text-[15px] font-normal text-soft" style="font-stretch:100%">${num(eaten.k)} kcal</span>` : ''}</h2>${plan.length && !all ? `<button class="min-h-[44px] rounded-full bg-raised px-4 text-[15px] font-semibold" data-act="eat-all" data-v="${meal}">Ate it all</button>` : ''}</div>
    <ul class="divide-y divide-line/30">${[...rows, ...extra].map(row).join('')}</ul>
    <button class="flex min-h-[48px] items-center gap-2 text-[15px] font-semibold text-soft" data-act="add-food" data-v="${meal}">${icon('plus', 18)}Add to ${meal}</button></section>`;
}
function weekHtml() {
  const days = Array.from({ length: 7 }, (_, i) => shiftDay(foodDate, i - 6)).map(d => ({ d, t: sum(dayOf(d).items) })), on = days.filter(x => x.t.k > 0);
  if (!on.length) return '';
  const T = state.targets.k, max = Math.max(T * 1.15, ...days.map(x => x.t.k)), avg = q => on.reduce((a, x) => a + x.t[q], 0) / on.length;
  return `<section class="mt-8"><h2 class="text-lg">7 days</h2><p class="tnum mt-1 text-[15px] text-soft">Average ${num(avg('k'))} kcal and ${num(avg('p'))} g protein over ${on.length} logged ${on.length === 1 ? 'day' : 'days'}.</p>
    <div class="relative mt-3 grid h-36 grid-cols-7 gap-1 rounded-2xl bg-panel px-3 pb-8 pt-3"><div class="pointer-events-none absolute inset-x-3 border-t-2 border-dashed border-soft/70" style="bottom:${32 + T / max * 100}px"></div>
    ${days.map(x => `<button class="relative flex h-[100px] items-end" data-act="food-day" data-v="${x.d}" aria-label="${nice(x.d)}: ${num(x.t.k)} kcal"><span class="block w-full rounded-t-md ${x.d === foodDate ? 'bg-act' : 'bg-line'}" style="height:${x.t.k / max * 100}px"></span><span class="absolute inset-x-0 top-full pt-1.5 text-center text-[13px] ${x.d === foodDate ? 'font-semibold' : 'text-soft'}">${DAYS[asDate(x.d).getDay()].slice(0, 3)}</span></button>`).join('')}</div>
    <p class="mt-2 text-sm text-soft">The dashed line is your ${num(T)} kcal target.</p></section>`;
}
const field = (id, label, val, ph = '0') => `<label class="min-w-0 text-sm text-soft">${label}<input id="${id}" class="num mt-1" type="text" inputmode="decimal" autocomplete="off" value="${val ?? ''}" placeholder="${ph}"></label>`;

// Portion sheet, for a planned food or one already logged
function portionSheet(b) {
  const e = b.dataset.eaten && dayOf(foodDate).items.find(i => i.id === b.dataset.eaten), f = e ? state.foods.find(q => q.id === e.food) : state.foods.find(q => q.id === b.dataset.food), x = e || f;
  draft = { eaten: e ? e.id : null, food: f ? f.id : null, base: x };
  openSheet(`${sheetHead(esc(x.name))}<p class="text-[15px] text-soft">One portion is ${esc(x.qty || 'as entered')}.</p><form id="portionform" class="mt-4">
    <div class="seg" role="group" aria-label="Portions">${[0.5, 1, 1.5, 2].map(n => `<button type="button" data-act="portion" data-v="${n}">${n}</button>`).join('')}</div><div class="mt-3">${field('px', 'Portions', e ? e.x : 1)}</div>
    <p id="pinfo" class="tnum mt-3 text-[15px]"></p><p id="perr" role="alert" class="text-[15px] text-bad empty:hidden"></p>
    <button class="btn-main mt-4 w-full">${e ? 'Save portion' : 'Log this portion'}</button></form>
    ${e ? '<button class="btn-bad mt-1 w-full" data-act="uneat">Remove from this day</button>' : ''}
    ${f ? `<button class="btn-soft mt-2 w-full" data-act="food-form" data-v="${f.id}">Edit this food</button>` : ''}`);
  portionInfo();
}
function portionInfo() {
  const n = parse($('#px').value), x = draft.base;
  $('#sheet').querySelectorAll('[data-act=portion]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.v === n));
  $('#pinfo').textContent = n ? `${num(kcal(x) * n)} kcal, ${round1(x.p * n)} g protein, ${round1(x.c * n)} g carbs, ${round1(x.f * n)} g fat, ${round1(x.b * n)} g fiber` : '';
}
function addSheet(meal) {
  draft = { meal };
  openSheet(`${sheetHead('Add to ' + meal)}<button class="btn-main mt-2 w-full" data-act="food-form">${icon('plus', 20)}New food</button>
    <label class="mt-4 block text-sm text-soft">Search your foods<input id="fsearch" class="field mt-1" type="search" autocomplete="off"></label><ul id="flist" class="mt-2 divide-y divide-line/30"></ul>`);
  foodList('');
}
function foodList(q) {
  const m = state.foods.filter(f => f.name.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
  $('#flist').innerHTML = m.map(f => `<li><button class="flex min-h-[56px] w-full items-center gap-3 py-2 text-left" data-act="add-this" data-v="${f.id}"><span class="min-w-0 flex-1"><span class="block font-semibold leading-snug">${esc(f.name)}</span><span class="block text-sm text-soft">${esc(f.qty)}</span></span><span class="tnum text-right text-[15px]">${num(kcal(f))} kcal<span class="block text-sm text-soft">${round1(f.p)} g protein</span></span></button></li>`).join('') || '<li class="py-4 text-[15px] text-soft">No match. Use New food to add it.</li>';
}
function foodForm(id) {
  const f = id ? state.foods.find(x => x.id === id) : null, meal = f ? f.meal : draft.meal || 'snack', days = f ? f.days : [];
  draft = { id: id || null, meal };
  openSheet(`${sheetHead(f ? 'Edit food' : 'New food')}<form id="foodform" class="mt-1 space-y-3">
    <label class="block text-sm text-soft">Name<input id="fname" class="field mt-1" maxlength="60" autocomplete="off" value="${f ? esc(f.name) : ''}"></label>
    <label class="block text-sm text-soft">Amount<input id="fqty" class="field mt-1" maxlength="60" autocomplete="off" placeholder="100 g" value="${f ? esc(f.qty) : ''}"></label>
    <div class="grid grid-cols-2 gap-3">${field('fp', 'Protein (g)', f && f.p)}${field('fc', 'Carbs (g)', f && f.c)}${field('ff', 'Fat (g)', f && f.f)}${field('fb', 'Fiber (g)', f && f.b)}</div>
    ${field('fk', 'Calories, if the label gives them', f && f.k, 'Worked out from the macros')}
    <fieldset><legend class="text-sm text-soft">Show it in the ${meal} plan on</legend><div class="mt-1 grid grid-cols-3 gap-2">${Object.entries(TYPES).map(([v, n]) => `<button type="button" class="btn px-2 ${days.includes(v) ? 'bg-act text-onact' : 'bg-raised'}" aria-pressed="${days.includes(v)}" data-act="food-days" data-v="${v}">${n}</button>`).join('')}</div></fieldset>
    <p id="ferr" role="alert" class="text-[15px] text-bad empty:hidden"></p>
    <button class="btn-main w-full">${f ? 'Save food' : `Save and add to ${meal}`}</button>${f ? '<button type="button" class="btn-bad w-full" data-act="food-del">Delete food</button>' : ''}</form>`);
  foodFormHint();
}
function foodFormHint() { const v = i => parse($(i).value) || 0; $('#fk').placeholder = String(Math.round(v('#fp') * 4 + v('#fc') * 4 + v('#ff') * 9)); }
function targetSheet() {
  const T = state.targets;
  openSheet(`${sheetHead('Daily targets')}<form id="targetform" class="mt-2 space-y-3">${field('tk', 'Calories (kcal)', T.k)}<div class="grid grid-cols-2 gap-3">${field('tp', 'Protein (g)', T.p)}${field('tc', 'Carbs (g)', T.c)}${field('tf', 'Fat (g)', T.f)}${field('tb', 'Fiber (g)', T.b)}</div><p id="tinfo" class="tnum text-[15px] text-soft"></p><p id="terr" role="alert" class="text-[15px] text-bad empty:hidden"></p><button class="btn-main w-full">Save targets</button></form>`);
  targetInfo();
}
function targetInfo() { const v = i => parse($(i).value) || 0; $('#tinfo').textContent = `These macros add up to ${num(v('#tp') * 4 + v('#tc') * 4 + v('#tf') * 9)} kcal.`; }

/* ---------- History ---------- */
const foodDays = s => Object.values(s.eaten).filter(e => e.items.length).length;
const filled = l => l.sets.some(s => s.done || s.r != null);
function viewHistory() {
  const by = {};
  state.logs.filter(filled).forEach(l => (by[l.date] = by[l.date] || []).push(l));
  const dates = Object.keys(by).sort().reverse();
  if (!dates.length) return header('History') + `<p class="mt-2 text-[17px] leading-relaxed">Your finished workouts will be listed here by day. Check off a set to start the first one.</p><a href="#/workouts" class="btn-main mt-5 w-full">Choose an exercise</a>`;
  const wk = new Date(); wk.setDate(wk.getDate() - (wk.getDay() + 6) % 7);
  const n = dates.filter(d => d >= iso(wk) && by[d].some(l => doneSets(l).length)).length;
  return header('History') + `<p class="text-[17px]">${n ? `<span class="font-semibold">${n} ${n === 1 ? 'workout' : 'workouts'}</span> this week, counting from Monday.` : 'No workouts yet this week.'}</p>`
    + dates.slice(0, histLimit).map(d => {
      const vol = Math.round(by[d].reduce((a, l) => a + (exById(l.ex)?.timed ? 0 : doneSets(l).reduce((x, s) => x + (show(s) || 0) * (s.r || 0), 0)), 0));
      return `<section class="mt-7"><div class="flex items-baseline justify-between gap-3"><h2 class="text-lg">${ago(d)}</h2>${vol ? `<span class="tnum text-[15px] text-soft">${vol.toLocaleString()} ${state.unit} lifted</span>` : ''}</div><ul class="mt-2 overflow-hidden rounded-2xl bg-panel">${by[d].map(l => {
        const e = exById(l.ex) || { name: 'Deleted exercise', group: 'Core' };
        return `<li class="flex items-stretch border-b border-line/20 last:border-0"><a class="min-w-0 flex-1 py-3 pl-4 active:bg-raised" href="#/exercise/${l.ex}/${d}"><div class="flex items-center gap-2 font-semibold">${dot(e.group)}${esc(e.name)}</div><div class="tnum mt-1 text-[15px] text-soft">${l.sets.filter(s => s.done || s.r != null).map(s => `<span class="mr-3 inline-block whitespace-nowrap ${s.done ? 'text-ink' : ''}">${esc(setText(s, e))}${s.done ? '' : ' (not checked)'}</span>`).join('')}</div></a><button class="icon-btn my-auto text-soft" data-act="del-log" data-ex="${l.ex}" data-date="${d}" aria-label="Delete ${esc(e.name)}, ${nice(d)}">${icon('trash', 20)}</button></li>`;
      }).join('')}</ul></section>`;
    }).join('') + (dates.length > histLimit ? '<button class="btn-soft mt-6 w-full" data-act="more-hist">Show older workouts</button>' : '');
}
let histLimit = 30;

/* ---------- Settings ---------- */
function viewSettings() {
  const seg = (act, opts, cur, label) => `<div class="seg" role="group" aria-label="${label}">${opts.map(([v, t]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${String(cur) === String(v)}">${t}</button>`).join('')}</div>`;
  const row = (t, c) => `<div class="mt-5"><div class="mb-2 font-semibold">${t}</div>${c}</div>`;
  const n = state.logs.filter(filled).length + state.weights.length + foodDays(state);
  return `<header class="-ml-3 flex min-h-[56px] items-center"><a href="${openedFrom}" class="icon-btn" aria-label="Back">${icon('back')}</a><h1 class="text-2xl">Settings</h1></header>
  ${unreadable ? '<p class="mt-2 rounded-xl bg-raised p-4 text-[15px]">Your saved data could not be read, so the app started empty. Import your latest backup to restore it.</p>' : ''}
  <section><h2 class="mt-4 text-lg">Backup</h2><p class="mt-1 text-[15px] leading-relaxed text-soft">Everything is stored only on this phone. ${state.lastBackup ? `Last backup: ${nice(state.lastBackup)}.` : n ? 'You have not made a backup yet.' : ''}</p>
    <div class="mt-3 grid grid-cols-2 gap-3"><button class="btn-main" data-act="export">Export backup</button><button class="btn-soft" data-act="import">Import backup</button></div></section>
  <section class="mt-8"><h2 class="text-lg">Logging</h2>
    ${row('Weight unit', seg('unit', [['lb', 'lbs'], ['kg', 'kg']], state.unit, 'Weight unit'))}
    ${row('Rest between sets', seg('rest', RESTS.map(s => [s, s + 's']), state.rest, 'Rest length'))}
    ${row('Start rest when a set is checked', seg('autorest', [['true', 'On'], ['false', 'Off']], state.autoRest, 'Start rest automatically'))}
    ${row('Appearance', seg('theme', [['dark', 'Dark'], ['light', 'Light'], ['auto', 'Match phone']], state.theme, 'Appearance'))}</section>
  <section class="mt-8"><h2 class="text-lg">Weekly plan</h2><ul class="mt-2 divide-y divide-line/30">${[1, 2, 3, 4, 5, 6, 0].map(d => `<li><button class="flex min-h-[56px] w-full items-center gap-4 py-2 text-left" data-act="edit-day" data-v="${d}"><span class="w-24 shrink-0 font-semibold">${DAYS[d]}</span><span class="text-[15px] text-soft">${esc(state.plan[d].title || 'Untitled')}</span></button></li>`).join('')}</ul></section>
  <section class="mt-8"><h2 class="text-lg">Food</h2>${row('Veg days', `<div class="grid grid-cols-7 gap-1">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button class="min-h-[48px] rounded-xl text-[15px] ${state.vegDays.includes(d) ? 'bg-act font-semibold text-onact' : 'bg-raised text-soft'}" aria-pressed="${state.vegDays.includes(d)}" aria-label="${DAYS[d]}" data-act="vegday" data-v="${d}">${DAYS[d].slice(0, 3)}</button>`).join('')}</div>`)}<button class="btn-soft mt-4 w-full" data-act="edit-targets">Change daily targets</button></section>
  <section class="mt-8"><button class="btn-bad -ml-5" data-act="wipe">Delete all data</button></section>`;
}

/* ---------- Bottom sheets ---------- */
const sheet = $('#sheet');
let draft = null;
function openSheet(html) { sheet.innerHTML = html; if (!sheet.open) sheet.showModal(); }
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
const sheetHead = t => `<div class="-mr-2 -mt-1 flex items-center justify-between"><h2 class="text-xl">${t}</h2><button class="icon-btn" data-act="close" aria-label="Close">${icon('close')}</button></div>`;

function exerciseSheet(e) {
  draft = { id: e ? e.id : null, custom: !e || !!e.custom, pic: e ? state.pictures[e.id] || '' : '' };
  openSheet(`${sheetHead(!e ? 'Add exercise' : e.custom ? 'Edit exercise' : 'Change picture')}<form id="exform" class="mt-2 space-y-4">
    ${draft.custom ? `<label class="block text-sm text-soft">Name<input id="exname" class="field mt-1" maxlength="60" autocomplete="off" value="${e ? esc(e.name) : ''}"></label>
    <label class="block text-sm text-soft">Muscle group<select id="exgroup" class="field mt-1">${GROUPS.map(g => `<option ${e ? e.group === g ? 'selected' : '' : filter === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label>` : ''}
    <div><div class="text-sm text-soft">Picture${draft.custom ? ' (optional)' : ''}</div><div id="picbox" class="mt-1"></div>
      <button type="button" class="btn-soft mt-2 w-full" data-act="pick-pic">Choose from phone</button>
      <label class="mt-3 block text-sm text-soft">Or paste an image link<input id="expic" class="field mt-1" type="url" inputmode="url" autocomplete="off" placeholder="https://" value="${esc(/^http/.test(draft.pic) ? draft.pic : '')}"></label></div>
    <p id="exerr" role="alert" class="text-[15px] text-bad empty:hidden"></p>
    <button class="btn-main w-full">${!e ? 'Add exercise' : 'Save changes'}</button>
    ${e && e.custom ? '<button type="button" class="btn-bad w-full" data-act="del-ex">Delete exercise</button>' : ''}</form>`);
  drawPic();
}
function drawPic() {
  $('#picbox').innerHTML = draft.pic ? `<div class="picture aspect-[8/5] rounded-xl bg-floor"><img data-pic src="${esc(draft.pic)}" alt="Chosen picture" referrerpolicy="no-referrer"></div><button type="button" class="btn-bad mt-1 w-full" data-act="clear-pic">Remove picture</button>` : '';
}
function daySheet(d) {
  const day = state.plan[d], items = planFor(d), used = new Set(day.items.flatMap(x => x.ids));
  openSheet(`${sheetHead(DAYS[d])}<label class="mt-1 block text-sm text-soft">Name<input class="field mt-1" id="daytitle" data-day="${d}" maxlength="60" autocomplete="off" value="${esc(day.title)}"></label>
    <ul class="mt-3 divide-y divide-line/30">${items.map((it, n) => `<li class="flex min-h-[60px] items-center gap-1"><div class="min-w-0 flex-1 py-2"><div class="font-semibold leading-snug">${it.ex.map(e => esc(e.name)).join(' or ')}</div><div class="text-sm text-soft">${it.k === 'c' ? 'Compound' : 'Isolation'}</div></div><button class="icon-btn" data-act="plan-up" data-day="${d}" data-v="${it.i}" aria-label="Move ${esc(it.ex[0].name)} up" ${items.slice(0, n).some(x => x.k === it.k) ? '' : 'style="visibility:hidden"'}>${icon('up', 22)}</button><button class="icon-btn -mr-3" data-act="plan-del" data-day="${d}" data-v="${it.i}" aria-label="Remove ${esc(it.ex[0].name)}">${icon('trash', 20)}</button></li>`).join('') || '<li class="py-4 text-[15px] text-soft">Rest day. Add an exercise to train on this day.</li>'}</ul>
    <form id="planform" data-day="${d}" class="mt-4 space-y-3"><label class="block text-sm text-soft">Add exercise<select id="planex" class="field mt-1">${GROUPS.map(g => `<optgroup label="${g}">${allExercises().filter(e => e.group === g && !e.archived && !used.has(e.id)).map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>
      <div class="grid grid-cols-2 gap-2"><button class="btn-soft px-2" value="c">Add as compound</button><button class="btn-soft px-2" value="i">Add as isolation</button></div></form>
    <button class="btn-main mt-4 w-full" data-act="close">Done</button>`);
}
function confirmSheet(title, text, yes, act, bad) {
  openSheet(`${sheetHead(title)}<p class="mt-1 text-[16px] leading-relaxed">${text}</p><button class="${bad ? 'btn bg-bad text-floor' : 'btn-main'} mt-5 w-full" data-act="${act}">${yes}</button><button class="btn-soft mt-2 w-full" data-act="close">Cancel</button>`);
}
// Shrinks a photo so many of them fit in the browser's ~5 MB of storage.
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    const k = Math.min(1, 560 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', .72);
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- Backup ---------- */
async function exportData() {
  const name = `overload-backup-${today()}.json`, text = JSON.stringify({ app: 'overload', exported: new Date().toISOString(), data: { ...state, lastBackup: today() } }, null, 1);
  const file = new File([text], name, { type: 'application/json' });
  const touch = matchMedia('(pointer: coarse)').matches;
  let sent = false;
  if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); sent = true; } catch (e) { if (e.name === 'AbortError') return; }
  }
  if (!sent) { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  state.lastBackup = today(); save(); render(); toast('Backup exported');
}
let pending = null;
async function readBackup(file) {
  let c = null;
  try { const j = JSON.parse(await file.text()); c = clean(j && j.data ? j.data : j); } catch (e) { /* handled below */ }
  if (!c) return toast('That file is not an Overload backup. Choose the .json file you exported.');
  pending = c;
  const count = s => `${s.logs.filter(filled).length} exercise logs, ${s.weights.length} weigh-ins and ${foodDays(s)} food days`;
  confirmSheet('Replace your data?', `The backup has ${count(c)}. It will replace what is on this phone now: ${count(state)}.`, 'Replace with backup', 'import-yes');
}

/* ---------- Events ---------- */
const actions = {
  filter(b) { filter = b.dataset.v; const x = $('#chips').scrollLeft; render(); scrollTo(0, 0); $('#chips').scrollLeft = x; $(`#chips [data-v="${filter}"]`).focus({ preventScroll: true }); },
  'new-ex'() { exerciseSheet(null); },
  'edit-ex'(b) { exerciseSheet(exById(b.dataset.id)); },
  anim() { animPaused = !animPaused; setAnimButton(); },
  unit(b) { state.unit = b.dataset.v; save(); if (route().name === 'exercise') { document.querySelectorAll('[data-act=unit]').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === state.unit)); const y = scrollY; render(); scrollTo(0, y); } else render(); },
  rest(b) { state.rest = +b.dataset.v; save(); document.querySelectorAll('[data-act=rest]').forEach(x => x.setAttribute('aria-pressed', +x.dataset.v === state.rest)); },
  autorest(b) { state.autoRest = b.dataset.v === 'true'; save(); render(); },
  theme(b) { state.theme = b.dataset.v; save(); applyTheme(); render(); },
  'start-rest'() { startRest(state.rest); },
  'copy-prev'(b) {
    const i = +b.closest('[data-i]').dataset.i, id = route().id, q = doneSets(prevLog(id, logDate))[i], s = editable(id, logDate).sets[i];
    if (s.done) return;
    s.w = q.w; s.u = q.u; s.r = q.r; save(); redrawSets();
  },
  tick(b) {
    const i = +b.closest('[data-i]').dataset.i, e = exById(route().id), p = prevLog(e.id, logDate), q = p && doneSets(p)[i];
    const known = rowsFor(e.id, logDate)[i];
    if (!known.done && !known.r && !(q && q.r && known.r == null)) { toast(e.timed ? 'Enter how many seconds you held first.' : 'Enter your reps first.'); b.closest('[data-i]').querySelector('[data-f=r]').focus(); return; }
    const s = editable(e.id, logDate).sets[i];
    if (!s.done) { // blank boxes take the values shown from last time
      if (s.w == null && q) { s.w = q.w; s.u = q.u; }
      if (s.r == null && q) s.r = q.r;
    }
    s.done = !s.done;
    if (!save()) { s.done = false; }
    redrawSets(); document.querySelector(`[data-i="${i}"] .tick`).focus({ preventScroll: true });
    if (s.done && state.autoRest && logDate === today()) startRest(state.rest);
  },
  'add-set'() { const l = editable(route().id, logDate), z = l.sets[l.sets.length - 1]; l.sets.push({ w: z ? z.w : null, u: z ? z.u : state.unit, r: null, done: false }); save(); redrawSets(); },
  'drop-set'() { const id = route().id, l = editable(id, logDate), z = l.sets.pop(); save(); redrawSets(); if (z.done || z.r != null) toast('Set removed', () => { l.sets.push(z); save(); if (route().id === id) redrawSets(); }); },
  't-less'() { timer.end -= 15000; storeTimer(); updateTimer(); },
  't-more'() { timer.end += 15000; timer.total = Math.max(timer.total, (timer.end - Date.now()) / 1000); storeTimer(); updateTimer(); },
  't-skip'() { stopRest(); },
  undo() { const f = undoFn; $('#toast').innerHTML = ''; undoFn = null; if (f) f(); },
  range(b) { range = b.dataset.v; render(); },
  'food-day'(b) { if (b.dataset.v > today()) return; foodDate = b.dataset.v; render(); },
  'food-type'(b) { const y = scrollY; editDay(foodDate).type = b.dataset.v; save(); render(); scrollTo(0, y); $(`[data-act=food-type][data-v=${b.dataset.v}]`).focus({ preventScroll: true }); },
  eat(b) {
    const y = scrollY, d = editDay(foodDate), i = [...document.querySelectorAll('[data-act=eat]')].indexOf(b);
    if (b.dataset.eaten) { const n = d.items.findIndex(x => x.id === b.dataset.eaten), [z] = d.items.splice(n, 1); if (!z.food || z.x !== 1) toast(`${z.name} removed`, () => { d.items.push(z); save(); render(); }); }
    else d.items.push(portion(state.foods.find(f => f.id === b.dataset.food)));
    save(); render(); scrollTo(0, y); const t = document.querySelectorAll('[data-act=eat]')[i]; if (t) t.focus({ preventScroll: true });
  },
  'eat-all'(b) {
    const y = scrollY, date = foodDate, d = editDay(date), m = b.dataset.v, add = planned(typeOf(date), m).filter(f => !d.items.some(i => i.food === f.id && i.meal === m)).map(portion);
    d.items.push(...add); save(); render(); scrollTo(0, y);
    toast(`${m[0].toUpperCase() + m.slice(1)} logged`, () => { const ids = add.map(a => a.id); state.eaten[date].items = state.eaten[date].items.filter(i => !ids.includes(i.id)); save(); render(); });
  },
  'food-edit'(b) { portionSheet(b); },
  portion(b) { $('#px').value = b.dataset.v; portionInfo(); },
  uneat() { const d = editDay(foodDate); d.items = d.items.filter(i => i.id !== draft.eaten); save(); sheet.close(); render(); },
  'add-food'(b) { addSheet(b.dataset.v); },
  'add-this'(b) { const f = state.foods.find(x => x.id === b.dataset.v); editDay(foodDate).items.push({ ...portion(f), meal: draft.meal }); save(); sheet.close(); render(); toast(`${f.name} added`); },
  'food-form'(b) { foodForm(b.dataset.v); },
  'food-days'(b) { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); b.className = `btn px-2 ${on ? 'bg-act text-onact' : 'bg-raised'}`; },
  'food-del'() { const i = state.foods.findIndex(f => f.id === draft.id), [f] = state.foods.splice(i, 1); save(); sheet.close(); render(); toast(`${f.name} deleted. Logged days keep it.`, () => { state.foods.splice(i, 0, f); save(); render(); }); },
  'edit-targets'() { targetSheet(); },
  vegday(b) { const d = +b.dataset.v; state.vegDays = [0, 1, 2, 3, 4, 5, 6].filter(x => x === d ? !state.vegDays.includes(d) : state.vegDays.includes(x)); save(); const y = scrollY; render(); scrollTo(0, y); $(`[data-act=vegday][data-v="${d}"]`).focus({ preventScroll: true }); },
  'del-weight'(b) { const i = state.weights.findIndex(w => w.date === b.dataset.v), [w] = state.weights.splice(i, 1); save(); render(); toast('Weigh-in deleted', () => { state.weights = state.weights.filter(x => x.date !== w.date); state.weights.push(w); sortWeights(state); save(); render(); }); },
  'del-log'(b) { const i = state.logs.findIndex(l => l.ex === b.dataset.ex && l.date === b.dataset.date), [l] = state.logs.splice(i, 1); save(); render(); toast('Entry deleted', () => { state.logs = state.logs.filter(x => !(x.ex === l.ex && x.date === l.date)); state.logs.push(l); save(); render(); }); },
  'more-hist'() { histLimit += 30; render(); },
  export: exportData,
  import() { $('#file-import').click(); },
  'import-yes'() { state = pending; pending = null; unreadable = false; save(); applyTheme(); sheet.close(); render(); toast('Backup restored'); },
  'edit-day'(b) { daySheet(+b.dataset.v); },
  'plan-up'(b) { const d = +b.dataset.day, a = state.plan[d].items, i = +b.dataset.v; let j = i - 1; while (j >= 0 && a[j].k !== a[i].k) j--; if (j < 0) return; a.splice(j, 0, a.splice(i, 1)[0]); save(); render(); daySheet(d); },
  'plan-del'(b) { const d = +b.dataset.day; state.plan[d].items.splice(+b.dataset.v, 1); save(); render(); daySheet(d); },
  mode(b) { mode = b.dataset.v; render(); scrollTo(0, 0); $(`[data-act=mode][data-v=${mode}]`).focus({ preventScroll: true }); },
  day(b) { planDay = +b.dataset.v; render(); scrollTo(0, 0); $(`[data-act=day][data-v="${planDay}"]`).focus({ preventScroll: true }); },
  wipe() { confirmSheet('Delete all data?', 'This removes every workout, weigh-in, food log, custom exercise and picture from this phone. Only an exported backup can bring them back.', 'Delete everything', 'wipe-yes', true); },
  'wipe-yes'() { state = fresh(); unreadable = false; save(); stopRest(); applyTheme(); sheet.close(); render(); toast('All data deleted'); },
  close() { sheet.close(); },
  'pick-pic'() { $('#file-picture').click(); },
  'clear-pic'() { draft.pic = ''; $('#expic').value = ''; drawPic(); },
  'del-ex'() { const c = state.custom.find(x => x.id === draft.id); c.archived = true; save(); sheet.close(); location.hash = '#/workouts'; toast(`${c.name} deleted. Its history is kept.`, () => { delete c.archived; save(); render(); }); }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && actions[b.dataset.act]) { e.preventDefault(); actions[b.dataset.act](b); } });

document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.f) {
    const i = +t.closest('[data-i]').dataset.i, s = editable(route().id, logDate).sets[i], v = parse(t.value);
    if (t.dataset.f === 'w') { s.w = v; s.u = state.unit; } else s.r = v == null ? null : Math.round(v);
    save();
  } else if (t.id === 'daytitle') { state.plan[+t.dataset.day].title = t.value.slice(0, 60); save(); render();
  } else if (t.id === 'px') portionInfo();
  else if (t.id === 'fsearch') foodList(t.value);
  else if (['fp', 'fc', 'ff'].includes(t.id)) foodFormHint();
  else if (['tp', 'tc', 'tf'].includes(t.id)) targetInfo();
  else if (t.id === 'expic') { draft.pic = okPicture(t.value.trim()) ? t.value.trim() : ''; drawPic(); }
});
document.addEventListener('focusin', e => { if (e.target.matches('.num')) setTimeout(() => { try { e.target.select(); } catch (x) { /* fine */ } }, 0); });
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !e.target.dataset.f) return;
  const r = e.target.dataset.f === 'w' && e.target.closest('[data-i]').querySelector('[data-f=r]'); r ? r.focus() : e.target.blur();
});
// Refresh totals and "Up 5 lb" notes after editing a set that is already checked.
document.addEventListener('change', e => {
  if (!e.target.dataset.f) return;
  const i = +e.target.closest('[data-i]').dataset.i, l = getLog(route().id, logDate), s = l && l.sets[i];
  if (!s || !s.done) return;
  if (!s.r) { s.done = false; save(); }
  setTimeout(() => { const a = document.activeElement, k = a && a.dataset.f ? [a.closest('[data-i]').dataset.i, a.dataset.f] : null; if (!$('#sets')) return; redrawSets(); if (k) $(`[data-i="${k[0]}"] [data-f=${k[1]}]`).focus({ preventScroll: true }); }, 180);
});

document.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'wform') {
    const w = parse($('#wval').value), d = $('#wdate').value, kg = conv(w, state.unit, 'kg');
    const err = !w ? 'Enter your weight as a number, like 172.4.' : kg < 20 || kg > 400 ? `Check the number: ${w} ${state.unit} looks wrong. The unit is set to ${state.unit}.` : !isDate(d) || d > today() ? 'Choose today or an earlier date.' : '';
    const bf = parse($('#wbf').value), waist = parse($('#wwaist').value);
    const err2 = err || ($('#wbf').value.trim() && !(bf >= 2 && bf <= 70) ? 'Body fat should be a percentage, like 15.9.' : $('#wwaist').value.trim() && !(waist >= 40 && waist <= 250) ? 'Waist should be in centimetres, like 84.' : '');
    if (err2) { $('#werr').textContent = err2; return; }
    const had = state.weights.some(x => x.date === d);
    state.weights = state.weights.filter(x => x.date !== d); state.weights.push({ date: d, w, u: state.unit, ...(bf ? { bf } : {}), ...(waist ? { waist } : {}) }); sortWeights(state);
    if (save()) { render(); scrollTo(0, 0); toast(had ? `Weight for ${nice(d)} updated` : 'Weight saved'); }
  }
  const bad = (ids, max) => ids.some(i => { const v = $(i).value.trim(), n = parse(v); return v !== '' && (n == null || n > max); });
  if (e.target.id === 'portionform') {
    const n = parse($('#px').value);
    if (!n || n > 20) { $('#perr').textContent = 'Enter a number of portions, like 1 or 0.75.'; return; }
    const d = editDay(foodDate), had = draft.eaten && d.items.find(i => i.id === draft.eaten);
    if (had) had.x = n; else d.items.push({ ...portion(draft.base), x: n });
    save(); sheet.close(); render();
  }
  if (e.target.id === 'foodform') {
    const v = i => parse($(i).value), name = $('#fname').value.trim();
    if (!name) { $('#ferr').textContent = 'Give the food a name.'; $('#fname').focus(); return; }
    if (bad(['#fp', '#fc', '#ff', '#fb'], 1000) || bad(['#fk'], 10000)) { $('#ferr').textContent = 'Use plain numbers for grams and calories, like 12.5.'; return; }
    if (!v('#fk') && !v('#fp') && !v('#fc') && !v('#ff')) { $('#ferr').textContent = 'Enter the macros or the calories.'; return; }
    const f = { name, qty: $('#fqty').value.trim(), p: v('#fp') || 0, c: v('#fc') || 0, f: v('#ff') || 0, b: v('#fb') || 0, k: v('#fk'), days: [...document.querySelectorAll('[data-act=food-days][aria-pressed=true]')].map(b => b.dataset.v) };
    if (draft.id) Object.assign(state.foods.find(x => x.id === draft.id), f);
    else { const z = { id: 'f-' + uid(), meal: draft.meal, ...f }; state.foods.push(z); editDay(foodDate).items.push(portion(z)); }
    save(); sheet.close(); render(); toast(draft.id ? 'Food saved. Days already logged stay as they were.' : `${name} added`);
  }
  if (e.target.id === 'targetform') {
    const v = i => parse($(i).value);
    if (bad(['#tk'], 10000) || bad(['#tp', '#tc', '#tf', '#tb'], 2000) || !v('#tk') || ['#tp', '#tc', '#tf', '#tb'].some(i => v(i) == null)) { $('#terr').textContent = 'Fill in every target with a number.'; return; }
    state.targets = { k: v('#tk'), p: v('#tp'), c: v('#tc'), f: v('#tf'), b: v('#tb') }; save(); sheet.close(); render(); toast('Targets saved');
  }
  if (e.target.id === 'planform') {
    const d = +e.target.dataset.day, id = $('#planex').value, k = e.submitter && e.submitter.value === 'c' ? 'c' : 'i';
    if (!id) return;
    state.plan[d].items.push({ ids: [id], k }); save(); render(); daySheet(d);
  }
  if (e.target.id === 'exform') {
    const link = $('#expic').value.trim();
    if (link && !okPicture(link)) { $('#exerr').textContent = 'The image link must start with https://'; return; }
    const before = JSON.stringify(state); let id = draft.id, isNew = !id;
    if (draft.custom) {
      const name = $('#exname').value.trim(), group = $('#exgroup').value;
      if (!name) { $('#exerr').textContent = 'Give the exercise a name.'; $('#exname').focus(); return; }
      if (allExercises().some(x => !x.archived && x.id !== id && x.name.toLowerCase() === name.toLowerCase())) { $('#exerr').textContent = `You already have an exercise called ${name}.`; return; }
      if (isNew) { id = 'c-' + uid(); state.custom.push({ id, name, group }); } else Object.assign(state.custom.find(c => c.id === id), { name, group });
    }
    if (draft.pic) state.pictures[id] = draft.pic; else delete state.pictures[id];
    if (!save()) { state = JSON.parse(before); $('#exerr').textContent = 'Not enough storage for this picture. Use an image link or remove another picture.'; return; }
    sheet.close();
    if (isNew) { location.hash = '#/exercise/' + id; toast('Exercise added'); } else { render(); toast('Changes saved'); }
  }
});
$('#file-import').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) readBackup(f); });
$('#file-picture').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f || !draft) return;
  try { draft.pic = await shrink(f); $('#expic').value = ''; $('#exerr').textContent = ''; drawPic(); }
  catch (x) { $('#exerr').textContent = 'That picture could not be opened. Try a JPG or PNG.'; }
});

/* ---------- Start ---------- */
applyTheme();
render();
if (timer) { drawTimer(); runTimer(); }
if (unreadable) toast('Saved data could not be read. Restore a backup in settings.');
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
