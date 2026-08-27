/**
 * fraud-checker-bd-courier
 *
 * Check customer fraud/delivery statistics across Bangladeshi couriers
 * (Steadfast, Pathao, Paperfly, Carrybee, RedX).
 *
 * Node port of the PHP `azmolla/fraud-checker-bd-courier` Laravel package.
 */

export { getDeliveryStats as steadfast, assertSteadfastConfig } from './services/steadfastService.js';
export { getDeliveryStats as pathao, assertPathaoConfig } from './services/pathaoService.js';
export { getDeliveryStats as paperfly, assertPaperflyConfig } from './services/paperflyService.js';
export { getDeliveryStats as carrybee, assertCarrybeeConfig } from './services/carrybeeService.js';
export { getDeliveryStats as redx, assertRedxConfig } from './services/redxService.js';

export { checkBdMobile, enforceConfig } from './validators/courierDataValidator.js';
export { cacheRemember, cacheGet, cachePut, cacheForget, cacheFlush } from './helpers/cache.js';

/**
 * Check whether all given environment variables are set.
 *
 * @param {string[]} keys
 * @returns {boolean}
 */
const isConfigured = (keys) => keys.every((key) => process.env[key] && process.env[key].trim() !== '');

const PROVIDERS = {
  steadfast: ['STEADFAST_USER', 'STEADFAST_PASSWORD'],
  pathao: ['PATHAO_USER', 'PATHAO_PASSWORD'],
  paperfly: ['PAPERFLY_USER', 'PAPERFLY_PASSWORD'],
  carrybee: ['CARRYBEE_PHONE', 'CARRYBEE_PASSWORD'],
  redx: ['REDX_PHONE', 'REDX_PASSWORD'],
};

// Late-bind service functions to avoid circular import issues in future refactors
const services = {
  steadfast: () => import('./services/steadfastService.js').then((m) => m.getDeliveryStats),
  pathao: () => import('./services/pathaoService.js').then((m) => m.getDeliveryStats),
  paperfly: () => import('./services/paperflyService.js').then((m) => m.getDeliveryStats),
  carrybee: () => import('./services/carrybeeService.js').then((m) => m.getDeliveryStats),
  redx: () => import('./services/redxService.js').then((m) => m.getDeliveryStats),
};

/**
 * Check a phone number against every courier whose credentials are configured.
 * Providers without credentials are skipped.
 *
 * @param {string} phone Bangladeshi mobile number.
 * @param {{only?: string[]}} [options] Restrict to specific providers.
 * @returns {Promise<Record<string, object>>} provider name → stats or error payload
 */
export async function checkAll(phone, options = {}) {
  const selected = options.only ?? Object.keys(PROVIDERS);
  const tasks = {};

  for (const name of selected) {
    const envKeys = PROVIDERS[name];
    if (!envKeys) {
      tasks[name] = { error: `Unknown provider: ${name}` };
      continue;
    }

    if (!isConfigured(envKeys)) {
      tasks[name] = { skipped: 'credentials not configured' };
      continue;
    }

    tasks[name] = services[name]().then((fn) => fn(phone));
  }

  return Promise.all(
    Object.entries(tasks).map(async ([name, value]) => [name, await value]),
  ).then(Object.fromEntries);
}
