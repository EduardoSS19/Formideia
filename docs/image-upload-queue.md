# Durable private image queue (foundation, disabled)

This is not connected to HTTP or the CMS yet. Do not enable the flag or start a worker on production.

- Original intake checks membership, bounded header, recipe, account quota, and at most six active jobs per account. A pending ledger row reserves 64 MiB (maximum accepted bundle), not just the original. One verified conditional PUT stores the original. A queued job is durable only after that write is confirmed.
- One PostgreSQL session-locked worker reads and validates that original, encodes the existing rendition policy, atomically exchanges the reservation for actual object sizes, and writes only derivatives. It publishes the private inventory as STORED in one transaction with the successful job. It does not publish the work.
- Failed/uncertain writes and interrupted jobs retain reservations for explicit reconciliation. Receiving jobs left by crashed HTTP processes also require reconciliation; do not automatically replay or free their quota.
- Scope remains account/site isolated. New account admission reserves worst-case bytes, which can temporarily reject uploads near the quota; future cleanup and finer reservations need a design and tests.
- Future integration must expose authenticated intake/status endpoints, queue all six originals before waiting for processing, allow editing while waiting, preserve draft attachment on reload, cap global active uploads, and add a worker-aware deploy/rollback topology with resource limits and health. Test worker restart, quota contention, membership revocation, media publication and 30 simulated accounts on staging.
- Future direct R2 browser uploads must have bounded signed checksum/length, short expiry, reserved capacity and cleanup for abandoned intents; validate the actual R2 behavior before enabling. Do not expose private originals or bucket credentials.
