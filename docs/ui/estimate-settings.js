// Turning photo estimates on and off. Nothing in the app mentions them until
// Settings, either the button at the top of the app or the title on its
// screen, is tapped several times, which shows the card below; it then stays
// for as long as a key is saved. Hiding it only keeps it out of the way: what it takes to use it is an Anthropic API key,
// which is never part of the app and is kept only on the device it's
// pasted into.

import { core, h, uid } from './dom.js';
import { failureText } from './problems.js';
import { confirmDialog, createFieldStatus } from './feedback.js';
import { RefusedError, checkEstimateKey, estimateKey, removeEstimateKey, saveEstimateKey } from './estimate-api.js';

const TAPS = 7;
const TAP_GAP_MS = 3000;

/** Shows the card on the Settings screen last built. @type {(() => void) | null} */
let unlock = null;
let taps = 0;
let lastTap = 0;

/**
 * Counts a tap on either one, including the one that opens Settings. Each
 * has its own listener: iPhones don't send taps on plain text, which the
 * title is, to a listener on the whole page.
 * @param {MouseEvent} e
 */
function countTap(e) {
  taps = e.timeStamp - lastTap > TAP_GAP_MS ? 1 : taps + 1;
  lastTap = e.timeStamp;
  if (taps < TAPS || !unlock) return;
  taps = 0;
  unlock();
}

document.querySelector('.settings-link')?.addEventListener('click', (e) => countTap(/** @type {MouseEvent} */ (e)));

/**
 * The box to paste a key into. The key is checked with Anthropic before it's
 * kept; when that can't be done (offline), it's kept and the line says so.
 * @param {(message: string) => void} onSaved
 */
function keyForm(onSaved) {
  const input = h('input', { type: 'password', id: uid('key'), autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', placeholder: 'sk-ant-…' });
  const status = createFieldStatus(input);
  const saveBtn = h('button', { type: 'button', class: 'btn btn-primary', text: 'Check and save key' });
  async function save() {
    if (saveBtn.disabled) return;
    const checked = core.validateEstimateKey(input.value);
    if (!checked.ok) {
      status.set('error', checked.error);
      input.focus();
      return;
    }
    saveBtn.disabled = true;
    status.set('pending', 'Checking the key…');
    let message = 'The key works. Log Meal now has Estimate from a photo.';
    try {
      await checkEstimateKey(checked.key);
    } catch (err) {
      if (err instanceof RefusedError && err.status < 429) {
        status.set('error', err.status === 401 ? 'Anthropic didn’t accept this key, so it wasn’t saved. Copy it again and paste the whole key.' : failureText('Check an estimate key', err));
        saveBtn.disabled = false;
        return;
      }
      message = 'Key saved, but it couldn’t be checked just now. Your first estimate will show whether it works.';
    }
    saveBtn.disabled = false;
    if (saveEstimateKey(checked.key)) onSaved(message);
    else status.set('error', 'This browser wouldn’t keep the key. Free up some space on the phone and try again.');
  }
  saveBtn.addEventListener('click', save);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') save();
  });
  return { els: [h('div', { class: 'field' }, h('label', { for: input.id, text: 'Anthropic API key' }), input, status.el), saveBtn], focus: () => input.focus() };
}

/** The "Photo estimates" card: the key box, or the saved key and Remove. */
function buildEstimateCard() {
  const body = h('div', null);
  const said = h('p', { class: 'field-status', role: 'status' });
  const form = keyForm((message) => draw(message));
  const removeBtn = h('button', { type: 'button', class: 'btn btn-danger-outline', text: 'Remove key…' });
  removeBtn.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Remove the key?',
      message: 'Photo estimates turn off on this device. Meals you’ve already logged stay as they are.',
      confirmLabel: 'Remove',
      danger: true,
    });
    if (!ok) return;
    removeEstimateKey();
    draw('Key removed. This card goes away when you leave Settings.');
  });
  /** @param {string} message */
  function draw(message) {
    const key = estimateKey();
    if (key) body.replaceChildren(h('p', { class: 'card-sub', text: `On. A key ending in ${key.slice(-4)} is saved on this device.` }), removeBtn);
    else body.replaceChildren(...form.els);
    said.classList.toggle('is-saved', message !== '');
    said.textContent = message;
  }
  draw('');
  const el = h(
    'section',
    { class: 'card', 'data-estimate-settings': '' },
    h('h3', { class: 'section-title', text: 'Photo estimates' }),
    h('p', {
      class: 'card-sub',
      text: 'For a meal whose calories you can’t look up: Log Meal sends a photo of it, and what you type about it, to Anthropic’s Claude AI, which estimates the calories. It needs an Anthropic API key, and Anthropic charges the key’s owner for each estimate, usually a few cents.',
    }),
    h('p', { class: 'card-sub', text: 'The key is saved only on this device and sent only to Anthropic. It isn’t in backups.' }),
    body,
    said
  );
  return { el, focus: form.focus };
}

/**
 * Settings' place for the card: empty, unless a key is saved or Settings is
 * tapped enough times.
 * @param {HTMLElement} title
 */
export function buildEstimateSettings(title) {
  const place = h('div', { class: 'estimate-place', hidden: true });
  const show = () => {
    if (!place.hidden) return null;
    const card = buildEstimateCard();
    place.append(card.el);
    place.hidden = false;
    return card;
  };
  if (estimateKey()) show();
  title.addEventListener('click', countTap);
  unlock = () => {
    const card = show();
    if (card) card.focus();
  };
  return place;
}
