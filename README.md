# Fireblood

A Firestore-compatible document store, ordered field index and query engine
written in Blood.

Fireblood is an in-memory library with optional disk persistence (atomic
snapshot plus write-ahead log), MVCC snapshots, server-side field transforms,
transactions with read-set conflict detection, vector nearest-neighbor search,
aggregations, query planning and incremental queries. It also ships a
Firestore-compatible REST and gRPC server (`fireblood-emulator`) with the
emulator control endpoint used to clear data between tests.

Fireblood is not affiliated with or endorsed by Google; Firestore is a
trademark of Google LLC.

## Layout

| path | contents |
| --- | --- |
| `src/value.blood` | `Timestamp`, `Value`, Firestore type order, numeric-domain comparison (`Integer`/`Double`), resource-path ordering, value equality (`values_equal`, `values_identical`), `value_key` digest key |
| `src/store.blood` | `Store`, MVCC `Snapshot`/`Version` history, `Write`/`Precondition`/`CommitError`, document-path validation, no-op set detection, `FieldIndex` (sorted blocks of 256, equality lookup, bounded ordered walk), collection and collection-group path lists, bounded change log, `changes_since_checked`, `history_len`, `gc`, `snapshot_at`/`snapshot_at_time`, `direct_collection_ids`/`direct_children`, `count_collection_group`, `memory_usage`, `preview_writes`, `validate_writes` |
| `src/query.blood` | `Query` (including `under_ancestor`), `FieldPath` (including `parse_field_path`), `QueryScope`, `FieldOperator`, `Filter` (AND/OR), `Direction`, `Order`, `Cursor`, `Limit`, `QueryDocument`, normalized orders, filter evaluation, equality index lookups, lazy ordered index walk, cursors, offset/limit, projection, `count`, `find_nearest` (Euclidean/Cosine/DotProduct), `aggregate` (Count/Sum/Average), `partition`, `plan`, `IncrementalQuery` |
| `src/fields.blood` | nested field read/write/delete shared by queries, transforms and patches |
| `src/transforms.blood` | `FieldTransform`, `TransformOperation` (`ServerTimestamp`, `Increment`, `ArrayUnion`, `ArrayRemove`, `Maximum`, `Minimum`) |
| `src/transaction.blood` | `Transaction`: pinned snapshot, read set, query set, buffered writes, read-only guard, rollback, conflict detection on commit (document update times and query results), `execute`, `get_all`, `patch`, `verify`, `begin_transaction_at`, `begin_read_only_at` |
| `src/disk.blood` | `DiskStore`: atomic snapshot plus append-only WAL, `open`, `commit`, `set`, `delete`, `flush`, `compact`, `close`, `file_bytes`, tagged JSON value/write codecs, WAL replay with torn-tail recovery |
| `bench/workload.blood` | splitmix64 workload generator, FNV-1a digests, `value_key` document lines, timing (`median`/`p99`/`min`), JSON report |
| `bench/main.blood` | CLI (`--docs`, `--queries`, `--store memory`, `--impl`) and the 26 query shapes |
| `emulator/http.blood` | HTTP/1.1 request parsing, chunked bodies, URL/query decoding, response rendering with CORS, HTTP/2 preface detection |
| `emulator/codec.blood` | Firestore REST JSON codecs: values, documents, field masks, RFC 3339 timestamps, API error envelope |
| `emulator/query_json.blood` | `StructuredQuery`, filters, cursors, projections, `findNearest`, aggregations and partitions |
| `emulator/commit_json.blood` | REST `Write` decoding: update/set/delete/transform/verify, preconditions, field transforms |
| `emulator/proto_codec.blood` | Firestore v1 protobuf codecs: values, documents, masks, preconditions, writes, transforms, queries, aggregations, cursors, write results and status |
| `emulator/grpc_server.blood` | HTTP/2 gRPC loop over `http.H2Conn`, Firestore v1 method dispatch, proto-to-REST translation |
| `emulator/auth.blood` | Firebase Auth emulator: Identity Toolkit accounts, Secure Token refresh, emulator control, JWT claims |
| `emulator/storage.blood` | Firebase Storage emulator: GCS JSON API uploads (media/multipart/resumable), downloads, listing, metadata, rewrite/copy, emulator clear |
| `emulator/rules.blood` | Firebase Security Rules engine: lexer, parser, evaluator for Firestore and Storage rules |
| `emulator/rules_lexer.blood` | rules tokenizer |
| `emulator/rules_regex.blood` | small regex engine for `matches()` |
| `emulator/server.blood` | routing, document/commit/transaction/query handlers, emulator clear endpoint, security rules enforcement, synchronous WAL writes |
| `emulator/main.blood` | `fireblood-emulator` CLI (`--host`, `--port`, `--project`, `--database`, `--data`, `--rules`) |
| `tests/*_tests.blood` | value ordering/digest, store/MVCC/index/GC, query semantics, transforms, transactions, disk persistence/codecs, randomized differential tests (indexed engine vs brute-force scan, MVCC history) |
| `emulator/tests/*_tests.blood` | HTTP plumbing, REST codecs, query/aggregation/vector endpoints, server routing/transactions/disk state |
| `docs/` | workload spec, benchmark results, design notes, compatibility matrix |

## Status

Implemented: in-memory MVCC store, ordered field index, query engine (filters,
ordering, cursors, offset/limit, projection, count, vector nearest-neighbor,
aggregations, partitioning, planning, incremental queries), server-side
transforms, transactions, disk persistence (snapshot + WAL + recovery +
compaction), change feeds with reset signalling, a Firestore-compatible REST
and gRPC server front with emulator control endpoints, Firebase Auth and
Storage emulators, a Firestore/Storage security rules engine, and a benchmark
harness.

Also implemented: real-time listeners (gRPC `Listen`/`Write` streams and the
WebChannel front used by the browser Firestore SDK), REST `documents:write`
and `documents:listen` streaming, composite indexes with index merging,
multi-project/multi-database tenants in one process, JSON export/import
(`:export` and `--seed_from_export`), gzip/deflate/zstd gRPC compression, and persistence
of MVCC history, Auth and Storage state. See `docs/COMPATIBILITY.md` for the
full matrix.

## Running

```sh
blood check .
blood test .
blood lint .
blood build --release fireblood.main -o fireblood-bench
./fireblood-bench --docs 20000 --queries 25
```

## Run as an emulator

`fireblood-emulator` serves the Firestore REST API (`v1`), the Firestore v1
gRPC API and the emulator control endpoint on one port:

```sh
blood build --release fireblood_emulator.main -o fireblood-emulator
./fireblood-emulator --port 8080 --project demo-project
```

Flags: `--host HOST` (default `127.0.0.1`), `--port PORT` (default `8080`),
`--project ID` (default `demo-project`), `--database ID` (default `(default)`),
`--data DIR` (persist to a snapshot + WAL directory; omit for in-memory),
`--rules FILE` (enforce a `firestore.rules` / `storage.rules` file; requests
with `Authorization: Bearer owner` bypass rules as admin),
`--seed_from_export FILE` (alias `--import`; load a Fireblood export metadata
file and sibling Auth/Storage state at startup), and `--help`.

The server serves any number of projects and databases in one process; the
`--project` and `--database` flags select the default tenant. It exposes:

| method | path | purpose |
| --- | --- | --- |
| `GET` | `/` or `/health` | status JSON |
| `GET` | `/v1/projects/{p}/databases/{d}/documents/{collection}` | list documents (`pageSize`, `pageToken`, `mask.fieldPaths`, `transaction`, `readTime`) |
| `POST` | `/v1/projects/{p}/databases/{d}/documents/{collection}?documentId={id}` | create a document (generates an ID when `documentId` is omitted) |
| `GET` | `/v1/projects/{p}/databases/{d}/documents/{path}` | get a document (`mask.fieldPaths`, `transaction`, `readTime`) |
| `PATCH` | `/v1/projects/{p}/databases/{d}/documents/{path}` | update (`updateMask.fieldPaths`) or replace |
| `DELETE` | `/v1/projects/{p}/databases/{d}/documents/{path}` | delete a document |
| `POST` | `/v1/projects/{p}/databases/{d}/documents:commit` | commit writes, transforms and preconditions |
| `POST` | `/v1/projects/{p}/databases/{d}/documents:batchGet` | batch get (`transaction`, `newTransaction`, `readTime`) |
| `POST` | `/v1/projects/{p}/databases/{d}/documents:beginTransaction` | begin a read-write or read-only transaction |
| `POST` | `/v1/projects/{p}/databases/{d}/documents:rollback` | roll back a transaction |
| `POST` | `/v1/projects/{p}/databases/{d}/documents:runQuery` | structured query (filters, order, cursors, projection, `findNearest`; `transaction`, `newTransaction`, `readTime`, `explainOptions`) |
| `POST` | `/v1/projects/{p}/databases/{d}/documents:runAggregationQuery` | count, sum and average (`transaction`, `newTransaction`, `readTime`, `explainOptions`) |
| `POST` | `/v1/projects/{p}/databases/{d}/documents:partitionQuery` | partition cursors (`pageSize`, `pageToken`) |
| `POST` | `/v1/projects/{p}/databases/{d}/documents:listCollectionIds` | direct collection ids (`pageSize`, `pageToken`) |
| `POST` | `/v1/projects/{p}/databases/{d}/documents:batchWrite` | per-write status batch |
| `POST` | `/v1/projects/{p}/databases/{d}/documents:write` | unary write stream (`streamId`, `streamToken`, `writes` → `writeResults`, `commitTime`) |
| `POST` | `/v1/projects/{p}/databases/{d}/documents:listen` | chunked stream of newline-delimited `ListenResponse` JSON objects |
| `POST` | `/google.firestore.v1.Firestore/{Listen|Write}/channel` | WebChannel transport for the browser Firestore SDK |
| `GET`/`POST`/`DELETE` | `/v1/projects/{p}/databases/{d}/collectionGroups/{g}/indexes[/{id}]`, `.../fields[/{field}]` | composite index admin API |
| `POST` | `/emulator/v1/projects/{p}:export` | export Firestore snapshot plus Auth/Storage state |
| `DELETE` | `/emulator/v1/projects/{p}/databases/{d}/documents` | clear all documents (and reset disk state) |
| `POST` | `/identitytoolkit.googleapis.com/v1/accounts:{action}` | Firebase Auth: `signUp`, `signInWithPassword`, `signInWithCustomToken`, `signInWithIdp`, `lookup`, `update`, `delete`, `sendOobCode`, `resetPassword`, `applyActionCode`, `checkActionCode`, `sendVerificationCode`, `signInWithPhoneNumber`, `batchGet` |
| `POST` | `/securetoken.googleapis.com/v1/token` | Auth refresh-token exchange |
| `DELETE`/`POST` | `/emulator/v1/projects/{p}/accounts` | clear / seed Auth accounts |
| `GET`/`PATCH` | `/emulator/v1/projects/{p}/config` | Auth emulator config (`signIn` providers) |
| `GET` | `/emulator/v1/projects/{p}/oobCodes`, `/smsCodes` | Auth emulator out-of-band and SMS codes |
| `POST`/`GET`/`PATCH`/`DELETE` | `/v0/b/{bucket}/o[/{object}]` | Storage: upload (media/multipart/resumable), metadata, `?alt=media` download, list, patch, delete |
| `PUT` | `/upload/storage/v1/b/{bucket}/o?upload_id={id}` | Storage resumable upload chunks |
| `POST` | `/v0/b/{bucket}/o/{object}/rewriteTo/b/{b}/o/{o}`, `.../copyTo/b/{b}/o/{o}` | Storage copy/rewrite |
| `DELETE` | `/emulator/v1/projects/{p}/buckets[/{bucket}[/objects]]` | clear Storage objects |

Connections that open with the HTTP/2 client preface are served as gRPC on
the same port, so `@google-cloud/firestore` and `cloud_firestore` can connect
with `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`. The gRPC front implements the
unary Firestore v1 methods: `GetDocument`, `ListDocuments`, `CreateDocument`,
`UpdateDocument`, `DeleteDocument`, `BatchGetDocuments`, `BeginTransaction`,
`Commit`, `Rollback`, `RunQuery`, `RunAggregationQuery`, `PartitionQuery`,
`ListCollectionIds` and `BatchWrite`, plus the streaming `Listen` and `Write`
RPCs and `gzip`/`deflate`/`zstd` message compression. Requests are translated to the REST
handlers and back, so both fronts share the same store, transactions and
preconditions. The browser Firestore SDK connects through the WebChannel
front on the same port.

Example:

```sh
curl -X POST 'http://127.0.0.1:8080/v1/projects/demo-project/databases/(default)/documents/users?documentId=alice' \
  -H 'Content-Type: application/json' \
  -d '{"fields":{"name":{"stringValue":"Alice"},"age":{"integerValue":"30"}}}'

curl -X POST 'http://127.0.0.1:8080/v1/projects/demo-project/databases/(default)/documents:runQuery' \
  -H 'Content-Type: application/json' \
  -d '{"structuredQuery":{"from":[{"collectionId":"users"}],"where":{"fieldFilter":{"field":{"fieldPath":"age"},"op":"GREATER_THAN_OR_EQUAL","value":{"integerValue":"18"}}}}}'

curl -X DELETE 'http://127.0.0.1:8080/emulator/v1/projects/demo-project/databases/(default)/documents'
```

Limitations: security rules are enforced only when `--rules FILE` is passed
(without it every request is allowed, and `Authorization: Bearer owner`
always bypasses rules as admin), list rules that read `resource.data` are
evaluated against each returned document (an empty result is allowed when the
denial is only because there is no resource document to read; outright denials
still deny), and exports use Fireblood JSON rather than the official LevelDB
format. Connections are served concurrently by a worker pool (`BLOOD_THREADS`
sets its width, defaulting to 32) over shared emulator state; HTTP/1.1
connections are kept alive between requests (5 second idle timeout, disabled
when `BLOOD_THREADS=1`), idle gRPC connections are closed with GOAWAY after 30
seconds and calls without `grpc-timeout` expire after 60 seconds. Each
request has a 10 second read deadline (`408` on timeout) and bodies over
64 MiB are rejected (`413`). gRPC
supports `gzip`, `deflate` and `zstd` compression (`grpc-encoding`), negotiated
from `grpc-accept-encoding`; identity is always available. `ListDocuments` supports `showMissing`, `orderBy` and
an empty `collection_id` (kindless listing); `RunQuery` and
`RunAggregationQuery` return `explainMetrics` when `explainOptions` is set.
Document timestamps use the wall clock at commit time (kept strictly
increasing across commits). A
missing document with `currentDocument.exists: true` returns `404 NOT_FOUND`;
an existing document with `exists: false` returns `409 ALREADY_EXISTS`; an
`updateTime` mismatch returns `400 FAILED_PRECONDITION`.

## Benchmark

`docs/WORKLOAD.md` is the shared spec: splitmix64 from `0x123456789abcdef0`,
20,000 orders, 2,000 customers and 6,000 items (28,000 documents), 26 query
shapes, `value_key` result digests and the JSON report. The harness prints the
same JSON on every run, so digests compare byte for byte.

At 20,000 documents (median of 3 process runs, Apple Silicon macOS):

| metric | fireblood | Firenook (memory) | Firenook (disk) | Firestore emulator |
| --- | ---: | ---: | ---: | ---: |
| ingest (28,000 docs) | 74.6 ms | 313.3 ms | 3402.4 ms | 1804.4 ms |
| ingest docs/s | 375,152 | 89,368 | 8,229 | 15,518 |
| peak RSS | 94 MB | 118 MB | 175 MB | 1,245 MB (JVM) |
| wall time (whole process) | 0.23-0.28 s | 5.1-6.5 s | 3.8-4.7 s | 174 s (169 s harness) |

All four runs agree on every digest and count: ingest digest
`10d8a512e155bee5`, store digest `1e3bf028ee3795e2`, and all 26 shape digests
and counts identical. The full per-shape table and methodology are in
`docs/BENCHMARKS.md`; raw reports are in `bench/results/`.

To run the workload against the official Firestore emulator:

```sh
cd bench/emulator && npm ci
firebase emulators:exec --only firestore --project demo-project \
  "node bench/emulator/run.mjs --docs 20000 --queries 25"
```

## Checks

```sh
blood check .
blood test .
blood lint .
```

`blood check .` typechecks the workspace, `blood test .` runs the test suite,
and `blood lint .` reports no findings (`blood-lint.json` allows the
`unwired_export` rule for API-completeness helpers covered by tests).

## License

Apache License 2.0. See `LICENSE` and `NOTICE`.
