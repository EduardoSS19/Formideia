# Hybrid media experiment (#231)

Candidate only. No live upload settings, ingress limits, storage credentials, publication, worker or database behavior changed.

Run `python manage.py benchmark_midia_hibrida --repeats 2` in a disposable container on synthetic data. Compare current compact generation with initial thumbnail WebP + existing compatible web rendition and deferred modern WebP variants. The combined variants must exactly match the existing compact output, including original bytes, dimensions, format, ICC and alpha policy. The deferred stage re-decodes the original; it is not automatically cheaper if all sizes are requested. Measure initial latency, total CPU, bytes, then memory under the worker cgroup and end-to-end R2 timings.

Next gates: private direct multipart intake with authorization, quota and hash checks; bounded idempotent rendition jobs keyed by source/recipe/size/version; authenticated private previews; public snapshots and publication authorization, no original access; fixed widths and cache; separate large-image RSS/60–100 MiB benchmarks. No real account data, production or activation until approved. The experiment is not an integrated on-demand delivery implementation.
