const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../../docs/core.js');

const root = path.join(__dirname, '..', '..');
const KEY = `sk-ant-${'x'.repeat(30)}`;
const answer = (data, more) => ({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(data) }], ...more });
const MEAL = { foods: [{ name: 'Rice', portion: 'about 1 cup', why: 'A cup of plain rice.', calories: 200 }, { name: 'Curry', portion: 'about 1.5 cups', calories: 450 }], total_low: 500, total_high: 850, note: 'Depends on the oil.' };

test('a pasted key loses its stray spaces, and anything else is refused', () => {
  assert.deepEqual(core.validateEstimateKey(` ${KEY}\n`), { ok: true, key: KEY });
  for (const bad of ['', null, 'hello', 'sk-ant-short', `sk-ant-admin01-${'x'.repeat(30)}`, `sk-ant-${'é'.repeat(30)}`]) {
    assert.equal(core.validateEstimateKey(bad).ok, false, String(bad));
  }
});

test('the request has the photo first, then only the details that were typed', () => {
  const body = core.estimateRequest('AAAA', { restaurant: ' Corner Cafe ', foods: '', notes: 'x'.repeat(1000) });
  const [image, text] = body.messages[0].content;
  assert.deepEqual(image, { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } });
  assert.match(text.text, /Restaurant: Corner Cafe\n/);
  assert.doesNotMatch(text.text, /Foods on the plate/);
  assert.ok(text.text.length < 500, 'long notes are cut');
  assert.equal(body.model, core.ESTIMATE_MODEL);
  assert.equal(body.output_config.format.type, 'json_schema');
  const typed = core.estimateRequest(null, { restaurant: '', foods: 'Rice', notes: '' });
  assert.deepEqual(typed.messages[0].content.map((b) => b.type), ['text']);
});

test('an answer becomes foods, their sum and a range that includes it', () => {
  const e = core.readEstimate(answer(MEAL));
  assert.equal(e.total, 650);
  assert.deepEqual([e.low, e.high], [500, 850]);
  assert.deepEqual(e.foods[0], { name: 'Rice', portion: 'about 1 cup', why: 'A cup of plain rice.', calories: 200 });
  assert.equal(e.foods[1].why, '', 'a food without an explanation still counts');
  const off = core.readEstimate(answer({ ...MEAL, total_low: 700, total_high: 600 }));
  assert.deepEqual([off.low, off.high], [650, 650]);
  const long = core.readEstimate(answer({ ...MEAL, foods: [{ name: 'n'.repeat(200), portion: '', calories: 10 }] }));
  assert.equal(long.foods[0].name.length, core.FOOD_NAME_MAX);
});

test('an answer that can’t be used says so and is never half read', () => {
  const unusable = [
    {},
    null,
    answer(MEAL, { stop_reason: 'refusal' }),
    answer(MEAL, { stop_reason: 'max_tokens' }),
    answer(MEAL, { stop_reason: 'schema_enforcement_failed' }),
    { stop_reason: 'end_turn', content: [] },
    { stop_reason: 'end_turn', content: [{ type: 'text', text: '{"foods":' }] },
    answer({ ...MEAL, foods: [{ name: 'Rice', portion: '', calories: -5 }] }),
    answer({ ...MEAL, foods: [{ name: 'Rice', portion: '', calories: 9000 }, { name: 'More', portion: '', calories: 9000 }] }),
  ];
  for (const message of unusable) assert.throws(() => core.readEstimate(message), core.AppError);
  assert.throws(() => core.readEstimate(answer({ foods: [], total_low: 0, total_high: 0, note: 'That is a cat.' })), /No food found to estimate\. That is a cat\./);
});

test('the page may connect only to itself and Anthropic, and no other page may at all', () => {
  const csp = (/** @type {string} */ name) => fs.readFileSync(path.join(root, 'docs', name), 'utf8').match(/Content-Security-Policy" content="([^"]+)"/)[1];
  assert.match(csp('index.html'), /connect-src 'self' https:\/\/api\.anthropic\.com;/);
  for (const name of ['privacy.html', 'terms.html', '404.html', 'admin/index.html']) assert.doesNotMatch(csp(name), /anthropic/);
});

test('no API key is in the published files', () => {
  const walk = (/** @type {string} */ dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
  for (const file of walk(path.join(root, 'docs')).filter((f) => /\.(js|html|map|json|webmanifest)$/.test(f))) {
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /sk-ant-[\w-]{20,}/, file);
  }
});
