export const ranges = {
  v60: { dose: [5, 80], amount: [40, 1800], ratio: [5, 30] },
  espresso: { dose: [5, 35], amount: [5, 180], ratio: [0.5, 8] },
};
export const patterns = ['center', 'circular', 'combined'];
export const agitations = ['none', 'swirl', 'stir', 'stir + swirl'];
export const statuses = { verified: 'Verified', partial: 'Partly sourced', illustrative: 'Illustrative', template: 'Template' };
export const equipmentDefaults = {
  grinder: '', grind: '', water: '', taste: '', brewer: '', filter: '', temperatureControl: false,
  basketMin: null, basketMax: null, preinfusionControl: false, profiling: 'none',
};
export const beanDefaults = {
  composition: 'unknown', species: 'unknown', variety: '', roast: 'unknown', roasted: '', opened: '',
  process: 'unknown', country: '', region: '', altitude: '', producer: '', notes: '',
};
export const round = (n) => Math.round((n + Number.EPSILON) * 10) / 10;
export const ratioOf = (s) => s.amount / s.dose;
export const hotWater = (s) => round(s.amount - s.ice - s.bypass);
export const fourSixFirstGroup = (s) => round(hotWater(s) * 0.4);
const bounded = (n, min, max) => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
const measured = (n, min, max) => bounded(n, min, max) && round(n) === n;
const text = (value) => typeof value === 'string';
const nonempty = (value) => text(value) && value.trim() !== '';
const obj = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const oneOf = (value, choices) => choices.includes(value);
const date = (value) => {
  if (!text(value) || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
};
const nullable = (value, valid) => value === null || valid(value);
function check(condition, message) {
  if (!condition) throw new Error(message);
}

export function cumulative(steps) {
  let grams = 0;
  return steps.map((step) => ({ ...step, target: grams = round(grams + step.grams) }));
}

// Apportion tenths of a gram without allowing rounding to change the total.
export function apportion(grams, weights) {
  const total = Math.round(grams * 10);
  const sum = weights.reduce((a, b) => a + b, 0);
  const shares = weights.map((weight) => total * weight / sum);
  const units = shares.map(Math.floor);
  const order = shares.map((share, i) => [i, share - units[i]]).sort((a, b) => b[1] - a[1]);
  const missing = total - units.reduce((a, b) => a + b, 0);
  for (let i = 0; i < missing; i++) units[order[i][0]]++;
  return units.map((n) => n / 10);
}

function validateCore(method, s) {
  const limits = ranges[method];
  check(obj(s), 'Missing settings object.');
  check(measured(s.dose, ...limits.dose), `Dose must be ${limits.dose.join('–')} g, in tenths of a gram.`);
  check(measured(s.amount, ...limits.amount), `${method === 'v60' ? 'Total water' : 'Beverage yield'} must be ${limits.amount.join('–')} g, in tenths of a gram.`);
  check(bounded(ratioOf(s), ...limits.ratio), `Resulting ratio must be between 1:${limits.ratio[0]} and 1:${limits.ratio[1]}.`);
  check(nullable(s.temperature, (n) => measured(n, 60, 100)), 'Temperature must be blank or 60–100 °C.');
  check(Array.isArray(s.steps) && s.steps.length > 0, 'At least one brewing step is required.');

  if (method === 'espresso') {
    check(s.steps.every((step) => obj(step) && nonempty(step.text)), 'Each espresso step needs instructions.');
    check(measured(s.timeMin, 1, 180) && measured(s.timeMax, s.timeMin, 180), 'Shot times must be 1–180 seconds and the maximum cannot precede the minimum.');
    check(nullable(s.preinfusion, (n) => measured(n, 0, Math.min(60, s.timeMin - 0.1))), 'Pre-infusion must be 0–60 seconds and shorter than the minimum shot time (which includes pre-infusion).');
    check(oneOf(s.profile, ['none', 'pressure', 'flow']), 'Unknown shot profile type.');
    if (s.profile !== 'none') {
      const max = s.profile === 'pressure' ? 12 : 15;
      check(measured(s.profileFrom, 0.1, max) && measured(s.profileTo, 0.1, max), `Profile endpoints must be 0.1–${max} ${s.profile === 'pressure' ? 'bar' : 'g/s'}.`);
    }
    return;
  }

  check(measured(s.ice, 0, 1799) && measured(s.bypass, 0, 1799) && hotWater(s) > 0, 'Ice and bypass must be non-negative and leave hot water for the coffee bed.');
  check(measured(s.bloom, 0, 600), 'Bloom wait must be 0–600 seconds.');
  check(nullable(s.finish, (n) => measured(n, 1, 1800)), 'Finish check must be blank or 1–1800 seconds.');
  check(oneOf(s.allocation, ['proportional', 'custom', 'hoffmann', 'four-six', 'hedrick']), 'Unknown pour allocation rule.');
  check(s.steps.length <= 10, 'A schedule can contain at most ten water additions.');
  s.steps.forEach((step, i) => {
    const label = `Step ${i + 1}`;
    check(obj(step) && oneOf(step.kind, i === 0 ? ['bloom', 'pour'] : ['pour']), `${label} has an invalid pour type.`);
    check(measured(step.grams, 0.1, 1800), `${label} must have a positive water amount in tenths of a gram.`);
    check(measured(step.start, 0, 1799), `${label} needs a start within 0–1799 seconds.`);
    check(nullable(step.duration, (n) => measured(n, 0.1, 600)), `${label} duration must be blank or 0.1–600 seconds.`);
    check(nullable(step.pattern, (p) => patterns.includes(p)) && agitations.includes(step.agitation) && text(step.note), `${label} needs valid pouring technique and notes.`);
    const previous = s.steps[i - 1];
    check(previous ? step.start > previous.start && step.start >= round(previous.start + (previous.duration ?? 0)) : step.start === 0,
      `${label} must ${previous ? 'start after the previous start and not overlap its pour' : 'start at zero'}.`);
    check(s.finish === null || (s.finish > step.start && s.finish >= round(step.start + (step.duration ?? 0))), `${label} must end by the finish check.`);
  });
  if (s.steps[0].kind === 'bloom') {
    check(s.steps.length > 1 && s.steps[1].start === s.bloom, 'The first main pour must start at the end of the bloom wait.');
  } else {
    check(s.bloom === 0, 'A schedule without a bloom cannot have a bloom wait.');
  }
  check(cumulative(s.steps).at(-1).target === hotWater(s), `Pour amounts must add up to ${hotWater(s)} g of hot water through the bed (excluding ice and bypass).`);

  const amounts = s.steps.map((step) => step.grams);
  if (s.allocation === 'four-six') {
    check(amounts.length === 5 && s.steps[0].kind === 'pour' && round(amounts[0] + amounts[1]) === fourSixFirstGroup(s)
      && round(Math.max(...amounts.slice(2)) - Math.min(...amounts.slice(2))) <= 0.1,
    '4:6 needs two pours totaling 40% and three equal pours of the remaining 60% (within 0.1 g).');
  }
  if (s.allocation === 'hoffmann') {
    check(amounts.length === 3 && s.steps[0].kind === 'bloom' && amounts[0] === round(s.dose * 2) &&
      round(amounts[0] + amounts[1]) === round(hotWater(s) * 0.6) && s.steps[1].duration !== null &&
      s.steps[2].start === round(s.steps[1].start + s.steps[1].duration),
    'This allocation needs a 2× dose bloom, two continuous phases, and 60% by the end of the first main phase.');
  }
  if (s.allocation === 'hedrick') {
    check(amounts.length === 4 && s.steps[0].kind === 'bloom' &&
      amounts[0] === round(s.dose * 2.5) && amounts[1] === amounts[0] && round(Math.abs(amounts[2] - amounts[3])) <= 0.1,
    'This allocation needs two 2.5× dose wetting pours and two equal main pours (within 0.1 g).');
  }
}

export function validateLibrary(data) {
  check(Array.isArray(data) && data.length > 0, 'The recipe library must be a non-empty array.');
  const ids = new Set();
  for (const [i, recipe] of data.entries()) {
    try {
      check(obj(recipe), 'Expected a recipe object.');
      check(text(recipe.id) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(recipe.id), 'ID is required and must be lowercase words separated by hyphens.');
      check(!ids.has(recipe.id), `Duplicate ID "${recipe.id}".`);
      ids.add(recipe.id);
      for (const key of ['name', 'creator', 'style', 'description', 'equipment', 'published', 'limits', 'editorial']) {
        check(nonempty(recipe[key]), `Missing ${key}.`);
      }
      check(oneOf(recipe.method, ['v60', 'espresso']), 'Method must be v60 or espresso.');
      check(Object.hasOwn(statuses, recipe.verification), 'Missing or invalid verification status.');
      const source = recipe.source;
      check(obj(source) && nonempty(source.title) && nonempty(source.publisher) && nonempty(source.version), 'Source needs a title, publisher and version.');
      check(text(source.url) && /^https:\/\/[^/\s<>"']+\/[^\s<>"']*$/.test(source.url), 'Source needs an HTTPS URL.');
      check(date(source.retrieved), 'Source needs a valid retrieval date (YYYY-MM-DD).');
      check(nullable(source.date, (value) => date(value) || (text(value) && /^\d{4}-(0[1-9]|1[0-2])$/.test(value))), 'Source date must be YYYY-MM-DD, YYYY-MM, or null.');
      check(obj(recipe.settings), 'Missing settings object.');
      validateCore(recipe.method, { ...recipe.settings, steps: recipe.steps });
    } catch (error) {
      throw new Error(`Recipe ${i + 1}${recipe?.id ? ` (${recipe.id})` : ''}: ${error.message}`);
    }
  }
  return freeze(data);
}

function freeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

export function fresh(recipe) {
  const gear = { ...equipmentDefaults };
  if (recipe.method === 'espresso') {
    gear.preinfusionControl = recipe.settings.preinfusion !== null;
    gear.profiling = recipe.settings.profile;
  }
  return {
    ...structuredClone(recipe.settings), steps: structuredClone(recipe.steps),
    lock: 'ratio', ratioTarget: ratioOf(recipe.settings), weights: null, firstShare: null,
    gear, bean: { ...beanDefaults },
  };
}

export function validateAdaptation(recipe, s) {
  validateCore(recipe.method, s);
  check(oneOf(s.lock, ['ratio', 'amount']), 'Unknown lock setting.');
  check(bounded(s.ratioTarget, ...ranges[recipe.method].ratio) && Math.abs(s.amount - s.dose * s.ratioTarget) <= 0.050001, 'Ratio target does not match the rounded mass.');
  check(nullable(s.firstShare, (n) => bounded(n, 0, 1) && n > 0 && n < 1), 'The first pour needs a fraction strictly between zero and one.');
  check(nullable(s.weights, (v) => Array.isArray(v) && v.length === s.steps.length && v.every((n) => bounded(n, 0.00001, 1800))), 'Invalid pour weights.');
  const gear = s.gear;
  check(obj(gear) && obj(s.bean), 'Missing equipment or bean settings.');
  for (const [key, value] of Object.entries(equipmentDefaults)) {
    check(value === null ? nullable(gear[key], (n) => measured(n, 5, 35)) : typeof gear[key] === typeof value, `Invalid equipment setting: ${key}.`);
  }
  check(gear.temperatureControl || s.temperature === recipe.settings.temperature,
    'Enable compatible temperature controls to change the baseline temperature, or restore that temperature before turning controls off.');
  check(Object.keys(beanDefaults).every((key) => text(s.bean[key])), 'Invalid bean profile.');
  check(oneOf(s.bean.composition, ['unknown', 'single origin', 'blend']) &&
    oneOf(s.bean.species, ['unknown', 'Arabica', 'Robusta', 'Liberica', 'mixed', 'other']) &&
    oneOf(s.bean.roast, ['unknown', 'light', 'medium', 'dark']) &&
    oneOf(s.bean.process, ['unknown', 'washed', 'natural', 'honey', 'anaerobic', 'mixed', 'other']), 'Unknown bean profile option.');
  check(oneOf(gear.taste, ['', 'lighter concentration', 'more concentration', 'brighter impression', 'less bitterness', 'more body', 'more sweetness']), 'Unknown taste preference.');
  check(['roasted', 'opened'].every((key) => s.bean[key] === '' || date(s.bean[key])), 'Use valid dates for roast and opening.');
  check(!s.bean.roasted || !s.bean.opened || s.bean.opened >= s.bean.roasted, 'Opening date cannot be earlier than roast date.');
  if (recipe.method === 'espresso') {
    check(gear.basketMin === null || gear.basketMax === null || gear.basketMax >= gear.basketMin, 'Basket maximum cannot be smaller than the minimum.');
    check(gear.basketMin === null || s.dose >= gear.basketMin, 'Dose is below your entered basket minimum.');
    check(gear.basketMax === null || s.dose <= gear.basketMax, 'Dose is above your entered basket maximum.');
    check(oneOf(gear.profiling, ['none', 'pressure', 'flow', 'both']), 'Unknown profiling capability.');
    check(s.preinfusion === null || gear.preinfusionControl, 'Enable compatible pre-infusion controls before setting a target.');
    check(s.profile === 'none' || gear.profiling === 'both' || s.profile === gear.profiling, 'The selected profile requires compatible equipment.');
  } else if (recipe.settings.allocation === 'four-six') {
    check(s.allocation === 'four-six', 'The named 4:6 version must retain its 40/60 groups.');
  }
  return s;
}

function reallocate(recipe, s) {
  const hot = hotWater(s);
  check(hot > 0, 'Ice and bypass must leave water for the coffee bed.');
  let quantities;
  if (s.allocation === 'four-six') {
    const first = fourSixFirstGroup(s);
    const share = s.firstShare ?? recipe.steps[0].grams / (recipe.steps[0].grams + recipe.steps[1].grams);
    quantities = [...apportion(first, [share, 1 - share]), ...apportion(round(hot - first), [1, 1, 1])];
  } else if (s.allocation === 'hoffmann') {
    const bloom = round(s.dose * 2);
    const first = round(hot * 0.6);
    quantities = [bloom, round(first - bloom), round(hot - first)];
  } else if (s.allocation === 'hedrick') {
    const bloom = round(s.dose * 2.5);
    quantities = [bloom, bloom, ...apportion(round(hot - 2 * bloom), [1, 1])];
  } else {
    quantities = apportion(hot, s.weights ?? recipe.steps.map((step) => step.grams));
  }
  s.steps.forEach((step, i) => { step.grams = quantities[i]; });
}

export function updateBrew(recipe, previous, field, value) {
  const s = structuredClone(previous);
  const isV60 = recipe.method === 'v60';
  switch (field) {
    case 'lock':
      s.lock = value;
      s.ratioTarget = ratioOf(s);
      break;
    case 'dose':
    case 'ratio':
    case 'amount': {
      check(field !== 'amount' || s.lock === 'amount', 'Choose Hold mass to set the mass directly.');
      check(field !== 'ratio' || s.lock === 'ratio', 'Choose Hold ratio to set the ratio directly.');
      check(field === 'ratio' ? bounded(value, ...ranges[recipe.method].ratio) : measured(value, ...ranges[recipe.method][field]),
        `Enter ${field} within ${ranges[recipe.method][field].join('–')}${field === 'ratio' ? '.' : ' in tenths of a gram.'}`);
      if (field === 'dose') {
        s.dose = value;
        if (s.lock === 'ratio') s.amount = round(value * s.ratioTarget);
        else s.ratioTarget = ratioOf(s);
      } else if (field === 'ratio') {
        s.ratioTarget = value;
        s.amount = round(value * s.dose);
      } else {
        s.amount = value;
        s.ratioTarget = ratioOf(s);
      }
      if (isV60 && s.amount !== previous.amount) {
        [s.ice, s.bypass] = apportion(s.amount, [previous.ice, previous.bypass, hotWater(previous)]);
      }
      if (isV60) reallocate(recipe, s);
      break;
    }
    case 'ice':
    case 'bypass':
      s[field] = value;
      reallocate(recipe, s);
      break;
    case 'bloom': {
      if (s.bloom === value) break;
      check(s.steps[0].kind === 'bloom', 'This schedule does not have a bloom.');
      const delta = value - s.bloom;
      s.bloom = value;
      s.steps.slice(1).forEach((step) => { step.start = round(step.start + delta); });
      break;
    }
    case 'allocation':
      check(isV60 && value === 'custom' && s.allocation !== 'four-six', 'This recipe cannot switch to custom allocation.');
      s.allocation = value;
      s.weights = s.steps.map((step) => step.grams);
      break;
    case 'bloomMode': {
      check(isV60 && s.allocation === 'custom' && oneOf(value, ['bloom', 'none']), 'Switch to a custom schedule before adding or removing a bloom.');
      if (value === 'bloom' && s.steps[0].kind !== 'bloom') {
        check(s.steps.length < 10, 'Remove a main pour before adding a bloom.');
        const grams = round(s.dose * 2);
        check(grams < hotWater(s), 'A 2× dose bloom would use all the hot water. Allow more through the bed before adding it.');
        const quantities = apportion(round(hotWater(s) - grams), s.steps.map((step) => step.grams));
        s.bloom = 30;
        s.steps = [{ kind: 'bloom', grams, start: 0, duration: null, pattern: null, agitation: 'none', note: '' },
          ...s.steps.map((step, i) => ({ ...step, grams: quantities[i], start: round(step.start + s.bloom) }))];
      } else if (value === 'none' && s.steps[0].kind === 'bloom') {
        const main = s.steps.slice(1);
        const quantities = apportion(hotWater(s), main.map((step) => step.grams));
        s.steps = main.map((step, i) => ({ ...step, grams: quantities[i], start: round(step.start - s.bloom) }));
        s.bloom = 0;
      }
      s.weights = s.steps.map((step) => step.grams);
      break;
    }
    case 'schedule': {
      check(isV60 && s.allocation === 'custom', 'Switch to a custom schedule first.');
      const bloom = s.steps[0].kind === 'bloom' ? s.steps[0] : null;
      const max = bloom ? 9 : 10;
      check(Number.isInteger(value) && bounded(value, 1, max), `Choose between 1 and ${max} main pours.`);
      const oldMain = s.steps.slice(bloom ? 1 : 0);
      const start = bloom ? s.bloom : 0;
      const main = Array.from({ length: value }, (_, i) => ({
        kind: 'pour', grams: 1, start: round(start + i * 30), duration: null, pattern: null, agitation: 'none', note: '',
      }));
      if (value === 1 && oldMain.length > 1) main[0].pattern = oldMain.every((step) => step.pattern === oldMain[0].pattern) ? oldMain[0].pattern : null;
      s.steps = bloom ? [bloom, ...main] : main;
      s.weights = s.steps.map((step) => step.grams);
      if (bloom) s.weights[0] = (hotWater(s) - bloom.grams) > 0 ? bloom.grams * value / (hotWater(s) - bloom.grams) : 1;
      reallocate(recipe, s);
      break;
    }
    default: {
      const [group, index, key] = field.split('.');
      if (group === 'step') {
        const step = s.steps[Number(index)];
        check(step && oneOf(key, ['grams', 'start', 'duration', 'flow', 'pattern', 'agitation']), 'Unknown step setting.');
        if (key === 'grams') {
          check(measured(value, 0.1, hotWater(s)), 'Enter a positive amount in tenths of a gram.');
          if (s.allocation === 'four-six') {
            const firstGroup = fourSixFirstGroup(s);
            check(Number(index) === 0 && value < firstGroup, 'Only the first 4:6 pour can be edited, and it must be smaller than the full 40% group.');
            s.firstShare = value / firstGroup;
            reallocate(recipe, s);
          } else {
            check(s.allocation === 'custom' && s.steps.length > 1, 'Switch to custom allocation before editing individual amounts.');
            const complement = s.steps.at(-1) === step ? s.steps.at(-2) : s.steps.at(-1);
            complement.grams = round(complement.grams + step.grams - value);
            step.grams = value;
            s.weights = s.steps.map((p) => p.grams);
          }
        } else if (key === 'flow') {
          check(value === null || bounded(value, 0.1, 100), 'Flow must be blank or 0.1–100 g/s.');
          step.duration = value === null ? null : round(step.grams / value);
        } else {
          step[key] = value;
        }
      } else if (group === 'gear' || group === 'bean') {
        check(Object.hasOwn(s[group], index), 'Unknown profile setting.');
        s[group][index] = value;
      } else {
        check(oneOf(field, ['temperature', 'finish', 'timeMin', 'timeMax', 'preinfusion', 'profile', 'profileFrom', 'profileTo']), 'Unknown brew setting.');
        s[field] = value;
        if (field === 'profile' && value !== 'none') {
          s.profileFrom = value === 'pressure' ? 6 : 2;
          s.profileTo = value === 'pressure' ? 6 : 2;
        }
      }
    }
  }
  return validateAdaptation(recipe, s);
}

export function extractionYield(dose, beverage, tds) {
  if ([dose, beverage, tds].some((n) => n === null)) return null;
  check(bounded(dose, 0.1, 150) && bounded(beverage, 0.1, 2500) && bounded(tds, 0, 100), 'Invalid measured dose, beverage mass or TDS.');
  const result = beverage * tds / dose;
  check(result <= 100, 'Measured inputs imply more dissolved coffee than the dose. Check the readings and units.');
  return round(result);
}
