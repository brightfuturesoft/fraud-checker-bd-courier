import { checkBdMobile, enforceConfig } from '../validators/courierDataValidator.js';

const BASE_URL = 'https://steadfast.com.bd';

/**
 * Extract cookies from a fetch response into a plain object.
 *
 * @param {Response} response
 * @returns {Record<string, string>}
 */
function parseCookies(response) {
  const cookies = {};

  // Headers#getSetCookie() is available in Node 18.14+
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
 * Check whether a fetch response status is a redirect.
 *
 * @param {number} status
 * @returns {boolean}
 */
function isRedirect(status) {
  return [301, 302, 303, 307, 308].includes(status);
}

/**
 * Fetch delivery statistics from Steadfast for the given phone number.
 *
 * Handles the full login flow: extracts CSRF tokens, manages cookies,
 * fetches the fraud data, and then gracefully logs out.
 *
 * @param {string} phoneNumber Bangladeshi mobile number to check.
 * @returns {Promise<{success: number, cancel: number, total: number, success_ratio: number} |
 *                   {error: string, status?: number, message?: string}>}
 */
export async function getDeliveryStats(phoneNumber) {
  let cookies = {};

  try {
    // Step 1: Fetch login page
    const loginPageResponse = await fetch(`${BASE_URL}/login`, {
      redirect: 'manual',
    });
    const html = await loginPageResponse.text();

    // Extract CSRF token
    const tokenMatch = html.match(/<input type="hidden" name="_token" value="(.*?)"/);
    if (!tokenMatch) {
      return { error: 'CSRF token not found for Steadfast login' };
    }

    cookies = parseCookies(loginPageResponse);

    // Step 2: Log in
    const loginResponse = await fetch(`${BASE_URL}/login`, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Cookie: cookieHeader(cookies),
      },
      body: new URLSearchParams({
        _token: tokenMatch[1],
        email: process.env.STEADFAST_USER,
        password: process.env.STEADFAST_PASSWORD,
      }),
    });

    if (!(loginResponse.ok || isRedirect(loginResponse.status))) {
      return { error: 'Login to Steadfast failed', status: loginResponse.status };
    }

    // Rebuild cookies after login
    cookies = { ...cookies, ...parseCookies(loginResponse) };

    // Step 3: Access fraud data
    const phone = checkBdMobile(phoneNumber);
    const fraudResponse = await fetch(
      `${BASE_URL}/user/frauds/check/${encodeURIComponent(phone)}`,
      {
        redirect: 'manual',
        headers: {
          Cookie: cookieHeader(cookies),
          Accept: 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
      },
    );

    if (!fraudResponse.ok) {
      return {
        error: 'Failed to fetch fraud data from Steadfast',
        status: fraudResponse.status,
      };
    }

    const stats = await fraudResponse.json();

    const success = Number.parseInt(stats.total_delivered ?? 0, 10);
    const cancel = Number.parseInt(stats.total_cancelled ?? 0, 10);
    const total = success + cancel;
    const successRatio = total > 0 ? Math.round((success / total) * 100 * 100) / 100 : 0;

    const result = {
      success,
      cancel,
      total,
      success_ratio: successRatio,
    };

    // Step 4: Logout (best-effort, never fails the request)
    try {
      await logout(cookies);
    } catch {
      // ignore logout failures
    }

    return result;
  } catch (error) {
    return {
      error: 'An error occurred while processing Steadfast request',
      message: error.message,
    };
  }
}

/**
 * Gracefully log out of Steadfast using the session cookies.
 *
 * @param {Record<string, string>} cookies
 */
async function logout(cookies) {
  const logoutPageResponse = await fetch(`${BASE_URL}/user/frauds/check`, {
    redirect: 'manual',
    headers: { Cookie: cookieHeader(cookies) },
  });

  if (!logoutPageResponse.ok) {
    return;
  }

  const html = await logoutPageResponse.text();
  const csrfMatch = html.match(/<meta name="csrf-token" content="(.*?)"/);
  if (!csrfMatch) {
    return;
  }

  await fetch(`${BASE_URL}/logout`, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Cookie: cookieHeader(cookies),
    },
    body: new URLSearchParams({ _token: csrfMatch[1] }),
  });
}

/**
 * Validate configuration on module use (ported from the constructor).
 */
export function assertSteadfastConfig() {
  enforceConfig(['STEADFAST_USER', 'STEADFAST_PASSWORD']);
}
