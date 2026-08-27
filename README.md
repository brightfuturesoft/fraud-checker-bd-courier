# @brightfutures0/fraud-checker-bd-courier

Check customer fraud/delivery statistics across Bangladeshi couriers — **Steadfast, Pathao, Paperfly, Carrybee, RedX** — from Node.js.

Node port of the PHP [`azmolla/fraud-checker-bd-courier`](https://github.com/azmolla/fraud-checker-bd-courier) Laravel package.

## Install

```bash
npm install @brightfutures0/fraud-checker-bd-courier
```

Requires Node.js >= 18.14. ESM only.

## Usage

Every courier exports the same interface: `getDeliveryStats(phone)` → `{ success, cancel, total, success_ratio }`.

```js
import { steadfast, pathao, paperfly, carrybee, redx, checkAll } from '@brightfutures0/fraud-checker-bd-courier';

// Single provider
const stats = await steadfast('01712345678');
// => { success: 12, cancel: 1, total: 13, success_ratio: 92.31 }

// Error case (never throws — returns an error payload)
// => { error: 'Failed to fetch fraud data from Steadfast', status: 302 }

// All configured providers in parallel (skips providers without credentials)
const results = await checkAll('01712345678');
// => {
//   steadfast: { success: 12, ... },
//   pathao:    { skipped: 'credentials not configured' },
//   ...
// }
```

Set credentials via environment variables (or your own config) before calling:

| Provider   | Variables                                  |
| ---------- | ------------------------------------------ |
| Steadfast  | `STEADFAST_USER`, `STEADFAST_PASSWORD`     |
| Pathao     | `PATHAO_USER`, `PATHAO_PASSWORD`           |
| Paperfly   | `PAPERFLY_USER`, `PAPERFLY_PASSWORD`       |
| Carrybee   | `CARRYBEE_PHONE`, `CARRYBEE_PASSWORD`      |
| RedX       | `REDX_PHONE`, `REDX_PASSWORD`              |

Phone numbers are accepted as `01XXXXXXXXX`, `8801XXXXXXXXX`, or `+8801XXXXXXXXX` and normalized automatically.

## REST API server (optional)

The package also ships a ready-made Express server.

```bash
cp .env.example .env   # fill in credentials, PORT
npm start
```

### Endpoints

| Endpoint                          | Description                          |
| --------------------------------- | ------------------------------------ |
| `GET /health`                     | Liveness check                       |
| `GET /api/fraud-check/:phone`     | All configured providers in parallel |
| `GET /api/steadfast/fraud-check/:phone` | Steadfast only                 |
| `GET /api/pathao/fraud-check/:phone`    | Pathao only                    |
| `GET /api/paperfly/fraud-check/:phone`  | Paperfly only                  |
| `GET /api/carrybee/fraud-check/:phone`  | Carrybee only                  |
| `GET /api/redx/fraud-check/:phone`      | RedX only                      |

Example:

```bash
curl http://localhost:3000/api/fraud-check/01712345678
```

```json
{
  "phone": "01712345678",
  "results": {
    "steadfast": { "success": 12, "cancel": 1, "total": 13, "success_ratio": 92.31 },
    "pathao": { "skipped": "credentials not configured" }
  }
}
```

Error responses: `400` invalid phone number, `502` upstream courier failure.

## How each provider works

### Steadfast (web scraping — no public API)

1. Fetches the login page, extracts the CSRF `_token` and session cookies
2. Posts credentials to `/login`
3. Calls `/user/frauds/check/{phone}` and computes stats
4. Gracefully logs out (best-effort)

### Pathao (official API)

1. `POST /api/v1/login` with username/password → bearer token
2. `POST /api/v1/user/success` with the phone number
3. `cancel = total - success` (floored at 0)

### Paperfly (Merchant Reactor API)

1. `POST /authentication/login_using_password.php` → token, cached in memory for 55 minutes
2. `POST /smart-check/list.php` (Bearer token) searching the phone number
3. Categorizes record statuses: delivered/success → success; return/cancel/fail → cancel
4. `total` from `totalRecords`; ratio computed from parsed records only

### Carrybee (NextAuth merchant portal)

1. `GET /api/auth/csrf` → CSRF token (cookies maintained across the flow)
2. `POST /api/auth/callback/login` (form data: `+88`-prefixed phone, password, CSRF token)
3. `GET /api/auth/session` → `accessToken` + `businessId`, cached for 55 minutes
4. `GET api-merchant.carrybee.com/.../fraud-check/{phone}` with Bearer token
5. On `401`, the cached token is invalidated so the next request re-authenticates

### RedX (merchant API with token cache)

1. `POST api.redx.com.bd/v4/auth/login` with `88`-prefixed phone → token, cached for 50 minutes
2. `GET .../customer-success-return-rate?phoneNumber=88…` with Bearer token
3. On `401`, the cached token is invalidated so the next request re-authenticates

## Development

```bash
npm test        # unit tests (validators, cache)
npm run dev     # API server with auto-reload
```

## Notes

- Tokens/sessions are cached in memory; the cache resets on process restart.
- These services use unofficial merchant endpoints and may break if the couriers change their APIs.

## License

[MIT](LICENSE)
