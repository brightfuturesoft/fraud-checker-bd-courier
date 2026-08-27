import { checkBdMobile, enforceConfig } from '../validators/courierDataValidator.js';
import { cacheGet, cachePut, cacheForget } from '../helpers/cache.js';

const MERCHANT_URL = 'https://merchant.carrybee.com';
const API_URL = 'https://api-merchant.carrybee.com';

const TOKEN_CACHE_KEY = 'carrybee_access_token';
const TOKEN_TTL_SECONDS = 55 * 60; // 55 minutes

const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) width/1920 height/1080',
  Accept: 'application/json',
};

/**
 * Parse Set-Cookie headers from a fetch response into a plain object.
 *
 * @param {Response} response
 * @returns {Record<string, string>}
 */
function parseCookies(response) {
  const cookies = {};

  const rawCookies =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [response.headers.get('set-cookie')].filter(Boolean);

  for (const cookie of rawCookies) {
    const pair = cookie.split(';')[0];
    const idx = pair.indexOf('=');
    if (idx > 0) {
      cookies[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
    }
  }

  return cookies;
}

/**
 * Serialize a cookie object into a Cookie header value.
 *
 * @param {Record<string, string>} cookies
 * @returns {string}
 */
function cookieHeader(cookies) {
  return Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
}

/**
 * Safely parse a JSON body, returning null for non-JSON responses.
 *
 * @param {Response} response
 * @returns {Promise<any>}
 */
async function safeJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/**
 * Retrieve a valid Carrybee access token from the cache or authenticate
 * via the NextAuth flow (CSRF → callback login → session).
 *
 * @returns {Promise<{accessToken: string, businessId: any} | null>} null on failure.
 */
async function getAccessTokenAndBusinessId() {
  // Use cached token if available
  const tokenData = cacheGet(TOKEN_CACHE_KEY);
  if (tokenData && tokenData.accessToken && tokenData.businessId) {
    return tokenData;
  }

  let cookies = {};

  // Step 1: Get CSRF Token
  const csrfResponse = await fetch(`${MERCHANT_URL}/api/auth/csrf`, {
    redirect: 'manual',
    headers: { ...BROWSER_HEADERS, Referer: `${MERCHANT_URL}/login` },
  });
  const csrfJson = await safeJson(csrfResponse);
  cookies = { ...cookies, ...parseCookies(csrfResponse) };

  if (!csrfResponse.ok || !csrfJson?.csrfToken) {
    return null;
  }

  const csrfToken = csrfJson.csrfToken;

  // Step 2: Callback Login (NextAuth expects form data)
  // Ensure the +88 country prefix on the login phone number
  const loginPhone = `+88${String(process.env.CARRYBEE_PHONE).replace(/^[+8]+/, '')}`;

  const loginResponse = await fetch(`${MERCHANT_URL}/api/auth/callback/login?`, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      ...BROWSER_HEADERS,
      Referer: `${MERCHANT_URL}/login`,
      'Content-Type': 'application/x-www-form-urlencoded',
      Cookie: cookieHeader(cookies),
    },
    body: new URLSearchParams({
      phone: loginPhone,
      password: process.env.CARRYBEE_PASSWORD,
      csrfToken,
      callbackUrl: `${MERCHANT_URL}/login`,
    }),
  });
  cookies = { ...cookies, ...parseCookies(loginResponse) };

  if (!(loginResponse.ok || [301, 302, 303, 307, 308].includes(loginResponse.status))) {
    return null;
  }

  // Step 3: Get Session
  const sessionResponse = await fetch(`${MERCHANT_URL}/api/auth/session`, {
    redirect: 'manual',
    headers: { ...BROWSER_HEADERS, Referer: `${MERCHANT_URL}/login` },
  });

  if (!sessionResponse.ok) {
    return null;
  }

  const session = await safeJson(sessionResponse);
  if (!session?.accessToken) {
    return null;
  }

  const accessToken = session.accessToken;
  const businessId = session.user?.selectedBusinessId;

  if (!businessId) {
    return null;
  }

  const freshTokenData = { accessToken, businessId };
  cachePut(TOKEN_CACHE_KEY, freshTokenData, TOKEN_TTL_SECONDS);

  return freshTokenData;
}

/**
 * PHP empty() equivalent for the values JSON can produce.
 *
 * @param {any} value
 * @returns {boolean}
 */
function phpEmpty(value) {
  return value == null || value === '' || value === 0 || value === '0' || value === false;
}

/**
 * Fetch delivery statistics from Carrybee for the given phone number.
 *
 * @param {string} phoneNumber Bangladeshi mobile number to check.
 * @returns {Promise<{success: number, cancel: number, total: number, success_ratio: number} |
 *                   {error: string, status?: number, message?: string}>}
 */
export async function getDeliveryStats(phoneNumber) {
  try {
    checkBdMobile(phoneNumber);

    const authData = await getAccessTokenAndBusinessId();

    if (!authData) {
      return { error: 'Login failed or unable to get access token from Carrybee' };
    }

    const { accessToken, businessId } = authData;

    // Format phone to 01xxxxxxxxx for the fraud-check URL
    let cleanPhone = phoneNumber.replace(/^(?:\+?88)?(01[3-9]\d{8})$/, '$1');

    if (!cleanPhone || cleanPhone.length !== 11) {
      // Fallback to original if regex failed
      cleanPhone = phoneNumber;
    }

    const response = await fetch(
      `${API_URL}/api/v2/businesses/${businessId}/fraud-check/${encodeURIComponent(cleanPhone)}`,
      {
        redirect: 'manual',
        headers: {
          'User-Agent': BROWSER_HEADERS['User-Agent'],
          Accept: 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    const payload = await safeJson(response);

    if (response.ok && phpEmpty(payload?.error)) {
      const data = payload?.data ?? {};

      // Carrybee JSON response gives:
      // "total_order": 0, "cancelled_order": 0, "success_rate": 0
      const total = Number.parseInt(data.total_order ?? 0, 10);
      const cancel = Number.parseInt(data.cancelled_order ?? 0, 10);
      const success = Math.max(0, total - cancel);
      let successRatio = Number.parseFloat(data.success_rate ?? 0);

      if (total > 0 && phpEmpty(data.success_rate)) {
        successRatio = Math.round((success / total) * 100 * 100) / 100;
      }

      return {
        success,
        cancel,
        total,
        success_ratio: successRatio,
      };
    }

    if (response.status === 401) {
      cacheForget(TOKEN_CACHE_KEY);
      return {
        error: 'Access token expired or invalid for Carrybee. Please retry.',
        status: 401,
      };
    }

    return {
      success: 0,
      cancel: 0,
      total: 0,
      success_ratio: 0,
      error: 'Failed to fetch from Carrybee',
      status: response.status,
    };
  } catch (error) {
    return {
      error: 'An error occurred while processing Carrybee request',
      message: error.message,
    };
  }
}

/**
 * Validate configuration on module use (ported from the constructor).
 */
export function assertCarrybeeConfig() {
  enforceConfig(['CARRYBEE_PHONE', 'CARRYBEE_PASSWORD']);
}
