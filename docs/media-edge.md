# Public delivery / edge telemetry (prototype, disabled)

The Worker only serves explicitly published renditions from a separate R2
bucket. Never bind the private bucket. Keep both buckets' direct public URLs
disabled; the Worker is the public entrypoint. The publication writer does
not exist yet; it must validate ownership, content hash, current publication
authorization and put only verified renditions into this dedicated bucket.
Do not manually copy private originals or drafts.

Keys are accounts/{account}/sites/{site}/{bundle}/{width}x{height}-{sha256}.{ext}.
Trusted publication metadata: visibility=published, account_id, site_id,
sha256. The Worker rejects private paths, mismatches, unapproved formats and
arbitrary query parameters. Metadata is checked on origin reads; a validated
cached public representation may remain for up to 60 seconds after removal.
Browser copies cannot be recalled. Before launch implement and verify
unpublish/purge, writer authorization and reconciliation; no secrets or
private material may ever enter this bucket.

Use an explicit custom domain in staging; Cache API does not operate on
workers.dev. Do not configure a cache in front of the handler that bypasses
telemetry. Client cache uses a short TTL, so browser-local cache hits are not
network deliveries. HEAD counts as a request with zero offered bytes. Range
and conditional requests currently return the whole representation, never
pretend to be 206/304. No CMS/preview delivery is enabled in this Worker.

## Analytics

One WAE point per successfully served public response, including Cache API hits:
index1 site ID; blob1 account, blob2 site, blob3 public, blob4 offered_v1;
double1 payload bytes offered, double2 response count, double3 cache hit,
double4 R2 read on successful miss. Failed requests and failed R2 reads
are not included; this is NOT a provider billing meter. No IP, cookie,
URL, original filename or user identity is recorded in the analytics point.

Example SQL (fixed trusted dataset and closed UTC day; query using an
operator credential, not from the browser):

    SELECT blob1 AS account_id, blob2 AS site_id,
           SUM(double1 * _sample_interval) AS bytes_delivered,
           SUM(double2 * _sample_interval) AS requests,
           SUM(double3 * _sample_interval) AS cache_hits,
           SUM(double4 * _sample_interval) AS successful_r2_reads
    FROM studio_media_example
    WHERE timestamp >= toDateTime('2026-12-01 00:00:00')
      AND timestamp < toDateTime('2026-12-02 00:00:00')
      AND blob3 = 'public' AND blob4 = 'offered_v1'
    GROUP BY blob1, blob2

Always mark import quality=estimated: payload bytes offered do not prove
receipt, and Analytics Engine may sample. Check UTC timezone, complete-day
coverage, delays, errors and query limits before importing. No row does
not prove zero traffic. Export adapter and automated ingestion are pending;
do not import partially covered days. R2 operation totals and cost accounting
require separate reconciliation. Validate real Cloudflare quotas/pricing,
cache behaviour, publication revocation, WAF/rate limiting and deployment
before switching traffic. Do not enable this example in production.

References:
- https://developers.cloudflare.com/r2/examples/cache-api/
- https://developers.cloudflare.com/analytics/analytics-engine/sampling/
- https://developers.cloudflare.com/workers/examples/analytics-engine/
