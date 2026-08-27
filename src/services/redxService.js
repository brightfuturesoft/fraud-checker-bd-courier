import { checkBdMobile, enforceConfig } from '../validators/courierDataValidator.js';
import { cacheGet, cachePut, cacheForget } from '../helpers/cache.js';

const TOKEN_CACHE_KEY = 'redx_access_token';
const TOKEN_TTL_SECONDS = 50 * 60; // 50 minutes — avoid hitting login rate limits

const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
  Accept: 'application/json, text/plain, */*',
};

/**
 * Retrieve a valid RedX access token from the cache or authenticate to get a new one.
 *
 * @returns {Promise<string|null>} The access token, or null on failure.
 */
async function getAccessToken() {
  // Use cached token if available
  const cachedToken = cacheGet(TOKEN_CACHE_KEY);
  if (cachedToken) {
    return cachedToken;
  }

  // Request new token from RedX
  const response = await fetch('https://api.redx.com.bd/v4/auth/login', {
    method: 'POST',
    headers: { ...BROWSER_HEADERS, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      phone: `88${process.env.REDX_PHONE}`,
      password: process.env.REDX_PASSWORD,
    }),
  });

  if (!response.ok) {
    return null;
  }

  const data = await response.json();
  const token = data?.data?.accessToken;

  if (token) {
    cachePut(TOKEN_CACHE_KEY, token, TOKEN_TTL_SECONDS);
  }

  return token ?? null;
}

/**
 * Fetch delivery statistics from RedX for the given phone number.
 *
 * @param {string} queryPhone Bangladeshi mobile number to check.
 * @returns {Promise<{success: number, cancel: number, total: number, success_ratio: number} |
 *                   {error: string, status?: number, message?: string}>}
 */
export async function getDeliveryStats(queryPhone) {
  try {
    const phone = checkBdMobile(queryPhone);

    const accessToken = await getAccessToken();

    if (!accessToken) {
      return { error: 'Login failed or unable to get access token from Redx' };
    }

    const response = await fetch(
      `https://redx.com.bd/api/redx_se/admin/parcel/customer-success-return-rate?phoneNumber=${encodeURIComponent(`88${phone}`)}`,
      {
        redirect: 'manual',
        headers: {
          ...BROWSER_HEADERS,
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    if (response.ok) {
      const object = await response.json();

      const success = Number.parseInt(object.data?.deliveredParcels ?? 0, 10);
      const total = Number.parseInt(object.data?.totalParcels ?? 0, 10);
      const cancel = Math.max(0, total - success);
      const successRatio = total > 0 ? Math.round((success / total) * 100 * 100) / 100 : 0;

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
        error: 'Access token expired or invalid for Redx. Please retry.',
        status: 401,
      };
    }

    return {
      success: 0,
      cancel: 0,
      total: 0,
      success_ratio: 0,
      error: 'Threshold hit, wait a minute for Redx',
      status: response.status,
    };
  } catch (error) {
    return {
      error: 'An error occurred while processing Redx request',
      message: error.message,
    };
  }
}

/**
 * Validate configuration on module use (ported from the constructor).
 *
 * @throws {Error} if REDX_PHONE / REDX_PASSWORD are missing or the phone is invalid
 */
export function assertRedxConfig() {
  enforceConfig(['REDX_PHONE', 'REDX_PASSWORD']);
  // The PHP constructor also validates the configured login phone
  checkBdMobile(process.env.REDX_PHONE);
}
