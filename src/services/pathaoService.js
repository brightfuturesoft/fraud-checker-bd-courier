import { checkBdMobile, enforceConfig } from '../validators/courierDataValidator.js';

const BASE_URL = 'https://merchant.pathao.com';

/**
 * Fetch delivery statistics from Pathao for the given phone number.
 *
 * Authenticates against the Pathao merchant API to obtain an access token,
 * then queries the customer success endpoint for the given phone number.
 *
 * @param {string} phoneNumber Bangladeshi mobile number to check.
 * @returns {Promise<{success: number, cancel: number, total: number, success_ratio: number} |
 *                   {error: string, status?: number, message?: string}>}
 */
export async function getDeliveryStats(phoneNumber) {
  try {
    const phone = checkBdMobile(phoneNumber);

    // Step 1: Authenticate
    const loginResponse = await fetch(`${BASE_URL}/api/v1/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        username: process.env.PATHAO_USER,
        password: process.env.PATHAO_PASSWORD,
      }),
    });

    if (!loginResponse.ok) {
      return {
        error: 'Failed to authenticate with Pathao',
        status: loginResponse.status,
      };
    }

    const data = await loginResponse.json();
    const accessToken = (data.access_token ?? '').trim();

    if (!accessToken) {
      return { error: 'No access token received from Pathao' };
    }

    // Step 2: Fetch customer delivery stats
    const statsResponse = await fetch(`${BASE_URL}/api/v1/user/success`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ phone }),
    });

    if (!statsResponse.ok) {
      return {
        error: 'Failed to retrieve customer data from Pathao',
        status: statsResponse.status,
      };
    }

    const object = await statsResponse.json();

    const success = Number.parseInt(object.data?.customer?.successful_delivery ?? 0, 10);
    const total = Number.parseInt(object.data?.customer?.total_delivery ?? 0, 10);
    const cancel = Math.max(0, total - success);
    const successRatio = total > 0 ? Math.round((success / total) * 100 * 100) / 100 : 0;

    return {
      success,
      cancel,
      total,
      success_ratio: successRatio,
    };
  } catch (error) {
    return {
      error: 'An error occurred while processing Pathao request',
      message: error.message,
    };
  }
}

/**
 * Validate configuration on module use (ported from the constructor).
 */
export function assertPathaoConfig() {
  enforceConfig(['PATHAO_USER', 'PATHAO_PASSWORD']);
}
