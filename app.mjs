import { brand } from './config.mjs';
import {
  ranges, patterns, agitations, statuses, equipmentDefaults, beanDefaults, round, ratioOf, hotWater, fourSixFirstGroup,
  cumulative, validateLibrary, fresh, validateAdaptation, updateBrew, extractionYield,
} from './brew.mjs';

const $ = (id) => document.getElementById(id);
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const icons = {
  dripper: '<ellipse cx="11" cy="6" rx="8" ry="2.4"/><path d="M3 6c1.6 5 4.3 8.8 8 11 3.7-2.2 6.4-6 8-11m-5.5 10.1H17m-11 0H8m-2 2.4h11m2-10.5c5-1 5 4.6-2.6 4.8M7 8.4l3.4 6.5M12 8.6l-.5 6.6m4.3-6.9-2.8 6"/>',
  cup: '<path d="M3 8h15l-1 6a4 4 0 0 1-4 3H8a4 4 0 0 1-4-3L3 8Zm15 1h2a2 2 0 0 1 0 4h-3M2 20h19M8 5c-2-1 2-2 0-3m4 3c-2-1 2-2 0-3"/>',
  iced: '<path d="M5 6h14l-2 15H7L5 6Zm7 0 3-5h4M6 12c4-2 8 2 12 0"/><path d="m8.5 14 2-.4.5 2-2 .5-.5-2Zm4 3 2-.4.5 2-2 .5-.5-2Z"/>',
  pulse: '<path d="M2 15h20M4 15V9h3v6m3 0V6h3v9m3 0V4h3v11M5 19h14"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.7"/><path d="m15 15 4.5 4.5"/>',
  filter: '<path d="M3 6h18M6 12h12m-9 6h6"/><circle cx="8" cy="6" r="1.5" fill="#fffaf4"/><circle cx="15.5" cy="12" r="1.5" fill="#fffaf4"/>',
  external: '<path d="M13 4h7v7m0-7-9 9m8 1v5H5V5h5"/>',
  reset: '<path d="M4 10a8 8 0 1 1 1 7M4 4v6h6"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
  share: '<path d="M12 15V3m-4 4 4-4 4 4M6 11H4v9h16v-9h-2"/>',
  save: '<path d="M6 4h12v17l-6-4-6 4V4Z"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  play: '<path d="m8 5 11 7-11 7Z"/>',
};
function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
}
const creator = (r) => r.creator === 'House editorial' ? `${brand} editorial` : r.creator;
const fmt = (n) => String(round(n));
const ratio = (n) => String(Number(n.toFixed(2)));
const clock = (n) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
const stepClock = (n) => `${clock(n)}${n % 1 ? `.${Math.round(n % 1 * 10)}` : ''}`;
const changed = (a, b) => JSON.stringify(a) !== JSON.stringify(b);
const targetLabel = (method) => method === 'v60' ? 'Total water' : 'Beverage yield';
const settingId = (key) => `field-${key.replaceAll('.', '-')}`;
const splitKey = 'four-six-preview';
const disabled = (value) => value ? ' disabled' : '';
const button = (label, action, glyph, extra = '') => `<button type="button" class="button${action === 'save' || action === 'start' ? ' primary' : ''}" data-action="${action}" ${extra}>${glyph ? icon(glyph) : ''}${label}</button>`;
const external = (url, label) => `<a class="source-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ${icon('external')}</a>`;
const recipeArt = (r) => icon(r.method === 'espresso' ? 'cup' : r.style === 'Iced' ? 'iced' : r.style === 'Pulse pour' ? 'pulse' : 'dripper');
const actualFields = { dose: 'Actual dose', water: 'Actual total water input', beverage: 'Actual beverage mass', time: 'Actual brew time', tds: 'Measured TDS' };
const defaults = { saved: [], logs: [] };
const storeKey = 'coffee-workbench.v1';
let library = [];
let storage = defaults;
let method = 'v60';
let recipe;
let original = false;
const drafts = new Map();
const selections = new Map();
let flashTimeout;
let validationMessage = '';
let timer = { brew: null, elapsed: 0, startedAt: null };
let timerInterval = null;
let renderPending = false;
let renderJob;
let pointerDown = false;

function notice(message) {
  clearTimeout(flashTimeout);
  $('notice').hidden = false;
  $('notice').textContent = message;
  flashTimeout = setTimeout(() => { $('notice').hidden = true; }, 6500);
}
function active() {
  if (!drafts.has(recipe.id)) drafts.set(recipe.id, { name: null, id: null, settings: fresh(recipe) });
  return drafts.get(recipe.id);
}
const settings = () => original ? fresh(recipe) : active().settings;

function loadStorage() {
  try {
    const raw = localStorage.getItem(storeKey);
    if (raw === null) return;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.saved) || !Array.isArray(parsed.logs) ||
      !parsed.saved.every((s) => s && typeof s.id === 'string' && typeof s.name === 'string' && typeof s.recipeId === 'string' && s.settings) ||
      !parsed.logs.every((l) => l && typeof l.name === 'string' && typeof l.date === 'string' && l.targets && l.actual)) {
      throw new Error('Expected saved recipes and brew logs.');
    }
    storage = parsed;
  } catch (error) {
    storage = null;
    notice(`Local library is unavailable: ${error.message} Your stored data has not been overwritten.`);
  }
}
function persist(next) {
  if (!storage) throw new Error('Local storage is unavailable. Existing data has not been overwritten.');
  localStorage.setItem(storeKey, JSON.stringify(next));
  storage = next;
}

function selectRecipe(next) {
  recipe = next;
  selections.set(next.method, next.id);
  original = false;
  validationMessage = '';
  if (!drafts.has(next.id)) {
    const saved = storage?.saved.find((s) => s.recipeId === next.id);
    if (saved) {
      try {
        validateAdaptation(next, saved.settings);
        drafts.set(next.id, { id: saved.id, name: saved.name, settings: saved.settings });
      } catch (error) {
        notice(`Saved adaptation could not be opened: ${error.message}`);
      }
    }
  }
}

function switchMethod(next) {
  if (method === next) return;
  method = next;
  $('search').value = '';
  selectRecipe(library.find((r) => r.id === selections.get(method)) ?? library.find((r) => r.method === method));
  renderMethod();
}

function renderMethod() {
  for (const key of Object.keys(ranges)) {
    const tab = $(`method-${key}`);
    const available = library.some((r) => r.method === key);
    tab.setAttribute('aria-selected', String(key === method));
    tab.disabled = !available;
    tab.tabIndex = key === method ? 0 : -1;
  }
  $('method-panel').setAttribute('aria-labelledby', `method-${method}`);
  const filters = [...new Set(library.filter((r) => r.method === method).map((r) => r.style))];
  $('filter').innerHTML = `<option value="">All styles</option><option value="@verified">Verified only</option>${filters.map((item) => `<option>${esc(item)}</option>`).join('')}`;
  renderLibrary();
  renderBench();
}
function renderLibrary(focusId) {
  const query = $('search').value.toLowerCase().trim();
  const filter = $('filter').value;
  const matches = library.filter((r) => r.method === method &&
    (!filter || (filter === '@verified' ? r.verification === 'verified' : r.style === filter)) &&
    [r.name, creator(r), r.style, r.description, r.source.publisher].join(' ').toLowerCase().includes(query));
  $('result-count').textContent = `${matches.length} ${matches.length === 1 ? 'recipe' : 'recipes'}${query || filter ? ' found' : ''}`;
  $('recipes').innerHTML = matches.length ? matches.map((r) => {
    const s = r.settings;
    return `<article class="recipe${r.id === recipe.id ? ' active' : ''}">
      <button type="button" class="recipe-select" id="recipe-${esc(r.id)}" data-action="recipe" data-value="${esc(r.id)}" aria-pressed="${r.id === recipe.id}">
        <span class="recipe-art">${recipeArt(r)}</span>
        <span><span class="recipe-title">${esc(r.name)}</span><span class="recipe-by">${esc(creator(r))} · ${esc(r.style)}</span>
        <span class="recipe-stats"><span>${fmt(s.dose)} g</span><span>${fmt(s.amount)} g ${r.method === 'v60' ? 'water' : 'out'}</span><span>1:${ratio(ratioOf(s))}</span></span></span>
      </button>
      <div class="recipe-side"><span class="pill ${r.verification}">${statuses[r.verification]}</span>${external(r.source.url, 'Source')}</div>
    </article>`;
  }).join('') : `<p class="panel micro">No recipes match. Try another search or clear the filter.</p>`;
  if (focusId) $(focusId)?.focus({ preventScroll: true });
}

function metric({ label, key, value, bounds, unit, step = 0.1, off = false, nullable = false, describedBy }) {
  const id = settingId(key);
  const [min, max] = bounds;
  const description = describedBy ? ` aria-describedby="${describedBy}"` : '';
  return `<div class="metric"><div class="metric-head"><label for="${id}">${label}</label>
    <span class="number-box"><input type="number" id="${id}" data-field="${key}" value="${value ?? ''}" min="${min}" max="${max}" step="${step}"${description}${nullable ? ' placeholder="—" data-nullable' : ''}${disabled(off || original)}>${unit ? `<span aria-hidden="true">${unit}</span>` : ''}</span></div>
    <input type="range" aria-label="${label} slider" id="${id}-range" data-field="${key}" value="${value ?? min}" min="${min}" max="${max}" step="${step}"${description}${disabled(off || original || value === null)}></div>`;
}
function field(label, key, value, type = 'text', opts = {}) {
  const id = settingId(key);
  const attr = `id="${id}" data-field="${key}"${disabled(opts.off || original)}`;
  const body = Array.isArray(type) ? `<select ${attr}>${type.map((option) => {
    const [val, name] = Array.isArray(option) ? option : [option, option];
    return `<option value="${esc(val)}"${val === value ? ' selected' : ''}>${esc(name)}</option>`;
  }).join('')}</select>` : type === 'textarea' ? `<textarea ${attr} maxlength="800">${esc(value)}</textarea>` :
    `<input type="${type}" ${attr}${type === 'checkbox' ? (value ? ' checked' : '') : ` value="${esc(value)}"`}
      ${type === 'number' ? `min="${opts.min ?? 0}" max="${opts.max ?? 1800}" step="${opts.step ?? 0.1}"${opts.nullable ? ' data-nullable placeholder="—"' : ''}` : type === 'text' ? 'maxlength="120"' : ''}>`;
  return `<div class="field${opts.wide ? ' field-wide' : ''}"><label for="${id}">${label}</label>${body}</div>`;
}
const unknown = (items) => [['unknown', 'Unknown'], ...items];
function renderGear(s) {
  const { gear: g, bean: b } = s;
  return `<details class="advanced" id="equipment-details"><summary>Equipment &amp; water</summary>
    <div class="fields">
      ${field('Grinder model', 'gear.grinder', g.grinder)}
      ${field('Grind setting as marked', 'gear.grind', g.grind)}
      ${field('Water profile (optional)', 'gear.water', g.water, 'text', { wide: true })}
      ${field('Equipment supports temperature adjustment', 'gear.temperatureControl', g.temperatureControl, 'checkbox', { wide: true })}
      ${method === 'v60' ? `
        ${field('Brewer size', 'gear.brewer', g.brewer, [['', 'Unspecified'], '01', '02', '03', 'MUGEN 02', 'Other'])}
        ${field('Filter', 'gear.filter', g.filter, [['', 'Unspecified'], 'Paper', 'Cloth', 'Metal', 'Other'])}
      ` : `
        ${field('Basket rated minimum (g)', 'gear.basketMin', g.basketMin, 'number', { min: 5, max: 35, nullable: true })}
        ${field('Basket rated maximum (g)', 'gear.basketMax', g.basketMax, 'number', { min: 5, max: 35, nullable: true })}
        ${field('Machine supports pre-infusion adjustment', 'gear.preinfusionControl', g.preinfusionControl, 'checkbox', { wide: true })}
        ${field('Machine profiling capability', 'gear.profiling', g.profiling, [['none', 'None / unknown'], ['pressure', 'Pressure'], ['flow', 'Flow'], ['both', 'Pressure and flow']], { wide: true })}
      `}
    </div>
    <p class="micro">Grinder labels aren't standardized. Record the model and its own setting; no conversions are made. Follow your equipment manual. ${method === 'espresso' ? 'Use the basket maker’s rated range and confirm dry puck headspace; a nominal dose doesn’t guarantee fit.' : 'Brewer geometry and filter choice can change flow even at the same dose and grind.'}</p>
  </details>
  <details class="advanced" id="bean-details"><summary>Bean profile &amp; taste preference</summary>
    <div class="fields">
      ${field('Coffee composition', 'bean.composition', b.composition, unknown(['single origin', 'blend']))}
      ${field('Species', 'bean.species', b.species, unknown(['Arabica', 'Robusta', 'Liberica', 'mixed', 'other']))}
      ${field('Variety / cultivar (blank if unknown)', 'bean.variety', b.variety)}
      ${field('Roast label', 'bean.roast', b.roast, unknown(['light', 'medium', 'dark']))}
      ${field('Roast date', 'bean.roasted', b.roasted, 'date')}
      ${field('Opening date', 'bean.opened', b.opened, 'date')}
      ${field('Processing', 'bean.process', b.process, unknown(['washed', 'natural', 'honey', 'anaerobic', 'mixed', 'other']))}
      ${field('Country', 'bean.country', b.country)}
      ${field('Region', 'bean.region', b.region)}
      ${field('Altitude / range (include units)', 'bean.altitude', b.altitude)}
      ${field('Producer', 'bean.producer', b.producer)}
      ${field('Tasting notes on the bag', 'bean.notes', b.notes, 'textarea', { wide: true })}
      ${field('Desired taste (preference only)', 'gear.taste', g.taste, [['', 'No preference'], 'lighter concentration', 'more concentration', 'brighter impression', 'less bitterness', 'more body', 'more sweetness'], { wide: true })}
    </div>
    <p class="micro">Roast labels aren't standardized. Origin, species and cultivar are context, not deterministic recipe inputs. Use “mixed” or free text for blends, and leave unknown details blank. Changing metadata never edits the brew.</p>
  </details>`;
}

function changeList(s) {
  const base = fresh(recipe);
  const shown = {
    dose: ['Dose', 'g'], amount: [targetLabel(method), 'g'], temperature: ['Temperature', '°C'],
    ice: ['Ice', 'g'], bypass: ['Bypass', 'g'], bloom: ['Bloom wait', 's'], finish: ['Finish check', 's'],
    timeMin: ['Minimum shot time', 's'], timeMax: ['Maximum shot time', 's'], preinfusion: ['Pre-infusion', 's'],
    profile: ['Profile', ''], profileFrom: ['Profile start', ''], profileTo: ['Profile end', ''],
  };
  const list = Object.entries(shown).filter(([key]) => s[key] !== base[key]).map(([key, [label, unit]]) => {
    const value = (n) => n == null ? 'unspecified' : `${n}${unit ? ` ${unit}` : ''}`;
    return `${label}: ${value(base[key])} → ${value(s[key])}`;
  });
  if (Math.abs(ratioOf(s) - ratioOf(base)) >= 0.005) list.push(`Ratio: 1:${ratio(ratioOf(base))} → 1:${ratio(ratioOf(s))}`);
  if (method === 'v60' && changed(base.steps, s.steps)) {
    const diff = [];
    if (s.steps.length !== base.steps.length) diff.push(`${base.steps.length} → ${s.steps.length} water additions`);
    else {
      base.steps.forEach((step, i) => {
        const next = s.steps[i];
        if (!changed(step, next)) return;
        const details = [];
        if (step.grams !== next.grams) details.push(`${fmt(step.grams)} → ${fmt(next.grams)} g`);
        if (step.start !== next.start) details.push(`${stepClock(step.start)} → ${stepClock(next.start)}`);
        if (step.duration !== next.duration) details.push(`duration ${next.duration == null ? 'unset' : `${next.duration} s`}`);
        if (step.pattern !== next.pattern) details.push(`pattern: ${next.pattern ?? 'unspecified'}`);
        if (step.agitation !== next.agitation) details.push(`agitation: ${next.agitation}`);
        diff.push(`step ${i + 1}${details.length ? ` (${details.join(', ')})` : ''}`);
      });
    }
    list.push(`Schedule: ${diff.join('; ')}`);
  }
  if (s.allocation !== base.allocation) list.push('Allocation: custom');
  if (s.lock !== base.lock) list.push('Dose scaling: hold mass');
  if (changed(s.gear, equipmentDefaults)) list.push('Equipment, water or taste preferences recorded');
  if (changed(s.bean, beanDefaults)) list.push('Bean profile recorded');
  return list;
}

function suggestion(s) {
  if (['lighter concentration', 'more concentration'].includes(s.gear.taste)) {
    const lighter = s.gear.taste === 'lighter concentration';
    const newAmount = round(s.amount * (lighter ? 1.05 : 0.95));
    const newRatio = Number((newAmount / s.dose).toFixed(2));
    const [key, value] = s.lock === 'ratio' ? ['ratio', newRatio] : ['amount', newAmount];
    return { key, value, message: `Try about 5% ${lighter ? 'more' : 'less'} ${method === 'v60' ? 'water' : 'beverage yield'} at the same dose. This may change concentration, but changing water through the bed or yield can change extraction too. Compare against the baseline with the same grind.` };
  }
  if (s.bean.roast === 'dark' && s.gear.temperatureControl && s.temperature !== null && s.temperature > 62) {
    return { key: 'temperature', value: round(s.temperature - 2), message: 'If you want to compare against your baseline, try 2 °C cooler with everything else held still. Some darker roasts respond well; the label alone does not predict taste.' };
  }
  return null;
}

function reasoning(s) {
  const experiment = !original && suggestion(s);
  return `<details class="advanced hint-panel" id="reason-details"><summary>What might change?</summary>
    <p><strong>Dose &amp; ratio.</strong> A deeper bed or puck can slow flow. ${method === 'v60' ? 'More water per gram can dilute the cup while also changing how much dissolves.' : 'More beverage at the same dose often lowers concentration while extracting more material.'} Holding the ratio does not hold extraction constant.</p>
    <p><strong>Grind &amp; equipment.</strong> Grinding finer often slows flow and can increase extraction, but can also choke the brew or make extraction less even. Burrs, fines and ${method === 'v60' ? 'filter fit' : 'puck preparation'} matter. ${external('https://www.scottrao.com/blog/how-to-choose-a-grind-setting', 'Rao on grind')}</p>
    <p><strong>Temperature &amp; water.</strong> Hotter water often speeds up dissolution; a darker roast may not benefit. Mineral composition can change perception and is equipment-specific. A kettle or machine setpoint isn't the temperature of the grounds.</p>
    ${method === 'v60' ? `<p><strong>Schedule &amp; technique.</strong> Blooming can help wet the grounds. A longer wait alters contact and heat loss. Faster, higher or more circular pouring, stirring and swirling can improve wetting or move fines and slow drawdown. Pulses change water height and temperature; bypass and melting ice can dilute independently of the amount that moved through the bed. ${external('https://www.scottrao.com/blog/2016/10/8/some-observations-on-hand-pours', 'Rao on hand pours')}</p>` :
      `<p><strong>Time, pre-infusion &amp; profiling.</strong> Pre-wetting may help an even start, but changes contact time. Pressure and flow interact with puck resistance; neither fixes channeling. A longer yield does not predict an exact time. ${external('https://www.baristahustle.com/espresso-recipes-time/', 'Barista Hustle on time')}</p>`}
    <p><strong>How confident?</strong> High confidence in mass arithmetic, contextual confidence in directional mechanisms, and low confidence in predicting taste without a side-by-side test. Strength is concentration; extraction is the fraction of dry coffee dissolved. Acidity, bitterness, sweetness and body are perceptions. Sourness or bitterness alone cannot diagnose extraction. ${external('https://www.baristahustle.com/espresso-recipes-strength/', 'Barista Hustle on strength')}</p>
    ${experiment ? `<p><strong>Optional experiment:</strong> ${experiment.message}</p><div class="actions">${button('Apply one change', 'suggest')}</div>` : `<p>Pick one thing to change, brew again, and compare. Set a taste preference for an optional concentration experiment.</p>`}
  </details>`;
}

function renderSetup(s) {
  const source = recipe.source;
  const limits = ranges[method];
  const list = changeList(s);
  const canHeat = s.gear.temperatureControl;
  $('setup').innerHTML = `
    <div class="setup-head">
      <div><h3>${esc(recipe.name)}</h3><p>${esc(creator(recipe))} · ${esc(recipe.style)}${!original && active().name ? ` · ${esc(active().name)}` : ''}</p></div>
      <div class="mode" role="group" aria-label="Recipe version">
        <button type="button" id="mode-original" data-action="original" aria-pressed="${original}">Original</button>
        <button type="button" id="mode-adapt" data-action="adapt" aria-pressed="${!original}">My adaptation</button>
      </div>
    </div>
    <details class="source-details" id="source-details"><summary>Recipe notes &amp; source</summary>
      <p>${esc(recipe.description)}</p>
      <p><strong>${statuses[recipe.verification]} source:</strong> ${external(source.url, source.title)} · ${esc(source.publisher)} · ${esc(source.date ?? 'Publication date not listed')}<br>${esc(source.version)} · Retrieved ${source.retrieved}</p>
      <p><strong>Equipment:</strong> ${esc(recipe.equipment)}</p>
      <p><strong>From the source:</strong> ${esc(recipe.published)}</p>
      <p><strong>Limits:</strong> ${esc(recipe.limits)}</p>
      <p><strong>Workbench interpretation:</strong> ${esc(recipe.editorial)}</p>
    </details>
    <hr class="divider">
    <div class="config-head"><h4>Brew parameters</h4><label for="field-lock">When scaling dose
      <select id="field-lock" data-field="lock"${disabled(original)}><option value="ratio"${s.lock === 'ratio' ? ' selected' : ''}>Hold ratio</option><option value="amount"${s.lock === 'amount' ? ' selected' : ''}>Hold ${method === 'v60' ? 'water' : 'yield'}</option></select>
    </label></div>
    <div class="core-grid">
      ${metric({ label: 'Coffee dose (g)', key: 'dose', value: s.dose, bounds: limits.dose, unit: 'g' })}
      ${metric({ label: 'Brew ratio (1:x)', key: 'ratio', value: ratio(s.lock === 'ratio' ? s.ratioTarget : ratioOf(s)), bounds: limits.ratio, unit: '×', step: 0.01, off: s.lock !== 'ratio' })}
      ${metric({ label: `${targetLabel(method)} (g)`, key: 'amount', value: s.amount, bounds: limits.amount, unit: 'g', off: s.lock !== 'amount' })}
      ${metric({ label: 'Temperature (°C)', key: 'temperature', value: s.temperature, bounds: [60, 100], unit: '°C', off: !canHeat, nullable: true })}
    </div>
    <p class="micro">${original ? 'This baseline is read-only. Unknown temperatures are left blank.' :
      `Choose what to hold, then edit that target or change the dose. ${method === 'v60' ? 'Water includes ice and bypass, not rinse water.' : 'Yield is liquid in the cup, not water input.'} ${!canHeat ? 'Enable temperature adjustment under Equipment &amp; water if supported.' : ''}`}</p>
    <div id="setup-error" class="setup-error" role="alert"${validationMessage ? '' : ' hidden'}>${esc(validationMessage)}</div>
    <div class="changes"><strong>${original ? 'Original baseline' : list.length ? `${list.length} ${list.length === 1 ? 'change' : 'changes'} from original` : 'Matches the original'}</strong>
      ${list.length ? `<ul class="change-list">${list.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>` : `<span>${original ? 'Not affected by your edits.' : 'Your adjustments will appear here.'}</span>`}</div>
    <div class="actions">
      ${button('Browse saved', 'journal', null, 'id="browse-saved"')}
      ${button('Reset', 'reset', 'reset', `id="reset-setup"${disabled(original)}`)}
      ${button('Duplicate', 'duplicate', 'copy', 'id="duplicate-setup"')}
      ${button('Share', 'share', 'share', 'id="share-setup"')}
      ${button('Save', 'save', 'save', `id="save-setup"${disabled(original)}`)}
    </div>
    ${renderGear(s)}
    ${reasoning(s)}`;
}

function stepName(step, i, steps) {
  if (step.kind === 'bloom') return 'Bloom';
  return steps.length === 1 ? 'Single pour' : `Pour ${i + (steps[0].kind === 'bloom' ? 0 : 1)}`;
}
function timeline(steps, finish) {
  const last = steps.at(-1);
  const end = Math.max(last.start + (last.duration ?? 1), finish ?? 0, 1);
  let position = 0;
  const segment = (size, type) => `<span aria-hidden="true" class="${type}" style="width:${size / end * 100}%"></span>`;
  const segments = steps.map((step, i) => {
    const next = steps[i + 1]?.start ?? end;
    const length = step.duration ?? Math.min(2.5, next - step.start);
    const gap = segment(step.start - position, 'gap');
    position = step.start + length;
    return gap + segment(length, step.kind);
  }).join('');
  return `<div class="timeline" aria-hidden="true">${segments}</div>
    <div class="timeline-caption"><span>0:00 · timer starts</span><span>${stepClock(end)} · ${finish ? 'finish check' : 'pour schedule only'}</span></div>
    <p class="micro">Thin marks show an untimed pour start. Bar widths otherwise show active pour time, not drawdown.</p>`;
}
function fourSixPreview(s, firstPour) {
  const group = fourSixFirstGroup(s);
  const state = firstPour === s.steps[0].grams ? 'Current split' : 'Preview';
  return `${state}: Pour 1 ${fmt(firstPour)} g → ${fmt(firstPour)} g on the scale; Pour 2 +${fmt(group - firstPour)} g → ${fmt(group)} g on the scale.`;
}

function renderFourSixAdjustment(s) {
  const firstPour = s.steps[0].grams;
  const max = round(fourSixFirstGroup(s) - 0.1);
  return `<div class="advanced four-six-adjustment">
    <h4>Taste direction: Sweeter to brighter</h4>
    <p class="micro" id="four-six-guidance">Kasuya suggests a smaller first pour for more perceived sweetness and a larger one for more acidity. Start with a small change and compare; this is not a taste prediction. ${external(recipe.source.url, 'Recipe source')}</p>
    ${metric({ label: 'First pour (g)', key: splitKey, value: firstPour, bounds: [0.1, max], unit: 'g', off: max === 0.1, describedBy: 'four-six-guidance' })}
    <p class="micro" id="four-six-targets" aria-live="polite">${fourSixPreview(s, firstPour)}</p>
    <p class="micro">Only the first two pours change. They still add up to 40% of the hot water through the bed. The final three pours and the timing stay fixed; this is not a body or strength control.</p>
    ${max > 0.1 ? `<div class="actions">${button('Apply pour split', 'apply-four-six', null, 'id="apply-four-six" disabled')}</div>` : '<p class="micro">Increase hot water through the bed to make room for a different split.</p>'}
  </div>`;
}

function renderSchedule(s) {
  if (method === 'espresso') {
    const capabilities = s.gear.profiling === 'both' ? ['pressure', 'flow'] : s.gear.profiling === 'none' ? [] : [s.gear.profiling];
    const pressure = s.profile === 'pressure';
    const unit = pressure ? 'bar' : 'g/s';
    $('schedule').innerHTML = `<section class="panel" aria-labelledby="schedule-title">
      <div class="schedule-head"><h3 id="schedule-title">Shot plan</h3><span class="pill">${fmt(s.amount)} g in the cup</span></div>
      <div class="fields step-fields">
        ${metric({ label: 'Minimum time target (s)', key: 'timeMin', value: s.timeMin, bounds: [1, 180], unit: 's' })}
        ${metric({ label: 'Maximum time target (s)', key: 'timeMax', value: s.timeMax, bounds: [1, 180], unit: 's' })}
      </div>
      <p class="micro">Pump-on to pump-off, including pre-infusion when used. Stop near your yield; a time window is feedback, not a prediction.</p>
      <ol class="steps">${s.steps.map((step, i) => `<li><span class="step-note"><strong>${i + 1}.</strong> ${esc(step.text)}</span></li>`).join('')}</ol>
      <details class="advanced" id="shot-details"><summary>Pre-infusion &amp; machine profile</summary>
        <p class="micro">Only plan settings your machine supports. These are manual targets; this page does not control the machine.</p>
        ${!s.gear.preinfusionControl && !capabilities.length ? '<p class="micro">Set compatible controls in Equipment &amp; water to edit this section.</p>' : ''}
        <div class="fields">
          ${s.gear.preinfusionControl ? metric({ label: 'Pre-infusion (s)', key: 'preinfusion', value: s.preinfusion, bounds: [0, 60], unit: 's', nullable: true }) : ''}
          ${capabilities.length ? field('Shot profile (linear target)', 'profile', s.profile, [['none', 'None'], ...capabilities]) : ''}
          ${s.profile !== 'none' ? `
            ${metric({ label: `Profile start (${unit})`, key: 'profileFrom', value: s.profileFrom, bounds: [0.1, pressure ? 12 : 15], unit })}
            ${metric({ label: `Profile end (${unit})`, key: 'profileTo', value: s.profileTo, bounds: [0.1, pressure ? 12 : 15], unit })}
          ` : ''}
        </div>
        ${s.profile !== 'none' ? `<p class="micro">Plan ${fmt(s.profileFrom)} → ${fmt(s.profileTo)} ${unit} after pre-infusion, ending near your yield. Do not exceed machine specifications.</p>` : ''}
      </details>
    </section>`;
    return;
  }

  const steps = cumulative(s.steps);
  const first = steps[0];
  const hasBloom = first.kind === 'bloom';
  const main = steps.slice(hasBloom ? 1 : 0);
  const continuous = main.slice(1).every((p, i) => main[i].duration !== null && p.start === round(main[i].start + main[i].duration));
  const scheduleName = main.length === 1 ? 'Single continuous pour' : continuous ? 'Continuous, multiple phases' : 'Pulse pours';
  const custom = s.allocation === 'custom';
  const fourSix = s.allocation === 'four-six';
  $('schedule').innerHTML = `<section class="panel" aria-labelledby="schedule-title">
    <div class="schedule-head"><h3 id="schedule-title">Pour schedule</h3><span class="pill">${scheduleName}</span></div>
    <div class="schedule-metrics"><span class="pill">Through bed ${fmt(hotWater(s))} g</span><span class="pill">Ice ${fmt(s.ice)} g</span><span class="pill">Bypass ${fmt(s.bypass)} g</span></div>
    ${s.ice ? '<p class="micro">Put the ice in the server before taring. Targets below count hot water added to the brewer only.</p>' : ''}
    ${s.bypass ? `<p class="micro">Add ${fmt(s.bypass)} g directly to the beverage after drawdown. This is separate from the hot-pour targets.</p>` : ''}
    ${timeline(steps, s.finish)}
    ${fourSix && !original ? renderFourSixAdjustment(s) : ''}
    <ol class="steps">
      ${steps.map((step, i) => {
        const name = stepName(step, i, steps);
        return `<li><div class="step-row"><time>${stepClock(step.start)}</time><strong>${name}</strong><span>+${fmt(step.grams)} g → ${fmt(step.target)} g</span></div>
          <p class="step-note">${step.duration === null ? 'Duration unspecified' : `${fmt(step.duration)} s active`} · ${step.pattern ? `${esc(step.pattern)} pattern` : 'pattern unspecified'}${step.agitation !== 'none' ? ` · ${step.agitation}` : ''}</p>
          ${step.note ? `<p class="step-note">${!original && changed(recipe.steps[i], s.steps[i]) ? 'Baseline cue: ' : ''}${esc(step.note)}</p>` : ''}
        </li>`;
      }).join('')}
    </ol>
    <p class="micro">${s.finish ? `Finish check ${stepClock(s.finish)}. ${fourSix && original ? 'Remove the dripper at the published time.' : 'Observe drawdown; actual time can differ.'}` : 'No finish time set. Observe the drawdown and stop the timer manually.'}</p>
    <details class="advanced" id="water-details"><summary>Water split &amp; timing</summary>
      <div class="fields">
        ${metric({ label: 'Ice in server (g)', key: 'ice', value: s.ice, bounds: [0, 1799], unit: 'g' })}
        ${metric({ label: 'Bypass water (g)', key: 'bypass', value: s.bypass, bounds: [0, 1799], unit: 'g' })}
        ${hasBloom ? metric({ label: 'Bloom wait (s)', key: 'bloom', value: s.bloom, bounds: [0, 600], unit: 's' }) : ''}
        ${metric({ label: 'Finish check (s)', key: 'finish', value: s.finish, bounds: [1, 1800], unit: 's', nullable: true })}
      </div>
      <p class="micro">Ice above 0 g makes an iced brew. Ice and bypass come out of the same total water budget. Bloom wait shifts later pour starts without scaling their durations.</p>
    </details>
    <details class="advanced" id="steps-details"><summary>${original ? 'Inspect step details' : 'Edit steps &amp; technique'}</summary>
      <p class="micro">Technique is how you pour or agitate. Timing and cumulative mass are the schedule. An optional flow target sets duration from grams ÷ flow; actual flow isn't measured.</p>
      ${fourSix ? `<p class="micro">This 4:6 edition keeps five pours and the 40/60 split; the first pour can change only within the first group. The second compensates and the last three stay equal within rounding.</p>` :
        custom ? `<p class="micro">Changing the pour count builds a new schedule with equal main pulses 30 seconds apart (one main pour is continuous). Manual mass edits offset the last pour, or the preceding pour if you edit the last one.</p>
        <div class="fields step-fields">
          ${field('Number of main pours', 'schedule', String(main.length), Array.from({ length: hasBloom ? 9 : 10 }, (_, i) => String(i + 1)))}
          ${field('Separate bloom', 'bloomMode', hasBloom ? 'bloom' : 'none', [['none', 'None'], ['bloom', 'With bloom']])}
        </div>
        <p class="micro">Adding a bloom starts at 2× dose and moves the main pours 30 seconds later. Removing it returns its water and wait to the main schedule.</p>` :
        `<p class="micro">The source allocation stays intact when scaling. Switch to custom before overriding individual masses or rebuilding the schedule.</p>
        ${!original ? `<div class="actions">${button('Use custom allocation', 'custom', null, 'id="custom-allocation"')}</div>` : ''}`}
      ${steps.map((step, i) => {
        const prefix = `step.${i}.`;
        const lockedStart = i === 0 || (hasBloom && i === 1) || (s.allocation === 'hoffmann' && i === 2);
        const lockedDuration = s.allocation === 'hoffmann' && i === 1;
        const canEditMass = (fourSix && i === 0) || (custom && steps.length > 1);
        return `<fieldset class="step-fields"><legend>${stepName(step, i, steps)}</legend>
          <div class="fields">
            ${field('Water (g)', prefix + 'grams', step.grams, 'number', { min: 0.1, off: !canEditMass })}
            ${field('Start (seconds from first water)', prefix + 'start', step.start, 'number', { off: lockedStart })}
            ${field('Pour duration (s)', prefix + 'duration', step.duration, 'number', { min: 0.1, max: 600, nullable: true, off: lockedDuration })}
            ${field('Target average flow (g/s)', prefix + 'flow', step.duration === null ? '' : fmt(step.grams / step.duration), 'number', { min: 0.1, max: 100, nullable: true, off: lockedDuration })}
            ${field('Pour pattern', prefix + 'pattern', step.pattern ?? '', [['', 'Unspecified'], ...patterns])}
            ${field('Agitation to guide', prefix + 'agitation', step.agitation, agitations)}
          </div>
        </fieldset>`;
      }).join('')}
    </details>
  </section>`;
}

function renderBench(focusId = document.activeElement?.id) {
  renderPending = false;
  clearTimeout(renderJob);
  const focusedSummary = document.activeElement?.matches('details > summary') ? document.activeElement.parentElement.id : null;
  const open = [...document.querySelectorAll('#setup details[open], #schedule details[open]')].map((node) => node.id);
  const s = settings();
  renderSetup(s);
  renderSchedule(s);
  open.forEach((id) => { if ($(id)) $(id).open = true; });
  const focus = focusId ? $(focusId) : focusedSummary ? $(focusedSummary)?.querySelector('summary') : null;
  focus?.focus({ preventScroll: true });
  if (validationMessage) notice(validationMessage);
  if (!timer.brew) refreshTimer(currentBrew());
}

function queueBenchRender() {
  renderPending = true;
  clearTimeout(renderJob);
  if (!pointerDown) renderJob = setTimeout(() => { if (renderPending) renderBench(); }, 0);
}
function commitSetting(key, value, focusId, defer = false) {
  if (original) return;
  try {
    active().settings = updateBrew(recipe, active().settings, key, value);
    validationMessage = '';
  } catch (error) {
    validationMessage = error.message;
  }
  if (defer) queueBenchRender();
  else renderBench(focusId);
}
function currentBrew() {
  return { recipeId: recipe.id, method, name: (!original && active().name) || recipe.name, settings: settings() };
}
function timerSeconds() {
  return (timer.elapsed + (timer.startedAt === null ? 0 : performance.now() - timer.startedAt)) / 1000;
}
function timerState(brew, elapsed) {
  const s = brew.settings;
  if (brew.method === 'espresso') {
    const pre = s.preinfusion ?? 0;
    return {
      current: !timer.brew ? 'Tare the cup. Start with pump activation.' : elapsed < pre ? 'Pre-infusion window.' : elapsed < s.timeMin ? 'Pull the shot and watch the scale.' :
        elapsed <= s.timeMax ? 'Within the target window. Watch yield.' : 'Past the time window. Record what happened.',
      next: `Stop near ${fmt(s.amount)} g in the cup; measure the time separately.`,
      target: `${fmt(s.amount)} g beverage · ${s.timeMin}–${s.timeMax} s guide`,
    };
  }
  const steps = cumulative(s.steps);
  const index = steps.findLastIndex((step) => step.start <= elapsed);
  const step = steps[index];
  const next = steps[index + 1];
  const name = stepName(step, index, steps);
  const inGap = step.duration !== null && elapsed >= step.start + step.duration;
  const finishedPlan = s.finish !== null && elapsed >= s.finish;
  return {
    current: !timer.brew ? `${s.ice ? 'Tare with the ice in the server. ' : 'Tare the scale. '}Start with first water.` :
      finishedPlan ? (s.allocation === 'four-six' ? 'Remove the brewer at the finish check.' : 'Check drawdown; stop when your brew is done.') :
        inGap ? (next ? 'Let the bed settle.' : 'Let the brew draw down.') :
          `${name}: add ${fmt(step.grams)} g${step.pattern ? `, ${step.pattern}` : ''}${step.agitation !== 'none' ? `, then ${step.agitation}` : ''}.`,
    next: !timer.brew ? `${name} to ${fmt(step.target)} g.` : next ? `${stepClock(next.start)} · ${stepName(next, index + 1, steps)} to ${fmt(next.target)} g.` :
      s.bypass ? `After drawdown, add ${fmt(s.bypass)} g bypass to the beverage.` : 'Stop the timer and record the result.',
    target: `${fmt(step.target)} g cumulative hot water`,
  };
}
function refreshTimer(brew = timer.brew) {
  const running = timer.startedAt !== null;
  const elapsed = timerSeconds();
  const guide = timerState(brew, elapsed);
  for (const [id, value] of Object.entries({ 'clock-value': clock(elapsed), 'timer-name': brew.name, 'timer-current': guide.current, 'timer-next': guide.next, 'timer-target': guide.target })) {
    if ($(id).textContent !== value) $(id).textContent = value;
  }
  $('start-clock').disabled = running;
  $('start-label').textContent = timer.brew && !running ? 'Resume' : 'Start';
  $('pause-clock').disabled = !running;
  $('reset-clock').disabled = !timer.brew;
}
function mountTimer() {
  $('timer').innerHTML = `<p class="micro">Guiding: <strong id="timer-name"></strong>. The plan is held when the timer starts.</p>
    <p class="clock" id="clock-value" role="timer" aria-label="Elapsed time"></p>
    <dl class="timer-targets" aria-live="polite" aria-atomic="true">
      <dt>Current</dt><dd id="timer-current"></dd><dt>Next</dt><dd id="timer-next"></dd><dt>Target</dt><dd id="timer-target"></dd>
    </dl>
    <div class="actions">
      ${button('<span id="start-label">Start</span>', 'start', 'play', 'id="start-clock"')}
      ${button('Pause', 'pause', null, 'id="pause-clock"')}
      ${button('Reset timer', 'timer-reset', 'reset', 'id="reset-clock"')}
      ${button('Log this brew', 'log', null, 'id="log-brew"')}
    </div>`;
}
function stopTimer() {
  if (timer.startedAt !== null) timer.elapsed += performance.now() - timer.startedAt;
  timer.startedAt = null;
  clearInterval(timerInterval);
}

function openDialog(title, body) {
  $('dialog-title').textContent = title;
  $('dialog-body').innerHTML = body;
  if (!$('dialog').open) $('dialog').showModal();
  $('dialog-body').querySelector('[autofocus]')?.focus();
}
function dialogError(error) {
  const output = $('dialog-error');
  if (output) {
    output.hidden = false;
    output.textContent = error.message;
  } else notice(error.message);
}
const errorSlot = '<p class="setup-error" role="alert" id="dialog-error" hidden></p>';

function about() {
  openDialog('Sources & approach', `<div class="about-copy">
    <p><strong>How recipes get in.</strong> This is a starter collection, not a popularity ranking. We chose widely referenced techniques that cover different brew sizes, pour structures and equipment. “Verified” means the identified edition's core recipe was checked against creator or manufacturer material, not that it produces a verified taste outcome.</p>
    <p>“Partly sourced” pairs checked recipe facts with a clearly labeled editorial schedule. “Illustrative” denotes a workbench example rather than the creator’s exact formula. Espresso styles are editorial starting templates, not standards.</p>
    <p><strong>What’s not here.</strong> No inferred championship routines, later Hedrick single-pour variants, or claim of a complete Rao transcription. No immersion drippers, machine integrations, grinder conversions or community imports. Recipe notes name the source version and disclose gaps.</p>
    <p><strong>Measuring and tasting.</strong> V60 ratio uses total water (through bed + ice + bypass). Espresso ratio uses liquid yield, not input water. Grams are rounded to tenths; dose scaling never automatically scales time. Only measured dose, beverage weight and TDS can estimate extraction yield.</p>
    <p><strong>Privacy.</strong> Saved recipes and logs stay in this browser. Share links include brew targets, but not free-text notes, the bean profile or brew logs. Linked sources open on their own sites.</p>
  </div>`);
}
function nameAdaptation(duplicate) {
  const prior = active();
  openDialog(duplicate ? 'Duplicate recipe' : 'Save adaptation', `<form data-form="${duplicate ? 'duplicate' : 'save'}">
    <div class="field"><label for="adaptation-name">Name</label><input id="adaptation-name" name="name" maxlength="80" required autofocus value="${esc(duplicate ? `${!original && prior.name ? prior.name : recipe.name} — copy`.slice(0, 80) : prior.name ?? `${recipe.name} — my brew`)}"></div>
    <p class="micro">Saved in this browser. The original recipe is never changed.</p>${errorSlot}
    <div class="actions"><button class="button primary" type="submit">${duplicate ? 'Save copy' : 'Save adaptation'}</button></div>
  </form>`);
}
function journal() {
  const saved = storage?.saved ?? [];
  const logs = storage?.logs ?? [];
  openDialog('Brew journal', `<div>
    ${storage ? '' : '<p class="setup-error">Local storage is unavailable. Nothing has been overwritten.</p>'}
    <h3>Saved adaptations</h3>
    ${saved.length ? saved.map((item) => `<div class="journal-item"><strong>${esc(item.name)}</strong>
      <p>${esc(library.find((r) => r.id === item.recipeId)?.name ?? 'Source recipe is no longer in the library')}</p>
      <div class="actions">${button('Open adaptation', 'load', null, `data-value="${esc(item.id)}"`)}</div></div>`).join('') : '<p class="micro">No saved adaptations yet.</p>'}
    <hr class="divider">
    <h3>Brew logs</h3>
    ${logs.length ? logs.map((l) => {
      const a = l.actual;
      const t = l.targets;
      return `<article class="journal-item"><strong>${esc(l.name)}</strong><p>${esc(l.date.slice(0, 10))}</p>
        <p><strong>Targets:</strong> ${esc(t.dose)} g coffee · ${esc(t.amount)} g ${l.method === 'v60' ? 'total water' : `yield · ${esc(t.timeMin)}–${esc(t.timeMax)} s`}${t.temperature == null ? '' : ` · ${esc(t.temperature)} °C`}</p>
        <p><strong>Actuals:</strong> ${Object.entries(actualFields).filter(([key]) => a[key] != null).map(([key, label]) => `${label} ${esc(a[key])} ${key === 'tds' ? '%' : key === 'time' ? 's' : 'g'}`).join(' · ') || 'Not recorded'}${l.extraction == null ? '' : ` · ${esc(l.extraction)}% estimated extraction yield`}</p>
        ${l.notes ? `<p><strong>Taste:</strong> ${esc(l.notes)}</p>` : ''}${l.next ? `<p><strong>Next:</strong> ${esc(l.next)}</p>` : ''}</article>`;
    }).join('') : '<p class="micro">No brews logged yet. Use “Log this brew” below the timer.</p>'}
  </div>`);
}
function openLog() {
  const brew = timer.brew ?? currentBrew();
  const t = brew.settings;
  const actual = timer.brew && timerSeconds() > 0 ? round(timerSeconds()) : '';
  openDialog('Log this brew', `<form data-form="log">
    <p><strong>${esc(brew.name)}</strong></p>
    <p class="micro">Targets: ${fmt(t.dose)} g coffee · ${fmt(t.amount)} g ${brew.method === 'v60' ? 'total water' : `beverage · ${t.timeMin}–${t.timeMax} s`}. Enter only actual measurements you have.</p>
    <div class="fields step-fields">
      ${Object.entries(actualFields).filter(([key]) => key !== 'water' || brew.method === 'v60').map(([key, label]) => {
        const max = { dose: 150, water: 2500, beverage: 2500, time: 7200, tds: 100 }[key];
        return `<div class="field"><label for="actual-${key}">${label} (${key === 'time' ? 's' : key === 'tds' ? '%' : 'g'})</label>
          <input type="number" id="actual-${key}" name="${key}" min="${key === 'tds' ? 0 : 0.1}" max="${max}" step="${key === 'tds' ? 0.01 : 0.1}" value="${key === 'time' ? actual : ''}"></div>`;
      }).join('')}
      <div class="field field-wide"><label for="taste-note">Taste notes</label><textarea id="taste-note" name="notes" maxlength="1200"></textarea></div>
      <div class="field field-wide"><label for="next-adjustment">One adjustment for next time</label><textarea id="next-adjustment" name="next" maxlength="1200"></textarea></div>
    </div>
    <p class="micro">Extraction yield is estimated only from actual dose, beverage mass and measured TDS (percent). For diluted or iced brews, weigh and measure the same fully mixed beverage.</p>
    ${errorSlot}<div class="actions"><button class="button primary" type="submit">Save brew log</button></div>
  </form>`);
}
function share() {
  const s = structuredClone(settings());
  s.bean = { ...beanDefaults };
  for (const key of ['grinder', 'grind', 'water', 'taste']) s.gear[key] = '';
  const url = new URL(location.href);
  url.hash = `brew=${encodeURIComponent(JSON.stringify({ version: 1, id: recipe.id, settings: s }))}`;
  openDialog('Share brew targets', `<div class="field"><label for="share-url">Read-only share link</label><input type="url" readonly id="share-url" value="${esc(url.href)}"></div>
    <p class="micro">Anyone with the link can open a new draft. Bean details, grinder notes and logs are not included.</p>
    <div class="actions">${button('Copy link', 'copy-link', 'copy')}</div>${errorSlot}`);
}

function initShared() {
  if (!location.hash.startsWith('#brew=')) return;
  try {
    const share = JSON.parse(decodeURIComponent(location.hash.slice(6)));
    if (share.version !== 1) throw new Error('Unsupported share version.');
    const match = library.find((item) => item.id === share.id);
    if (!match) throw new Error('The link’s base recipe is not in this library.');
    validateAdaptation(match, share.settings);
    method = match.method;
    selectRecipe(match);
    drafts.set(match.id, { name: 'Shared brew', id: null, settings: share.settings });
    history.replaceState(null, '', '#workbench');
  } catch (error) {
    notice(`Share link could not be opened: ${error.message}`);
  }
}

document.addEventListener('click', async (event) => {
  const target = event.target.closest('button[data-action]');
  if (!target) return;
  const { action, value } = target.dataset;
  if (action === 'about') return about();
  if (action === 'journal') return journal();
  if (!recipe) return;
  switch (action) {
    case 'method':
      switchMethod(value);
      break;
    case 'recipe':
      selectRecipe(library.find((item) => item.id === value));
      renderLibrary(target.id);
      renderBench();
      if (matchMedia('(max-width: 775px)').matches && event.detail > 0) {
        $('bench-title').focus({ preventScroll: true });
        $('bench-title').scrollIntoView({ block: 'start' });
      }
      break;
    case 'original':
    case 'adapt':
      original = action === 'original';
      validationMessage = '';
      renderBench(target.id);
      break;
    case 'reset':
      active().settings = fresh(recipe);
      validationMessage = '';
      renderBench(target.id);
      notice('Draft reset to the original. Any saved copy is unchanged until you save.');
      break;
    case 'duplicate':
    case 'save':
      nameAdaptation(action === 'duplicate');
      break;
    case 'load': {
      try {
        const saved = storage.saved.find((item) => item.id === value);
        const match = library.find((item) => item.id === saved.recipeId);
        if (!match) throw new Error('The base recipe has been removed from the deployed library.');
        validateAdaptation(match, saved.settings);
        method = match.method;
        selectRecipe(match);
        drafts.set(match.id, { id: saved.id, name: saved.name, settings: saved.settings });
        $('search').value = '';
        $('dialog').close();
        renderMethod();
        $('bench-title').focus();
      } catch (error) {
        dialogError(error);
      }
      break;
    }
    case 'share':
      share();
      break;
    case 'copy-link':
      try {
        await navigator.clipboard.writeText($('share-url').value);
        notice('Link copied.');
        target.textContent = 'Link copied';
      } catch (error) {
        $('share-url').select();
        dialogError(new Error(`Clipboard not available (${error.message}). Copy the selected link manually.`));
      }
      break;
    case 'suggest': {
      const next = suggestion(settings());
      if (next) commitSetting(next.key, next.value);
      break;
    }
    case 'apply-four-six':
      commitSetting('step.0.grams', $(settingId(splitKey)).valueAsNumber, settingId(splitKey));
      break;
    case 'custom':
      commitSetting('allocation', 'custom', settingId('schedule'));
      break;
    case 'start':
      if (!timer.brew) timer.brew = currentBrew();
      timer.startedAt = performance.now();
      refreshTimer();
      $('pause-clock').focus();
      timerInterval = setInterval(refreshTimer, 200);
      break;
    case 'pause':
      stopTimer();
      refreshTimer();
      $('start-clock').focus();
      break;
    case 'timer-reset':
      stopTimer();
      timer = { brew: null, elapsed: 0, startedAt: null };
      refreshTimer(currentBrew());
      $('start-clock').focus();
      break;
    case 'log':
      if (timer.startedAt !== null) {
        stopTimer();
        refreshTimer();
      }
      openLog();
      break;
  }
});

document.addEventListener('submit', (event) => {
  const form = event.target;
  const action = form.dataset.form;
  if (!action) return;
  event.preventDefault();
  const values = new FormData(form);
  try {
    if (!storage) throw new Error('Local storage is unavailable. Your data has not been overwritten.');
    if (action === 'log') {
      const { recipeId, settings: targets, method: loggedMethod, name } = timer.brew ?? currentBrew();
      const actual = Object.fromEntries(Object.keys(actualFields).map((key) => {
        const raw = values.get(key);
        return [key, raw ? Number(raw) : null];
      }));
      const extraction = extractionYield(actual.dose, actual.beverage, actual.tds);
      const notes = values.get('notes').trim();
      const next = values.get('next').trim();
      if (!notes && !next && Object.values(actual).every((value) => value === null)) throw new Error('Enter a measurement, a taste note or a next adjustment before saving.');
      persist({ ...storage, logs: [{ date: new Date().toISOString(), recipeId, name, method: loggedMethod, targets, actual, extraction, notes, next }, ...storage.logs] });
      notice('Brew logged in this browser.');
    } else {
      const name = values.get('name').trim();
      if (!name) throw new Error('Enter a name for this adaptation.');
      const s = settings();
      validateAdaptation(recipe, s);
      const id = (action === 'save' && active().id) || crypto.randomUUID();
      const entry = { id, recipeId: recipe.id, name, settings: s };
      persist({ ...storage, saved: [entry, ...storage.saved.filter((item) => item.id !== id)] });
      drafts.set(recipe.id, { id, name, settings: s });
      original = false;
      validationMessage = '';
      notice(action === 'duplicate' ? 'Saved as a separate adaptation.' : 'Adaptation saved in this browser.');
    }
    $('dialog').close();
    if (action !== 'log') renderBench(action === 'duplicate' ? 'duplicate-setup' : 'save-setup');
  } catch (error) {
    dialogError(error);
  }
});

document.addEventListener('input', (event) => {
  const input = event.target;
  if (input.id === 'search' && recipe) renderLibrary();
  const key = input.dataset.field;
  if (input.type === 'range') $(settingId(key)).value = input.value;
  if (key === splitKey) {
    const s = settings();
    const valid = input.validity.valid && Number.isFinite(input.valueAsNumber);
    const value = input.valueAsNumber;
    if (valid) $(`${settingId(key)}-range`).value = input.value;
    $('four-six-targets').textContent = valid ? fourSixPreview(s, value) :
      `Enter ${input.min}–${input.max} g in tenths of a gram so both pours have water.`;
    $('apply-four-six').disabled = !valid || value === s.steps[0].grams;
  }
});
document.addEventListener('pointerdown', () => { pointerDown = true; }, true);
for (const name of ['pointerup', 'pointercancel']) {
  window.addEventListener(name, () => {
    pointerDown = false;
    if (renderPending) queueBenchRender();
  }, true);
}
document.addEventListener('change', (event) => {
  const input = event.target;
  if (input.id === 'filter' && recipe) renderLibrary();
  const key = input.dataset.field;
  if (!key || key === splitKey) return;
  if (!input.validity.valid) {
    validationMessage = input.validationMessage;
    queueBenchRender();
    return;
  }
  const numeric = input.type === 'number' || input.type === 'range';
  const value = numeric ? (input.value === '' && input.hasAttribute('data-nullable') ? null : input.valueAsNumber) :
    input.type === 'checkbox' ? input.checked : key === 'schedule' ? Number(input.value) :
      key.endsWith('.pattern') && !input.value ? null : input.value;
  const ratioTarget = key === 'ratio' ? settings().ratioTarget : null;
  commitSetting(key, key === 'ratio' && value === Number(ratio(ratioTarget)) ? ratioTarget : value, undefined, true);
});
document.addEventListener('keydown', (event) => {
  if (event.target.matches('input[data-field]:not([type="range"]):not([type="checkbox"])') &&
      event.target.dataset.field !== splitKey && event.key === 'Enter') {
    event.preventDefault();
    event.target.dispatchEvent(new Event('change', { bubbles: true }));
  }
  if (!event.target.matches('[role="tab"]') || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) || !recipe) return;
  const tabs = [...document.querySelectorAll('[role="tab"]:not(:disabled)')];
  const i = tabs.indexOf(event.target);
  const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1) : tabs[(i + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
  event.preventDefault();
  switchMethod(next.dataset.value);
  next.focus();
});

document.querySelectorAll('[data-brand]').forEach((item) => { item.textContent = brand; });
document.title = `${brand} — The Coffee Workbench`;
document.querySelectorAll('[data-icon]').forEach((item) => { item.innerHTML = icon(item.dataset.icon); });

try {
  const response = await fetch(new URL('./recipes.json', import.meta.url));
  if (!response.ok) throw new Error(`Couldn't load recipes.json (HTTP ${response.status}).`);
  library = validateLibrary(await response.json());
  loadStorage();
  const initial = library.find((r) => r.method === method) ?? library[0];
  method = initial.method;
  selectRecipe(initial);
  initShared();
  mountTimer();
  $('method-panel').hidden = false;
  renderMethod();
} catch (error) {
  $('method-panel').hidden = true;
  $('library-error').hidden = false;
  $('library-error').textContent = `Recipe library unavailable: ${error.message}`;
  document.querySelectorAll('[role="tab"]').forEach((tab) => { tab.disabled = true; });
} finally {
  $('loading').hidden = true;
}
