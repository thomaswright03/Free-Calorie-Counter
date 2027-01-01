// Photo estimates: an optional extra, off until someone saves an Anthropic
// API key on the device. This module has what is sent to Anthropic, how the
// answer is read, and the message for each way it can fail. The sending
// itself is in ui/estimate-api.js.
'use strict';

const { AppError } = require('./errors.js');
const { FOOD_NAME_MAX, sumFoods } = require('./entries.js');
const { LIMITS } = require('./input.js');

const ESTIMATE_API = 'https://api.anthropic.com/v1';
const ESTIMATE_MODEL = 'claude-opus-5-6';
// The longest text accepted in each of the optional boxes.
const ESTIMATE_NOTE_MAX = 300;
const ESTIMATE_FOODS_MAX = 20;

/**
 * What the person adds to the photo; every field may be empty.
 * @typedef {{ restaurant: string, foods: string, notes: string }} EstimateDetails
 * @typedef {{ name: string, portion: string, why: string, calories: number }} EstimatedFood
 * @typedef {{ foods: EstimatedFood[], total: number, low: number, high: number, note: string }} Estimate
 */

const SYSTEM = [
  'You estimate the calories in a meal for a personal food log, from a photo, a description, or both.',
  'Identify every food and drink on the plate separately: the chicken, the rice and the sauce are three entries, not one. Keep a dish whole only when its parts are mixed together, such as a curry, a soup or a sandwich.',
  'For each one give a short name, the portion you assumed in everyday US terms (such as "about 1 cup"), why, and its calories for that portion as a whole number.',
  'In why, explain in one or two short, plain sentences what you saw or were told that identifies the food and its size, and how that leads to its calories, such as "Fills about a third of the plate, roughly a cup. Plain cooked rice is about 200 calories a cup." Say so when you are guessing. The numbers in it must agree with the calories you give.',
  'A sauce, gravy or dressing you can see is one entry that covers all of it, wherever it is: on the food, on the plate and in a side dish. Fat you cannot see, such as the oil or butter a food was cooked or mashed with, counts inside that food. Never count anything twice.',
  'Judge sizes against things of known size in the photo, such as the plate (a dinner plate is usually 10 to 11 inches across), cutlery, a glass or a hand.',
  'Count everything served to the person as eaten, unless their details say otherwise. Leave out food that clearly belongs to someone else.',
  'The person knows things the photo cannot show: where their details and the photo disagree, follow their details.',
  'A named restaurant tells you its usual recipes and portion sizes.',
  'total_low and total_high are the realistic range for the whole meal. Make the range as wide as your real uncertainty.',
  'In note, say in one or two plain sentences what the whole estimate depends on most. Write only about the food: no comments on whether it is healthy, on the amount eaten, or on the person.',
  `List at most ${ESTIMATE_FOODS_MAX} foods. If there is no food or drink to estimate, return an empty foods list, zeros for the range, and say why in note.`,
].join('\n');

const WHOLE = { type: 'integer' };
const TEXT = { type: 'string' };
const SCHEMA = {
  type: 'object',
  properties: {
    foods: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: TEXT, portion: TEXT, why: TEXT, calories: WHOLE },
        required: ['name', 'portion', 'why', 'calories'],
        additionalProperties: false,
      },
    },
    total_low: WHOLE,
    total_high: WHOLE,
    note: TEXT,
  },
  required: ['foods', 'total_low', 'total_high', 'note'],
  additionalProperties: false,
};

/**
 * A key as pasted, without the spaces and line breaks that come along.
 * @param {unknown} raw
 * @returns {{ ok: true, key: string } | { ok: false, error: string }}
 */
function validateEstimateKey(raw) {
  const key = String(raw === null || raw === undefined ? '' : raw).replace(/\s+/g, '');
  if (key === '') return { ok: false, error: 'Paste an Anthropic API key first.' };
  if (key.startsWith('sk-ant-admin')) return { ok: false, error: 'That’s an admin key, which can’t make estimates. Paste a regular API key instead.' };
  if (!/^sk-ant-[\w-]{20,}$/.test(key)) return { ok: false, error: 'That doesn’t look like an Anthropic API key. It starts with sk-ant-.' };
  return { ok: true, key };
}

/** The headers every request needs; the last one is how Anthropic allows calls from a web page. @param {string} key */
function estimateHeaders(key) {
  return {
    'x-api-key': key,
    'anthropic-version': '2026-10-21',
    'anthropic-dangerous-direct-browser-access': 'true',
  };
}

/**
 * The request body: the photo (base64 JPEG), if there is one, and what was
 * typed about it. Nothing else the app knows goes in.
 * @param {string | null} photo
 * @param {EstimateDetails} details
 */
function estimateRequest(photo, details) {
  const line = (/** @type {string} */ label, /** @type {string} */ text) => (text.trim() ? [`${label}: ${text.trim().slice(0, ESTIMATE_NOTE_MAX)}`] : []);
  const text = [
    photo ? 'Estimate the calories in the meal in this photo.' : 'Estimate the calories in this meal. There is no photo.',
    ...line('Restaurant', details.restaurant),
    ...line('Foods on the plate', details.foods),
    ...line('Portions and other notes', details.notes),
  ].join('\n');
  const image = { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: photo } };
  return {
    model: ESTIMATE_MODEL,
    max_tokens: 16000,
    system: SYSTEM,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
    messages: [{ role: 'user', content: [...(photo ? [image] : []), { type: 'text', text }] }],
  };
}

const UNREADABLE = 'The answer couldn’t be read, so there’s no estimate. Please try again.';

/** @param {unknown} v @param {number} max */
const shortText = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** @param {unknown} v @returns {v is number} */
const isCalories = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= LIMITS.caloriesMax;

/**
 * The estimate in Anthropic's answer. Throws a AppError, worded for the
 * person, when there isn't a usable one. The total is always the sum of the
 * foods, and the range always includes it.
 * @param {any} message the response to estimateRequest
 * @returns {Estimate}
 */
function readEstimate(message) {
  const stop = message && message.stop_reason;
  if (stop === 'refusal') throw new AppError('Claude wouldn’t estimate this one. Try another photo, or type the foods instead.');
  if (stop !== 'end_turn' || !Array.isArray(message.content)) throw new AppError(UNREADABLE);
  const texts = message.content.filter((/** @type {any} */ b) => b && b.type === 'text');
  let data;
  try {
    data = JSON.parse(texts[texts.length - 1].text);
  } catch (err) {
    throw new AppError(UNREADABLE, { cause: err });
  }
  if (!data || !Array.isArray(data.foods)) throw new AppError(UNREADABLE);
  const note = shortText(data.note, 400);
  if (data.foods.length === 0) throw new AppError(`No food found to estimate. ${note || 'Try a clearer photo, or type the foods.'}`);
  const foods = data.foods.slice(0, ESTIMATE_FOODS_MAX).map((/** @type {any} */ f) => {
    if (!f || !isCalories(f.calories)) throw new AppError(UNREADABLE);
    return { name: shortText(f.name, FOOD_NAME_MAX), portion: shortText(f.portion, 80), why: shortText(f.why, 300), calories: Math.round(f.calories) };
  });
  const total = sumFoods(foods);
  if (!isCalories(total)) throw new AppError(UNREADABLE);
  const low = isCalories(data.total_low) ? Math.min(Math.round(data.total_low), total) : total;
  const high = Number.isFinite(data.total_high) ? Math.max(Math.round(data.total_high), total) : total;
  return { foods, total, low, high, note };
}

/**
 * What to say when Anthropic answers with an error.
 * @param {number} status the HTTP status
 */
function estimateFailure(status) {
  if (status === 401) return 'Anthropic didn’t accept the key. It may have been deleted or mistyped: save it again in Settings.';
  if (status === 402) return 'The Anthropic account for this key is out of credit. Its owner can add more in the Anthropic Console.';
  if (status === 403 || status === 404) return 'This key isn’t allowed to use the Claude model that makes estimates. Its owner can check that in the Anthropic Console.';
  if (status === 413) return 'That photo is too big to send. Try another one.';
  if (status === 429) return 'Too many estimates for now, or the key has reached its spending limit. Wait a minute and try again.';
  if (status >= 500) return 'Anthropic is busy or having trouble right now. Try again in a minute.';
  return 'Anthropic couldn’t use this request. If the key is new, check that its account has credit, then try again.';
}

module.exports = {
  ESTIMATE_API,
  ESTIMATE_MODEL,
  ESTIMATE_NOTE_MAX,
  validateEstimateKey,
  estimateHeaders,
  estimateRequest,
  readEstimate,
  estimateFailure,
};
