// Log Meal's "Estimate from a photo", there only once a key is saved (see
// estimate-settings.js): for a meal whose calories can't be looked up, a
// photo and a few optional details become an estimate that can be logged as
// foods or as a total. The photo is never stored.

import { core, h, uid, mealLabel, blankEntry } from './dom.js';
import { failureText } from './problems.js';
import { toast, announce, confirmDialog, createStatusLine } from './feedback.js';
import { store } from './store.js';
import { render } from './render.js';
import { saveDateFor } from './day.js';
import { redrawPhoto } from './photo-image.js';
import { Cancelled, estimateKey, fetchEstimate, hasAgreed, rememberAgreed } from './estimate-api.js';

/**
 * @typedef {import('./screen-log.js').LogState} LogState
 * @typedef {import('../core/estimate.js').Estimate} Estimate
 * @typedef {import('../core.js').EntryPatch} EntryPatch
 * @typedef {import('../core.js').Entry} Entry
 */

// Enough detail to judge a plate by, in a few hundred KB.
const PHOTO_SIZE = 1568;

/** Asked once, before anything is ever sent. @returns {Promise<boolean>} */
async function agreed() {
  if (hasAgreed()) return true;
  const ok = await confirmDialog({
    title: 'Before your first estimate',
    message: 'Everything else in Free Calorie Counter stays on this device. An estimate is different.',
    details: {
      intro: 'Each time you tap Get estimate:',
      items: [
        'The photo and what you type with it go to Anthropic, the company behind Claude, the AI that makes the estimate. Nothing you’ve logged is sent.',
        'Anthropic handles them under its own terms and may keep them for a while. The app itself doesn’t keep the photo.',
        'The photo is sent without its location. Keep faces and names out of it.',
        'Whoever owns the key can see when it’s used and what it costs.',
        'The result is a guess and can be well off. Don’t use it for medical decisions, such as insulin doses.',
      ],
    },
    confirmLabel: 'Agree and send',
  });
  if (ok) rememberAgreed();
  return ok;
}

/** The photo to send: picked from the camera or library, with a preview. */
function photoPicker() {
  const input = h('input', { type: 'file', accept: 'image/*,.heic,.heif', class: 'visually-hidden', id: uid('estphoto') });
  const label = h('label', { class: 'btn btn-secondary file-btn', for: input.id });
  const img = h('img', { class: 'estimate-photo', alt: 'The photo to estimate from' });
  const removeBtn = h('button', { type: 'button', class: 'btn-text', text: 'Remove photo', onClick: () => set(null) });
  const preview = h('div', { class: 'estimate-preview' }, img, removeBtn);
  /** @type {File | null} */
  let file = null;
  /** @param {File | null} picked */
  function set(picked) {
    if (img.src) URL.revokeObjectURL(img.src);
    img.removeAttribute('src');
    file = picked;
    input.value = '';
    if (picked) img.src = URL.createObjectURL(picked);
    preview.hidden = !picked;
    label.textContent = picked ? 'Change photo' : 'Add a photo';
  }
  input.addEventListener('change', () => {
    if (input.files && input.files[0]) set(input.files[0]);
  });
  set(null);
  return { el: h('div', { class: 'field' }, preview, input, label), file: () => file, clear: () => set(null) };
}

/** What to send: the photo and the optional details. */
function estimateForm() {
  const photo = photoPicker();
  /** @param {string} text @param {string} placeholder */
  const field = (text, placeholder) => {
    const input = h('input', { type: 'text', id: uid('est'), autocomplete: 'off', maxlength: String(core.ESTIMATE_NOTE_MAX), placeholder });
    return { input, el: h('div', { class: 'field' }, h('label', { for: input.id, text }), input) };
  };
  const restaurant = field('Restaurant (optional)', 'e.g. Olive Garden');
  const foods = field('Foods on the plate (optional)', 'e.g. Chicken, rice, salad');
  const notes = field('Portions or other notes (optional)', 'e.g. Ate half, cooked in butter');
  const all = [restaurant, foods, notes];
  return {
    els: [photo.el, ...all.map((f) => f.el)],
    photo: photo.file,
    details: () => ({ restaurant: restaurant.input.value, foods: foods.input.value, notes: notes.input.value }),
    clear() {
      photo.clear();
      for (const f of all) f.input.value = '';
    },
  };
}

/**
 * The estimate, with its range and what it's made of.
 * @param {Estimate} estimate
 */
function estimateResult(estimate) {
  const { foods, total, low, high, note } = estimate;
  const range = low < high ? `Likely between ${core.formatNumber(low)} and ${core.formatCalories(high)}. ` : '';
  return [
    h('h3', { class: 'section-title', tabindex: '-1', text: `Estimate: about ${core.formatCalories(total)}` }),
    h('p', { class: 'card-sub', 'data-estimate-range': '', text: `${range}This is an AI’s guess, not a measured number.` }),
    h(
      'ul',
      { class: 'food-list', 'aria-label': 'Estimated foods' },
      foods.map((f, i) =>
        h(
          'li',
          { class: 'food-row' },
          h('span', { class: 'food-name' }, f.name || `Food ${i + 1}`, f.portion ? h('span', { class: 'estimate-portion', text: f.portion }) : null, f.why ? h('span', { class: 'estimate-why', text: f.why }) : null),
          h('span', { class: 'food-cal', text: core.formatCalories(f.calories) })
        )
      )
    ),
    note ? h('p', { class: 'card-sub', text: note }) : null,
  ];
}

/**
 * Logs the estimate to the meal picked, offering Undo, which puts back what
 * the meal held before.
 * @param {LogState} state
 * @param {(before: Entry, key: string) => EntryPatch} change
 * @param {import('./screen-log.js').LogMode} mode how the meal is logged from here on
 * @param {() => void} onSaved
 */
async function logEstimate(state, change, mode, onSaved) {
  const key = state.activeKey;
  const modeBefore = state.mode;
  const date = saveDateFor(state);
  const before = (await store.getEntry(date)) || blankEntry(date);
  state.entry = await store.updateEntry(date, change(before, key));
  if (state.rolledOver) render();
  else {
    state.mode = mode;
    onSaved();
  }
  const undo = async () => {
    const foods = core.mealFoods(before, key);
    try {
      state.entry = await store.updateEntry(date, foods.length ? { foods: { [key]: foods } } : { meals: { [key]: before.meals[key] } });
      if (state.activeKey === key) state.mode = modeBefore;
      onSaved();
    } catch (err) {
      toast(failureText('Undo an estimate', err), { tone: 'error' });
    }
  };
  toast(`Estimate logged to ${mealLabel(key)}`, { action: { label: 'Undo', onClick: undo } });
}

/**
 * The two ways to log an estimate. The labels name the meal picked, and the
 * line above them says what happens to anything already logged for it.
 * @param {LogState} state
 * @param {Estimate} estimate
 * @param {{ onSaved: () => void, done: () => void, status: import('./feedback.js').StatusLine }} on
 */
function logButtons(state, estimate, on) {
  const already = h('p', { class: 'card-sub' });
  const foodsBtn = h('button', { type: 'button', class: 'btn btn-primary' });
  const totalBtn = h('button', { type: 'button', class: 'btn btn-secondary' });
  /** @param {Parameters<typeof logEstimate>[1]} change @param {import('./screen-log.js').LogMode} mode */
  const log = async (change, mode) => {
    foodsBtn.disabled = totalBtn.disabled = true;
    try {
      await logEstimate(state, change, mode, on.onSaved);
      on.done();
    } catch (err) {
      on.status.set('error', failureText('Log an estimate', err));
      foodsBtn.disabled = totalBtn.disabled = false;
    }
  };
  const newFoods = estimate.foods.map(({ name, calories }) => ({ name, calories }));
  foodsBtn.addEventListener('click', () => log((before, key) => ({ foods: { [key]: [...core.mealFoods(before, key), ...newFoods] } }), 'foods'));
  totalBtn.addEventListener('click', () => log((_, key) => ({ meals: { [key]: estimate.total } }), 'total'));
  function refresh() {
    const meal = mealLabel(state.activeKey);
    const logged = state.entry.meals[state.activeKey];
    const count = core.mealFoods(state.entry, state.activeKey).length;
    foodsBtn.textContent = `Add foods to ${meal}`;
    totalBtn.textContent = `Log ${core.formatNumber(estimate.total)} as the total`;
    if (logged === null) already.textContent = `To log it to another meal than ${meal}, pick that meal above.`;
    else if (count) already.textContent = `${meal} already has ${core.formatCalories(logged)} in foods. Adding keeps them; logging the total replaces them.`;
    else already.textContent = `${meal} already has ${core.formatCalories(logged)} logged. Either button replaces it.`;
  }
  refresh();
  return { els: [already, h('div', { class: 'estimate-actions' }, foodsBtn, totalBtn)], refresh };
}

/**
 * Get estimate and its Cancel: one request at a time.
 * @param {ReturnType<typeof estimateForm>} form
 * @param {import('./feedback.js').StatusLine} status
 * @param {(estimate: Estimate | null) => void} show null while a new estimate is being made
 */
function requestButtons(form, status, show) {
  const goBtn = h('button', { type: 'button', class: 'btn btn-primary', text: 'Get estimate' });
  const cancelBtn = h('button', { type: 'button', class: 'btn btn-secondary', text: 'Cancel', hidden: true });
  /** @type {AbortController | null} */
  let running = null;
  async function go() {
    const key = estimateKey();
    const details = form.details();
    const picked = form.photo();
    if (running || !key) return;
    if (!picked && !details.foods.trim()) {
      status.set('error', 'Add a photo, or type the foods on the plate.');
      return;
    }
    if (!(await agreed())) return;
    running = new AbortController();
    goBtn.hidden = true;
    cancelBtn.hidden = false;
    cancelBtn.focus();
    show(null);
    status.set('pending', 'Estimating… this can take up to a minute.');
    try {
      const photo = picked ? await redrawPhoto(picked, PHOTO_SIZE) : null;
      const estimate = await fetchEstimate(key, photo, details, running.signal);
      status.set(null);
      show(estimate);
    } catch (err) {
      if (err instanceof Cancelled) status.set(null);
      else status.set('error', failureText('Estimate a meal', err));
      goBtn.hidden = false;
      goBtn.focus();
    } finally {
      running = null;
      goBtn.hidden = false;
      cancelBtn.hidden = true;
    }
  }
  const cancel = () => running && running.abort();
  goBtn.addEventListener('click', go);
  cancelBtn.addEventListener('click', cancel);
  return { els: [goBtn, cancelBtn], cancel };
}

/**
 * The whole panel, closed until its button is tapped; null when photo
 * estimates are off on this device.
 * @param {LogState} state
 * @param {() => void} onSaved runs after an estimate is logged or undone, to redraw the rest of the screen
 */
export function estimatePanel(state, onSaved) {
  if (!estimateKey()) return null;
  const status = createStatusLine();
  const form = estimateForm();
  const result = h('div', { class: 'estimate-result', hidden: true });
  /** @type {(() => void) | null} */
  let refreshResult = null;
  const buttons = requestButtons(form, status, show);
  const body = h('div', { class: 'estimate-body', id: uid('estimate'), hidden: true }, form.els, buttons.els, status.el, result);
  const openBtn = h('button', { type: 'button', class: 'btn btn-secondary estimate-open', text: 'Estimate from a photo', 'aria-controls': body.id, 'aria-expanded': 'false', onClick: () => open(body.hidden) });

  /** @param {boolean} on */
  function open(on) {
    if (!on) buttons.cancel();
    body.hidden = !on;
    openBtn.setAttribute('aria-expanded', on ? 'true' : 'false');
  }
  /** @param {Estimate | null} estimate */
  function show(estimate) {
    refreshResult = null;
    result.hidden = !estimate;
    result.replaceChildren();
    if (!estimate) return;
    const log = logButtons(state, estimate, { onSaved, done, status });
    refreshResult = log.refresh;
    result.append(...[...estimateResult(estimate), ...log.els].filter((el) => el !== null));
    const title = result.querySelector('h3');
    if (title) title.focus();
    announce(`Estimate ready: about ${core.formatCalories(estimate.total)}.`);
  }
  function done() {
    show(null);
    form.clear();
    open(false);
    openBtn.focus();
  }
  const refresh = () => refreshResult && refreshResult();
  return { el: h('div', { class: 'estimate-panel', 'data-estimate': '' }, openBtn, body), refresh };
}
