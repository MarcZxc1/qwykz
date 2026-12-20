# Managed provider onboarding and runtime checks

## Goal

Close the known credential onboarding and starter runtime gaps in the verification ledger.

## Contract

- Neon accepts optional `--neon-db-url` and `--neon-direct-url` (or `QWYKZ_NEON_DB_URL` and `QWYKZ_NEON_DIRECT_URL`). The custom interactive flow offers masked inputs. Both URLs must be PostgreSQL URLs. When a database URL is supplied without a direct URL, derive the direct Neon hostname by removing its `-pooler` suffix.
- Upstash accepts optional `--upstash-url` and `--upstash-token` (or `QWYKZ_UPSTASH_URL` and `QWYKZ_UPSTASH_TOKEN`) for Node APIs and Next.js; the REST URL must use HTTPS. Laravel uses `--upstash-redis-url` (or `QWYKZ_UPSTASH_REDIS_URL`) for a TLS Redis connection. The custom interactive flow offers the corresponding inputs. Omitted credentials retain placeholders.
- Next.js managed-auth dashboards send the session bearer token to `/api/me`. The server verifies it with the selected provider, returns the authenticated subject on success and `401` for missing or invalid credentials. The dashboard reports successful authentication only after the protected endpoint succeeds.
- When caching is selected, FastAPI, Fiber, Laravel and Next.js expose `/api/cache` (GET). It writes a short-lived isolated test key, reads it back and returns `{"status":"ok"}` or `503` on failure. The existing health endpoint remains available independently.

## Security and invariants

Provider secrets are kept in the generated `.env`, masked in prompts and dry-run output, and excluded from plan options, manifest contents and context files. Generated `.gitignore` rules exclude credential files independently of CI settings. The cache probe uses a random key with a short TTL and returns no credentials or cache contents. Managed identity validation fails closed.

## Matrix scope

Credential onboarding follows the existing capability matrix. Next.js supports managed admin provisioning and the existing Admin API and UI with Supabase or Clerk. Managed admin access uses the verified provider subject and the persisted database role. A valid subject without an ADMIN row returns 403. Managed user creation requires the provider user ID. Browser and provider verification require actual supported credentials and services.

- Local React and Vue dashboards accept either a string token or a nested `token.access_token` returned by FastAPI.

## Acceptance criteria

- Generated Node/Next.js projects contain the supplied Neon and Upstash values only in `.env`, with valid direct URLs and Redis configuration; invalid URLs fail before publishing.
- A generated managed Next.js dashboard calls the protected API with the token and both provider variants build, including `--admin`.
- Redis-enabled starter projects include the probe; no-cache projects do not. The runtime smoke verifies the cache probe where supported.
- Record the exact verification level, command results and any remaining live-provider or browser coverage gaps in the ledger.
