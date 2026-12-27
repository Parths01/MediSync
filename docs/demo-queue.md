# Optional isolated synthetic queue
The existing in-process local job timers remain disabled by default. This optional topology uses Redis and BullMQ only for the two pre-existing fictional, local jobs `reminder_delivery` and `article_publication`. It is **not** production, medical delivery, background email/SMS/push, payment, or a general-purpose remote execution endpoint.

## Container rehearsal
From `rebuild`, generate a **new** owner-only demo environment using `bash docker/init-demo-env.sh` if it does not exist. The initializer never overwrites existing files and now generates a separate queue secret. If an existing private env is already in use, manually add a newly generated 64-hex-character `DEMO_QUEUE_REDIS_PASSWORD` without sharing its value. Never print or commit environment files. An exact compose configuration can be checked quietly:

```sh
docker compose --env-file docker/.env.demo -f docker-compose.demo.yaml -f docker-compose.queue.yaml config --quiet
docker compose --env-file docker/.env.demo -f docker-compose.demo.yaml -f docker-compose.queue.yaml up --build -d
docker compose --env-file docker/.env.demo -f docker-compose.demo.yaml -f docker-compose.queue.yaml ps
```

The optional override reuses the existing nonroot backend Dockerfile/runtime image for the separate worker entrypoint; no HTTP listener in worker. Redis is authenticated, private internal network only, no published host port. Redis uses owner-restricted tmpfs config (no password in command-line arguments), a dedicated AOF volume, 128 MiB maxmemory and noeviction; environment variables remain visible to an authorized Docker administrator. The queue service and API/worker share only the private queue network; MySQL retains the separate trusted-CA network configuration. The API never starts the in-process timers while queue mode is configured. Never attach an existing/live database or external Redis instance. Stop with the same compose files, using ordinary `down` (retains volumes). No automatic destructive cleanup.

## Loopback test
An explicitly disposable MySQL test schema and **fresh empty**, password-authenticated local Redis are required. The runner sets:

- `NODE_ENV=test`, `DB_NAME=medisync_rebuild_test`, synthetic flag enabled, exact local origin, loopback database and listener, DB pool at least four connections.
- `ENABLE_DEMO_QUEUE=true`, `DEMO_QUEUE_TOPOLOGY=loopback`, `DEMO_QUEUE_ROLE=worker`, `DEMO_QUEUE_REDIS_PORT`, `DEMO_QUEUE_REDIS_PASSWORD` (random 64 hex characters or owner-only `_FILE`).
- Both old timer flags, external provider and SMTP remain off. Private-container topology is development-only, exact service names and explicit acknowledgement, never accepted for production or test. Queue credentials are never accepted from HTTP or jobs.

```sh
node --env-file=.env --import tsx --test backend/tests/demo-queue.integration.test.ts
```

CI runs the actual Redis+MySQL integration with a disposable Redis service rather than recreating dependencies or flushing an existing Redis. Test proves deterministic minute deduplication, actual MySQL reminder receipt and approved editorial publication, independent connection lock blocking manual overlap, and three real failed local job receipts from injected test-only failure with one retained failed queue job.

## Behavior and limits
- Producer enqueues empty-data allowlisted jobs using UTC minute IDs. Existing Redis completed/failed IDs prevent repeat enqueue while retained. No user-provided job name, payload or remote calls. Maximum queued backlog is checked before adding a bounded pair, and one worker processes serially. Old jobs >24 hours fail closed; no historic catch-up promise.
- Three attempts maximum for ordinary processor failures, exponential 1-second backoff. Existing local job receipt table records each actual attempt, including BLOCKED, FAILED (unknown partial effects), and SUCCEEDED. Current underlying per-reminder receipt uniqueness and publication transaction checks prevent repeat effects. DB advisory lock held on the same connection across each manual/queued workflow prevents cross-process overlap; **not** a claim of exactly-once execution or distributed clinical reliability.
- Completed and failed Redis sets each capped at 1000; 24-hour age pruning is lazy at future job finalizations. Retained failed jobs constitute local dead-letter evidence, not a separate external DLQ or permanent archive.
- Authenticated synthetic super-admin GET `/api/v1/admin/demo-queue/status` reports actual DB ping, Redis reachability, recent worker heartbeat and queue counts (nullable when unavailable), retained failed count only. No raw errors, identity, content, queue credentials or task payloads.
- Worker heartbeats every 10 seconds when DB and Redis are reachable, expire after 90 seconds. Heartbeat is bounded evidence of recent availability, not proof of individual job success. Graceful process signal stops scheduling, waits active worker, closes Redis and DB connections. Unclean interruption may cause retry; no external delivery.

Primary implementation references: [BullMQ connections](https://docs.bullmq.io/guide/connections), [unique job IDs](https://docs.bullmq.io/guide/jobs/job-ids), [retrying failed jobs](https://docs.bullmq.io/guide/retrying-failing-jobs), [graceful shutdown](https://docs.bullmq.io/guide/workers/graceful-shutdown), [retention](https://docs.bullmq.io/guide/queues/auto-removal-of-jobs).
