import {
  validateLibrary, validateAdaptation, fresh, updateBrew, hotWater, fourSixFirstGroup, cumulative, ratioOf, extractionYield,
} from '../brew.mjs';

const node = typeof process !== 'undefined' && process.versions?.node;
const nodeFs = node ? await import('node:fs') : null;
const read = node ? (path) => nodeFs.readFileSync(path, 'utf8') : globalThis.readFile;
globalThis.structuredClone ??= (value) => JSON.parse(JSON.stringify(value));
const seed = JSON.parse(String(read('recipes.json')));
const printResult = node ? console.log : globalThis.print;

function equal(actual, expected) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`Expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`);
  }
}
function rejects(run, message) {
  try {
    run();
  } catch (error) {
    if (message.test(error.message)) return;
    throw new Error(`Unexpected error: ${error.message}`);
  }
  throw new Error(`Expected an error matching ${message}`);
}
function test(name, run) {
  run();
  printResult(`PASS ${name}`);
}

test('JSON rejects bad IDs, missing fields, invalid values and mismatched pour totals', () => {
  const copy = () => structuredClone(seed[0]);
  rejects(() => validateLibrary([copy(), copy()]), /Recipe 2 .*Duplicate ID/);
  const missing = copy();
  delete missing.creator;
  rejects(() => validateLibrary([missing]), /Missing creator/);
  const malformed = copy();
  malformed.source.retrieved = '2026-02-31';
  rejects(() => validateLibrary([malformed]), /retrieval date/);
  malformed.source.retrieved = seed[0].source.retrieved;
  malformed.steps[1].grams = 239;
  rejects(() => validateLibrary([malformed]), /add up to 500 g/);
  malformed.steps[1].grams = 240;
  malformed.steps[2].start = 70;
  rejects(() => validateLibrary([malformed]), /not overlap/);
});

const library = validateLibrary(seed);
const get = (id) => library.find((r) => r.id === id);
const values = (s, key) => s.steps.map((step) => step[key]);
test('every seed is a valid initial adaptation', () => {
  for (const r of library) validateAdaptation(r, fresh(r));
});

test('V60 holds the exact ratio across dose changes and preserves two-phase allocation and timing', () => {
  const r = get('hoffmann-hariology');
  let s = updateBrew(r, fresh(r), 'dose', 24.1);
  equal(s.amount, 401.7);
  equal(values(s, 'grams'), [48.2, 192.8, 160.7]);
  equal(values(s, 'start'), [0, 45, 75]);
  equal(values(s, 'duration'), [null, 30, 30]);
  s = updateBrew(r, s, 'dose', 30);
  equal(s.amount, 500);
  rejects(() => updateBrew(r, s, 'amount', 450), /Hold mass/);
  s = updateBrew(r, s, 'lock', 'amount');
  s = updateBrew(r, s, 'dose', 25);
  equal(s.amount, 500);
  equal(ratioOf(s), 20);
  s = updateBrew(r, s, 'amount', 400);
  equal(values(s, 'grams'), [50, 190, 160]);
  rejects(() => updateBrew(r, s, 'ice', 330), /positive water amount/);
});

test('4:6 rounds without losing water and keeps its two groups after an override', () => {
  const r = get('kasuya-46-hariology');
  let s = updateBrew(r, fresh(r), 'dose', 21.1);
  equal(values(s, 'grams'), [52.8, 73.8, 63.3, 63.3, 63.3]);
  s = updateBrew(r, s, 'step.0.grams', 50);
  equal(cumulative(s.steps).map((step) => step.target), [50, 126.6, 189.9, 253.2, 316.5]);
  rejects(() => updateBrew(r, s, 'step.1.grams', 10), /first 4:6 pour/);
  rejects(() => updateBrew(r, s, 'allocation', 'custom'), /cannot switch/);
  s = updateBrew(r, s, 'lock', 'amount');
  s = updateBrew(r, s, 'amount', 316.4);
  equal(values(s, 'grams'), [50, 76.6, 63.3, 63.3, 63.2]);
});

test('4:6 taste changes offset the second pour and survive scaling and saving', () => {
  const r = get('kasuya-46-hariology');
  const baseline = fresh(r);
  const sweeter = updateBrew(r, baseline, 'step.0.grams', 40);
  const brighter = updateBrew(r, sweeter, 'step.0.grams', 65);
  equal(values(sweeter, 'grams'), [40, 80, 60, 60, 60]);
  equal(cumulative(brighter.steps).map((step) => step.target), [65, 120, 180, 240, 300]);
  equal(values(brighter, 'start'), values(baseline, 'start'));
  equal(values(brighter, 'duration'), values(baseline, 'duration'));
  equal(values(fresh(r), 'grams'), [50, 70, 60, 60, 60]);

  const saved = validateAdaptation(r, JSON.parse(JSON.stringify(brighter)));
  const iced = updateBrew(r, saved, 'ice', 75.4);
  equal(fourSixFirstGroup(iced), 89.8);
  equal(values(iced, 'grams'), [48.6, 41.2, 45, 44.9, 44.9]);
  rejects(() => updateBrew(r, iced, 'step.0.grams', 89.8), /smaller than the full 40% group/);
});

test('iced accounting separates hot water, ice, bypass and scale targets', () => {
  const r = get('prima-fretta');
  let s = updateBrew(r, fresh(r), 'bypass', 20);
  equal([s.amount, s.ice, hotWater(s)], [500, 250, 230]);
  equal(cumulative(s.steps).map((step) => step.target), [55.2, 142.6, 230]);
  s = updateBrew(r, s, 'dose', 15.5);
  equal([s.amount, s.ice, s.bypass, hotWater(s)], [250, 125, 10, 115]);
  const before = structuredClone(s);
  rejects(() => updateBrew(r, s, 'ice', 240), /leave water/);
  equal(s, before);
});

test('custom schedules keep bloom mass, balance edits, and reject overlap', () => {
  const r = get('hedrick-2021');
  const template = updateBrew(r, fresh(r), 'ratio', 16);
  equal(values(template, 'grams'), [50, 50, 110, 110]);
  let s = updateBrew(r, template, 'allocation', 'custom');
  s = updateBrew(r, s, 'schedule', 2);
  equal(values(s, 'grams'), [50, 135, 135]);
  s = updateBrew(r, s, 'step.0.grams', 45);
  equal(values(s, 'grams'), [45, 135, 140]);
  s = updateBrew(r, s, 'step.1.flow', 9);
  equal(values(s, 'duration'), [null, 15, null]);
  rejects(() => updateBrew(r, s, 'step.1.duration', 35), /not overlap/);
  s = updateBrew(r, s, 'bloom', 40);
  equal(values(s, 'start'), [0, 40, 70]);
  s = updateBrew(r, s, 'schedule', 1);
  equal(values(s, 'grams'), [45, 275]);
});

test('adding and removing a custom bloom respects the water budget and finish target', () => {
  const r = get('kasuya-mugen-usa');
  let s = updateBrew(r, fresh(r), 'allocation', 'custom');
  const early = updateBrew(r, s, 'finish', 25);
  rejects(() => updateBrew(r, early, 'bloomMode', 'bloom'), /finish check/);
  s = updateBrew(r, s, 'bloomMode', 'bloom');
  equal([s.bloom, ...values(s, 'grams')], [30, 50, 250]);
  equal(values(s, 'start'), [0, 30]);
  s = updateBrew(r, s, 'bloomMode', 'none');
  equal([s.bloom, ...values(s, 'grams')], [0, 300]);
  equal(values(s, 'start'), [0]);
});

test('espresso scales beverage yield independently of time and equipment constraints', () => {
  const r = get('espresso-conventional');
  let s = updateBrew(r, fresh(r), 'dose', 20);
  equal([s.amount, s.timeMin, s.timeMax], [40, 25, 32]);
  s = updateBrew(r, s, 'lock', 'amount');
  s = updateBrew(r, s, 'amount', 44);
  s = updateBrew(r, s, 'dose', 22);
  equal([s.amount, ratioOf(s), s.timeMin, s.timeMax], [44, 2, 25, 32]);
  rejects(() => updateBrew(r, s, 'timeMax', 20), /maximum cannot precede/);
  rejects(() => updateBrew(r, s, 'gear.basketMax', 21), /above your entered basket/);
  rejects(() => updateBrew(r, s, 'preinfusion', 5), /compatible pre-infusion/);
  rejects(() => updateBrew(r, s, 'profile', 'pressure'), /compatible equipment/);
  rejects(() => updateBrew(r, s, 'temperature', 92), /compatible temperature/);
  s = updateBrew(r, s, 'gear.profiling', 'pressure');
  s = updateBrew(r, s, 'profile', 'pressure');
  equal([s.profile, s.profileFrom, s.profileTo], ['pressure', 6, 6]);
});

test('serializable adaptations are independent of the immutable original', () => {
  const r = get('espresso-lungo');
  const edited = updateBrew(r, fresh(r), 'dose', 19);
  const saved = validateAdaptation(r, JSON.parse(JSON.stringify(edited)));
  equal([saved.dose, saved.amount], [19, 60.8]);
  equal([fresh(r).dose, r.settings.amount], [18, 57.6]);
  rejects(() => { r.settings.amount = 1; }, /read-only|readonly|writable|assign|property/i);
});

test('extraction needs all three measurements and rejects impossible inputs', () => {
  equal(extractionYield(18, 36, null), null);
  equal(extractionYield(18, 36, 9.5), 19);
  equal(extractionYield(20, 300, 1.33), 20);
  rejects(() => extractionYield(18, 300, 9), /more dissolved coffee/);
});
