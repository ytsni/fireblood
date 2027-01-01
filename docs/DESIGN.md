# Design

Fireblood is a Firestore-compatible document store core written in Blood. It
is a library (`package fireblood`), a benchmark CLI (`fireblood-bench`) and a
REST server (`fireblood-emulator`).

## Value model

`Value` is a 32-byte enum covering the Firestore value types: `Null`,
`Boolean`, `Integer` (i64), `Double` (f64), `Timestamp` (seconds + nanos),
`String`, `Bytes`, `Reference`, `GeoPoint`, `Array`, `Vector` (f64 list) and
`Map` (boxed `Map<str, Value>`).

- `compare_values` implements Firestore's type order and numeric-domain
  comparison: `Integer` and `Double` compare numerically across the two types,
  with NaN ordered before all numbers.
- `compare_resource_paths` compares document paths segment by segment, with
  `__idN__` segments compared numerically; `compare_document_paths` adds a
  string tiebreak so path lists, index buckets, sorts and cursors have a total
  order.
- `values_equal` and `values_identical` implement Firestore equality (numeric
  cross-type equality, NaN equal to NaN for `values_equal`).
- `value_key` produces the canonical digest key used by the benchmark workload.

## Store and MVCC

`Store` holds a database name, a monotonically increasing `revision`, and:

- `docs: Map<str, DocEntry>` — each document's current state, its superseded
  versions (`Version { revision, state }` in increasing revision order) and the
  revision at which the current state became current.
- `collections` and `collection_groups` — sorted path lists per collection and
  per collection id.
- `indexes` — per collection, per top-level field, a `FieldIndex`: sorted
  blocks of 256 `IndexEntry { value, paths }` with equality lookup and a
  bounded ordered walk. Map values are not indexed as whole values; a
  `has_maps` flag disables the ordered walk and falls back to a scan.
- `change_log` — a bounded list of `Change { revision, path, deleted }` with a
  `change_floor` watermark; `changes_since_checked` reports a reset when the
  requested revision has been trimmed.
- `composite` — per-collection-group composite index definitions
  (`CompositeIndex { id, collection_group, query_scope, fields, entries,
  unindexed }`) with ordered field entries maintained on every write. The
  query planner uses a matching composite index for multi-field ordered
  queries (forward/reverse scans and equality prefixes) and falls back to the
  field index when a field is unindexed.

A `Snapshot` is a revision number. Reads at a snapshot reconstruct the document
state from the current state and the version history. `snapshot_at` and
`snapshot_at_time` validate the requested revision or read time; commit time
of revision `r` is `Timestamp { seconds: r, nanos: 0 }`.

Writes are `Create`, `Set`, `Patch`, `Delete` and `Verify`, each with an
optional `Precondition` (`None`, `Exists(bool)`, `UpdateTime(Timestamp)`).
`Store.validate_writes` checks a whole write set in order against the state
left by earlier writes without mutating the store; `Store.commit` validates
and then applies. `apply_set` diffs fields so only index entries whose value
changed are touched, and a no-op set leaves the stored update time, history
and change log untouched. `Store.preview_writes` returns a `WritePreview` that
reads the post-write state from a copy of the store.

The emulator clear endpoint keeps the store's revision counter monotonic so
listeners and read times never observe a repeated revision.

`Store.gc(horizon)` drops history older than the horizon; `history_len` reports
the number of versions for a path; `memory_usage` reports approximate bytes
held by documents, history, indexes and the change log.

## Query engine

`Query` supports collection, collection-group and all-descendants scopes,
`under_ancestor`, filters (`==`, `!=`, `<`, `<=`, `>`, `>=`, `in`,
`not-in`, `array-contains`, `array-contains-any`, plus `__name__` filters),
AND/OR composition, ordering, cursors (`start_at`, `start_after`, `end_at`,
`end_before`), offset, limit (first or last), projection and `count`.

Execution chooses between:

- equality index buckets for equality and `in` filters,
- a lazy ordered index walk for range filters and ordering,
- named candidates for `__name__` filters,
- a collection scan fallback when no index applies (including map values and
  `__id`-containing paths).

`find_nearest` performs vector nearest-neighbor search with `Euclidean`,
`Cosine` or `DotProduct` distance, a distance threshold, offset/limit and
projection with a distance result field. `aggregate` computes `Count`, `Sum`
and `Average` over a query. `partition` produces deterministic split points
for supported collection-group queries. `plan` reports the chosen
`QueryStrategy`, `IndexScope` and candidate counts. `IncrementalQuery` keeps a
window of a query's results and tests whether a changed document enters,
leaves or moves within the window.

## Transactions

`Transaction` pins a snapshot, records document reads (path and update time)
and, for read-write transactions, queries. Writes are buffered and applied on
`commit`, which aborts if any read document's update time changed or any
recorded query's result changed since the snapshot. Read-only transactions
reject writes and skip query conflict recording. `begin_transaction_at` and
`begin_read_only_at` pin a transaction at a revision or read time.

## Disk persistence

`DiskStore` wraps a `Store` with a directory containing:

- `snapshot.json` — the current documents, revision, change floor, MVCC
  history (per-revision document states and tombstones) and composite index
  definitions, written atomically.
- `wal.log` — one JSON line per commit (`revision` + encoded writes), appended
  and synced before the in-memory commit is applied.

`DiskStore.commit` validates the write set, appends the WAL record, then
commits in memory. `DiskStore.open` loads the snapshot, replays the WAL in
revision order and rewrites the log to the valid prefix when it finds a
truncated or corrupt tail. `DiskStore.compact` writes a fresh snapshot and
truncates the WAL. Values are encoded as tagged JSON objects so every value
kind (including NaN/Infinity doubles, bytes, timestamps, vectors and maps)
round-trips exactly.

## Server fronts

`fireblood-emulator` (`emulator/`) is a server over `std.sys.Net` that
translates Firestore REST `v1`, gRPC and WebChannel requests into library
calls. The accept loop hands each connection to a worker pool (`std.tasks`
forks over a channel of file descriptors); workers share one `ServerState`
behind a `std.sync.Mutex`, so a long-lived gRPC connection does not block
other clients. `ServerState` holds one `EmulatorState` per project/database
tenant plus per-project Auth, Storage and rules state and the open WebChannel
streams:

- `http.blood` parses request heads, `Content-Length` and chunked bodies,
  decodes URL/query parameters and renders responses with CORS headers and
  `Connection: keep-alive` (or `close` when the client asks for it or
  `BLOOD_THREADS=1`). `http_recv` switches the socket to non-blocking and
  polls with a 10 second first-request deadline (`HttpError.Timeout` becomes
  `408`); later requests on a kept-alive connection use a 5 second idle
  timeout and close silently when idle.
  `http_read_preface` reads the first bytes of a connection and reports
  whether they are the HTTP/2 client preface; the bytes stay in the buffer so
  the HTTP/1.1 parser can consume them otherwise. Streaming endpoints
  (WebChannel back channel and REST `documents:listen`) write their own
  chunked response head and frames directly on the socket.
- `codec.blood` converts between Firestore REST JSON values/documents/field
  masks and the library's `Value`/`Document` types, formats and parses RFC 3339
  timestamps, and builds the Google API error envelope.
- `query_json.blood` decodes `StructuredQuery` (filters, ordering, cursors,
  offset/limit, projection, collection groups, `findNearest`), aggregations
  and partition requests.
- `commit_json.blood` decodes REST `Write` objects (update/set/delete/
  transform/verify, preconditions, field transforms).
- `proto_codec.blood` converts between Firestore v1 protobuf messages and the
  REST JSON shapes: values, documents, field masks, preconditions, writes,
  field transforms, structured queries, aggregations, cursors, write results,
  status, and the `Listen`/`Write` streaming request/response messages.
- `grpc_server.blood` runs the gRPC front directly over `http.H2Conn`: it
  feeds the pre-read preface and socket bytes into `receive_stream`, parses
  the 5-byte gRPC message framing, dispatches unary Firestore v1 methods
  through the REST handlers, and writes replies with `send_grpc_ok` or
  headers/data/trailers. Errors use Trailers-Only responses. A unary call is
  dispatched only after END_STREAM and must carry exactly one complete
  message frame; `grpc-timeout` sets a per-call deadline that is also enforced
  while waiting for request data. `grpc-encoding: gzip` is negotiated per
  call for requests and responses; a compressed frame without a matching
  header is rejected with status 12. `Listen` and `Write` are handled as
  streaming calls: frames are processed incrementally, `Listen` targets are
  polled every 50 ms for document changes/deletes/removes, and `Write`
  commits each request's writes and returns stream tokens and write results.
  Explicitly empty field masks are preserved, and `explainOptions` produces
  `explainMetrics` on the final response message.
- `webchannel.blood` implements the Closure WebChannel transport used by the
  browser Firestore SDK: handshake POST, forward POSTs, long-lived back-channel
  GET with length-prefixed JSON frames, `noop` heartbeats, `TYPE=terminate`,
  and the REST `documents:listen` chunked stream. Channels live in
  `ServerState.channels`; the `Authorization` header encoded in the handshake
  `headers` form field is forwarded to the REST handlers for rules.
- `server.blood` holds `ServerState` (per-project/database `EmulatorState`
  tenants, per-project Auth/Storage state, rules, WebChannel channels and the
  optional disk directory) and `EmulatorState` (store, project, database,
  optional disk directory, transaction table and `wal_broken` flag). It routes
  requests to the tenant selected by the path, and implements the document,
  commit, transaction, query, aggregation, partition, batch, write-stream,
  composite-index admin, export/import and emulator-clear handlers.
  `state_commit` validates writes, appends the WAL record synchronously when
  disk-backed (marking `wal_broken` on failure before any in-memory commit),
  then commits in memory and returns per-write outcomes (`updateTime`,
  `transformResults`) from `Store.commit_with_outcomes`. `handle_clear` clears
  the disk store first (writing a `clear.marker` so an interrupted clear is
  finished on the next `DiskStore.open`) and only then resets the in-memory
  store; a failed clear leaves the live store intact. Document listing at a
  snapshot uses `Store.direct_children_at` and supports `showMissing`,
  `orderBy` and kindless scopes.
- `auth.blood` implements the Firebase Auth emulator: accounts,
  password/phone/IdP/custom-token sign-in, OOB and SMS codes, refresh tokens,
  unsigned JWT ID tokens with standard and custom claims, the emulator
  control endpoints, and JSON persistence (`auth.json`).
- `storage.blood` implements the Firebase Storage emulator: GCS JSON API
  media, multipart and resumable uploads, downloads, listing with
  prefixes/delimiters/pagination, metadata patches, rewrite/copy, emulator
  clear, real MD5 digests, wall-clock timestamps and JSON persistence
  (`storage.json`).
- `rules.blood` (with `rules_lexer.blood` and `rules_regex.blood`) parses and
  evaluates `firestore.rules` and `storage.rules`. `route` evaluates the
  ruleset before dispatching Firestore and Storage requests, building a
  `RulesRequest` from the request path, method, decoded ID token claims,
  existing and proposed document/object fields, and pending batch writes.
  `Bearer owner` bypasses rules as admin.
- `main.blood` parses CLI flags (`--rules`, `--seed_from_export`/`--import`),
  wraps the server state in `std.sync.Shared<std.sync.Mutex<ServerState>>`,
  and runs the accept loop; accepted descriptors are handed over a channel to
  a pool of worker tasks that serve connections concurrently. Long-lived
  connections (HTTP/2 gRPC connections, WebChannel back channels and REST
  `documents:listen`) are handed off to a separate streaming worker pool (at
  least 16 workers) so they never starve ordinary request workers. A stream
  holds its worker until it ends, so admission is capped at the pool size:
  excess connections are refused immediately (HTTP/2 `GOAWAY` with
  `ENHANCE_YOUR_CALM`, or `503 Service Unavailable` with CORS headers for
  HTTP/1.1) instead of waiting without a deadline.

Transactions are stored in a map keyed by a base64 token (`tx-N`); the
transaction is removed from the map around `execute`/`get`/`commit` calls and
reinserted on success. Each commit records a wall-clock commit timestamp
(kept strictly increasing) alongside the revision, so `readTime` and
`updateTime` are real timestamps while MVCC snapshots stay revision-based.
The emulator clear endpoint replaces the store (and resets the disk
snapshot/WAL via `disk_clear`).

## Testing

`tests/` covers value ordering and digests, store/MVCC/index/GC, query
semantics (including vector, aggregation, partition, plan and incremental
queries), transforms, transactions, disk persistence and codecs, and
randomized differential tests that compare the indexed engine against a
brute-force scan/sort/slice implementation and MVCC history against a model.
`emulator/tests/` covers HTTP plumbing, REST codecs, gRPC streaming codecs,
query/aggregation/vector endpoints, server routing, transactions, batch
operations, disk state, the Auth and Storage emulators, the security rules
engine and enforcement, multi-tenant routing, composite indexes, export/import
and the WebChannel protocol.
