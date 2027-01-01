// Photo estimates, the part that leaves the device: the saved key, and the
// only two requests the app ever makes to another company, both to
// Anthropic and both only for someone who saved a key (see core/estimate.js).

import { core, prefs } from './dom.js';

const KEY = 'estimateKey';
const AGREED = 'estimateAgreed';
const TIMEOUT_MS = 120000;
const CHECK_TIMEOUT_MS = 15000;

/** The saved key, or null: photo estimates are off. */
export const estimateKey = () => prefs.get(KEY, null);

/** @param {string} key @returns {boolean} false when this browser wouldn't keep it */
export function saveEstimateKey(key) {
  prefs.set(KEY, key);
  return estimateKey() === key;
}

/** Turns photo estimates off and forgets that the notice was agreed to. */
export function removeEstimateKey() {
  prefs.remove(KEY);
  prefs.remove(AGREED);
}

export const hasAgreed = () => prefs.get(AGREED, null) !== null;
export const rememberAgreed = () => prefs.set(AGREED, new Date().toISOString());

/** A request stopped with Cancel, which needs no message. */
export class Cancelled extends Error {}

/** Anthropic answered with an error; `status` is its HTTP status. */
export class RefusedError extends core.AppError {
  /** @param {number} status */
  constructor(status) {
    super(core.estimateFailure(status));
    this.name = `AnthropicHttp${status}`;
    this.status = status;
  }
}

/**
 * @param {string} path
 * @param {RequestInit & { headers: Record<string, string> }} init
 * @param {number} timeoutMs
 * @param {AbortSignal} [cancel]
 * @returns {Promise<unknown>} the JSON answer
 */
async function request(path, init, timeoutMs, cancel) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, timeoutMs);
  if (cancel) cancel.addEventListener('abort', abort);
  try {
    const response = await fetch(`${core.ESTIMATE_API}${path}`, { ...init, signal: controller.signal, cache: 'no-store', credentials: 'omit' });
    if (!response.ok) throw new RefusedError(response.status);
    return await response.json();
  } catch (err) {
    if (cancel && cancel.aborted) throw new Cancelled();
    if (err instanceof core.AppError) throw err;
    if (controller.signal.aborted) throw new core.AppError('That took too long, so it was stopped. Please try again.', { cause: err });
    // Being offline isn't a fault in the app, so it isn't noted as a problem.
    throw new core.InputError('Couldn’t reach Anthropic. Estimates need an internet connection: check it and try again.', { cause: err });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Asks Anthropic whether the key works and may use the model. Costs nothing.
 * @param {string} key
 */
export const checkEstimateKey = (key) => request(`/models/${core.ESTIMATE_MODEL}`, { headers: core.estimateHeaders(key) }, CHECK_TIMEOUT_MS);

/**
 * @param {string} key
 * @param {Blob | null} photo a JPEG
 * @param {import('../core/estimate.js').EstimateDetails} details
 * @param {AbortSignal} cancel
 */
export async function fetchEstimate(key, photo, details, cancel) {
  const body = core.estimateRequest(photo ? await core.blobToBase64(photo) : null, details);
  const headers = { ...core.estimateHeaders(key), 'content-type': 'application/json' };
  return core.readEstimate(await request('/messages', { method: 'POST', headers, body: JSON.stringify(body) }, TIMEOUT_MS, cancel));
}
