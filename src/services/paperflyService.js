import { checkBdMobile, enforceConfig } from '../validators/courierDataValidator.js';
import { cacheRemember } from '../helpers/cache.js';

const BASE_URL = 'https://go-app.paperfly.com.bd/merchant/api/react';

const TOKEN_CACHE_KEY = 'fraud_checker_paperfly_token';
const TOKEN_TTL_SECONDS = 3300; // 55 minutes — Paperfly tokens may expire

/**
 * Get the authentication token, either from cache or by logging in.
 *
 * @returns {Promise<string>}
 * @throws {Error} if the login fails or no token is returned
 */
async function getToken() {
  return cacheRemember(TOKEN_CACHE_KEY, TOKEN_TTL_SECONDS, async () => {
    const response = await fetch(`${BASE_URL}/authentication/login_using_password.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        username: process.env.PAPERFLY_USER,
        password: process.env.PAPERFLY_PASSWORD,
      }),
    });

    const body = await response.text();
    let json = null;
    try {
      json = JSON.parse(body);
    } catch {
      // non-JSON response
    }

    if (!response.ok || !json?.token) {
      throw new Error(`Paperfly Login Failed: ${body}`);
    }

    return json.token;
  });
}

/**
 * Fetch delivery statistics from Paperfly for the given phone number.
 *
 * @param {string} phoneNumber Bangladeshi mobile number to check.
 * @returns {Promise<{success: number, cancel: number, total: number, success_ratio: number} |
 *                   {error: string, status?: number, message?: string}>}
 */
export async function getDeliveryStats(phoneNumber) {
  try {
    const phone = checkBdMobile(phoneNumber);

    const token = await getToken();

    // Perform the Smart Check search
    const response = await fetch(`${BASE_URL}/smart-check/list.php`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/plain, */*',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        search_text: phone,
        limit: 50,
        page: 1,
      }),
    });

    if (!response.ok) {
      return {
        error: 'Failed to fetch fraud data from Paperfly',
        status: response.status,
      };
    }

    const data = await response.json();

    // Total records tells us how many associated history items exist
    const total = Number.parseInt(data.totalRecords ?? 0, 10);
    const records = data.records ?? [];

    let success = 0;
    let cancel = 0;

    // Derive success/cancel from records when status information is available
    if (Array.isArray(records) && records.length > 0) {
      for (const record of records) {
        const status = String(record.status ?? '').toLowerCase();
        if (status.includes('delivered') || status.includes('success')) {
          success++;
        } else if (
          status.includes('return') ||
          status.includes('cancel') ||
          status.includes('fail')
        ) {
          cancel++;
        }
      }
    }

    // If exact statuses aren't present in Paperfly's records, we report the
    // total deliveries but leave success/cancel at 0 rather than skewing the ratio
    let successRatio = 0;
    if (success + cancel > 0) {
      const totalParsed = success + cancel;
      successRatio = Math.round((success / totalParsed) * 100 * 100) / 100;
    }

    return {
      success,
      cancel,
      total,
      success_ratio: successRatio,
    };
  } catch (error) {
    return {
      error: 'An error occurred while processing Paperfly request',
      message: error.message,
    };
  }
}

/**
 * Validate configuration on module use (ported from the constructor).
 */
export function assertPaperflyConfig() {
  enforceConfig(['PAPERFLY_USER', 'PAPERFLY_PASSWORD']);
}
