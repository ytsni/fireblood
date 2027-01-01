# Compatibility

Fireblood implements the Firestore document model and query semantics as a
library. This page lists what is covered and what is not yet implemented.

## Supported

### Data model

- Document paths with collection/document alternation and validation.
- Values: null, boolean, integer (i64), double (f64, including NaN and
  infinities), timestamp (seconds + nanos), string, bytes, reference,
  geopoint, array, vector (f64 list) and map.
- Firestore type ordering and numeric-domain comparison across integer and
  double.
- Resource-path ordering with numeric `__idN__` segments.
- Nested field paths, including protobuf-style field path parsing with
  backtick quoting and escapes (`parse_field_path`).

### Writes

- `Create`, `Set`, `Patch` (with update masks), `Delete` and `Verify`.
- Preconditions: none, exists/not-exists, update time.
- Server-side transforms: server timestamp, increment, array union, array
  remove, maximum, minimum.
- Batch validation in write order; nothing is applied unless every write
  validates.
- No-op set detection (a set with identical fields leaves update time,
  history and change log untouched).
- Document path validation and typed commit errors.

### Reads and queries

- Collection, collection-group and all-descendants scopes; `under_ancestor`.
- Filters: `==`, `!=`, `<`, `<=`, `>`, `>=`, `in`, `not-in`,
  `array-contains`, `array-contains-any`, and `__name__` filters.
- AND/OR filter composition.
- Ordering (ascending/descending, multiple fields, `__name__`).
- Cursors (`start_at`, `start_after`, `end_at`, `end_before`), offset, limit
  (first and last), projection and `count`.
- Vector nearest-neighbor search (`find_nearest`) with Euclidean, cosine and
  dot-product distance, distance threshold, offset/limit and distance result
  field.
- Aggregations: count, sum, average.
- Query partitioning (`partition`) for supported collection-group queries.
- Query planning (`plan`) and incremental query windows (`IncrementalQuery`).

### Snapshots, transactions and change feeds

- MVCC snapshots at a revision (`snapshot_at`) or read time
  (`snapshot_at_time`).
- Read-write and read-only transactions with read-set and query-set conflict
  detection, rollback, `execute`, `get_all`, `patch` and `verify`.
- Bounded change log with `changes_since_checked` reset signalling.
- History garbage collection (`gc`) and history length inspection.

### Persistence

- `DiskStore`: atomic snapshot plus append-only WAL, durable commit ordering
  (validate, append WAL, apply), recovery with torn-tail truncation,
  compaction, flush and close.

### Server fronts (REST and gRPC)

- `fireblood-emulator` serves Firestore REST `v1` over HTTP/1.1 with CORS
  headers, `OPTIONS` preflight, `Expect: 100-continue` and chunked request
  bodies, and Firestore v1 gRPC over HTTP/2 on the same port (detected by the
  HTTP/2 client connection preface).
- Document endpoints: get, list, create (generated ID when `documentId` is
  omitted), `PATCH` update (with `updateMask.fieldPaths`) or replace, delete,
  with `mask.fieldPaths`, `currentDocument.exists` / `currentDocument.updateTime`
  preconditions, and `transaction` / `readTime` read selectors. List and
  `listCollectionIds` paginate with opaque `pageToken`s.
- Database endpoints: `documents:commit`, `documents:batchGet`,
  `documents:beginTransaction`, `documents:rollback`, `documents:runQuery`
  (filters, ordering, cursors, offset/limit, projection, collection groups,
  `findNearest`), `documents:runAggregationQuery` (count with `upTo`, sum,
  average), `documents:partitionQuery`, `documents:listCollectionIds` and
  `documents:batchWrite`. Reads accept `transaction`, `newTransaction` or
  `readTime`; `newTransaction` defaults to read-only and returns its token in
  the first response item. `batchWrite` rejects duplicate targets and reports
  per-write `{code, message}` statuses.
- Write results report per-write `updateTime` (omitted for deletes and
  verifies, previous time for no-op sets) and `transformResults` (null for
  array transforms).
- Vectors use the Firestore map wire format
  (`{"__type__":"__vector__","value":[...]}`); timestamps are formatted with
  0, 3, 6 or 9 fractional digits and parsed with calendar and offset
  validation.
- Emulator control: `DELETE /emulator/v1/projects/{p}/databases/{d}/documents`
  clears the store (and resets the disk snapshot/WAL when `--data` is set,
  using a marker file so an interrupted clear finishes on reopen); `GET`
  returns `{}`.
- `--data DIR` persists commits through the snapshot + WAL `DiskStore`.
- Errors use the Google API envelope `{"error":{"code","message","status"}}`.
  Precondition failures map to `404 NOT_FOUND` (`exists: true` on a missing
  document), `409 ALREADY_EXISTS` (`exists: false` on an existing document)
  and `400 FAILED_PRECONDITION` (`updateTime` mismatch).
- Connections are served concurrently by a worker pool (`BLOOD_THREADS` sets
  its width, defaulting to 32) over shared emulator state. Idle gRPC
  connections are closed with GOAWAY after 30 seconds and calls without
  `grpc-timeout` expire after 60 seconds. Each HTTP/1.1 connection handles one
  request, with a 10 second request read deadline (`408`) and a 64 MiB body
  limit (`413`).
- gRPC front: unary Firestore v1 methods `GetDocument`, `ListDocuments`,
  `CreateDocument`, `UpdateDocument`, `DeleteDocument`, `BatchGetDocuments`,
  `BeginTransaction`, `Commit`, `Rollback`, `RunQuery`,
  `RunAggregationQuery`, `PartitionQuery`, `ListCollectionIds` and
  `BatchWrite`, translated to the REST handlers and back. `RunQuery` and
  `RunAggregationQuery` stream their response messages, report a started
  transaction in its own first message, and return `explainMetrics` when
  `explainOptions` is set. `ListDocuments` supports `showMissing`, `orderBy`
  (including `__name__` ascending; descending key scans return
  `FAILED_PRECONDITION`) and an empty `collection_id` (kindless listing).
  Explicitly empty request and response field masks are preserved.
  `grpc-timeout` is honoured, unary requests must contain exactly one complete
  message frame, and unknown methods return `UNIMPLEMENTED`. Request and
  response messages support `grpc-encoding: gzip` (negotiated per call; a
  compressed frame without a matching `grpc-encoding` header is rejected with
  status 12). `Listen` (bidirectional streaming) and `Write` (client
  streaming) are implemented with target add/remove, initial snapshots,
  document changes/deletes/removes, resume tokens, `once` targets, stream
  tokens and per-request write results. Verified against
  `@google-cloud/firestore` 9.4.1: the 20,000-document benchmark workload
  produces the same ingest, store and 26 query-shape digests as the in-memory
  library and the official emulator.

### Auth emulator

- Identity Toolkit `POST /identitytoolkit.googleapis.com/v1/accounts:<action>`:
  `signUp` (email/password or anonymous), `signInWithPassword`,
  `signInWithCustomToken`, `signInWithIdp`, `lookup`, `update`, `delete`,
  `sendOobCode`, `resetPassword`, `applyActionCode`, `checkActionCode`,
  `sendVerificationCode`, `signInWithPhoneNumber` and `batchGet`.
- Secure Token `POST /securetoken.googleapis.com/v1/token` (refresh tokens).
- Emulator control: `DELETE`/`POST /emulator/v1/projects/{p}/accounts`
  (clear / seed), `GET`/`PATCH`/`PUT .../config`, `GET .../oobCodes` and
  `GET .../smsCodes`.
- ID tokens are unsigned JWTs (`alg: none`) with the standard Firebase claims
  (`iss`, `aud`, `auth_time`, `iat`, `exp`, `user_id`, `sub`, `email`,
  `firebase.identities`, `firebase.sign_in_provider`) and merged custom
  claims. Password or email changes bump `validSince` and revoke old tokens.
- State (accounts, refresh sessions, OOB/SMS codes, config) is persisted to
  `auth.json` under `--data DIR` and reloaded on restart.

### Storage emulator

- GCS JSON API under `/v0/b/{bucket}/o`: media, multipart and resumable
  uploads (`POST`, `PUT /upload/storage/v1/b/{bucket}/o`), metadata `GET`,
  `?alt=media` downloads, listing with `prefix`, `delimiter`, `startOffset`,
  `endOffset`, `maxResults` and `pageToken`, metadata `PATCH`, `DELETE`
  (`204`), `rewriteTo` and `copyTo`.
- Object metadata includes `generation`, `metageneration`, `contentType`,
  `timeCreated`, `updated`, `size`, `md5Hash`, `crc32c`, `etag`,
  `downloadTokens` and optional custom metadata and cache headers.
- Emulator control: `DELETE /emulator/v1/projects/{p}/buckets`,
  `.../buckets/{bucket}` and `.../buckets/{bucket}/objects` clear objects.
- `md5Hash` is a real MD5 digest of the object bytes and timestamps use the
  wall clock. State is persisted to `storage.json` under `--data DIR` and
  reloaded on restart.

### Security rules

- `--rules FILE` loads a `firestore.rules` or `storage.rules` file and
  enforces it on Firestore and Storage requests (REST and gRPC). Requests with
  `Authorization: Bearer owner` bypass rules as admin; other requests are
  evaluated with the decoded ID token claims (`request.auth.uid`,
  `request.auth.token`), or unauthenticated when no valid token is present.
- Firestore: `get`, `list` (collection and collection-group queries, with
  `request.query.limit`/`offset`/`orderBy`), `create`, `update`, `delete`,
  `commit`/`batchWrite` (per write, with `getAfter` seeing the batch's pending
  writes), and `batchGet` (per document). List rules match the collection path
  with trailing wildcards unbound, as in the official emulator; rules that
  read `resource.data` are re-evaluated against each returned document. An
  empty result is allowed when the denial is only because there is no resource
  document to read (so listeners stay alive when their last matching document
  is deleted); outright denials, structural denials, independent failures
  (such as an unauthenticated `request.auth.uid`), unknown ternary branches
  and listings with descendant-derived `showMissing` placeholders still deny.
  Historical queries are authorized against the same snapshot they execute
  against (including `newTransaction.readOnly.readTime`).
- Storage: `get` (metadata and downloads), `list`, `create` (media, multipart
  and resumable uploads), `update` (metadata patch) and `delete`. Storage list
  rules must also allow every object matching the prefix. Storage rules can
  query Firestore through `firestore.exists`/`firestore.get` (and
  `existsAfter`/`getAfter`) with `(default)` path literals.
- Rules language: `rules_version = '2'`, `service cloud.firestore` and
  `service firebase.storage`, nested `match` paths with `{wildcard}` and
  `{rest=**}`, `allow` with method lists and conditions, `function` and `let`
  bindings, `request`/`resource`/`request.resource`/`request.auth`/
  `request.time`/`request.query`, `get`/`exists`/`getAfter`/`existsAfter`,
  `is` type tests, path literals with `$(expr)` interpolation, list/map/string/
  timestamp/duration/number methods, `matches()` with a built-in regex engine,
  and `math`/`timestamp`/`duration` helpers. Evaluation errors deny.
- Denied requests return `403 PERMISSION_DENIED` with the Google API error
  envelope.

### Real-time listeners and WebChannel

- gRPC `Listen` and `Write` streaming RPCs (see above).
- WebChannel front for the browser Firestore SDK at
  `/google.firestore.v1.Firestore/{Listen|Write}/channel`: handshake POST
  with `headers`/`count`/`ofs`/`reqN___data__` form fields, length-prefixed
  JSON frames, long-lived back-channel GET, forward POSTs, `noop` heartbeats
  and `TYPE=terminate`. The `Authorization` header encoded in the `headers`
  form field is used for security rules. A replacement back channel replays
  every frame the client has not acknowledged (`AID`) from a bounded history
  (keepalive noops included; frames still pending are never evicted), so a
  dropped connection does not lose responses or re-run writes. The opening
  `WriteRequest` must name the database, carry no writes and not try to
  resume a stream; later requests must keep the stream ID and database and
  may not acknowledge an earlier token after a newer one, and an empty
  request after the handshake closes the stream. A `Listen` stream is bound to
  the database it started with, enforces target ID assignment rules (automatic
  IDs once used, explicit zero treated as automatic, IDs must be positive
  int32), elides duplicate document targets and includes `readTime` on
  document deletions and removals. A failed channel delivers its queued error
  and then stops polling and heartbeats; an empty post-handshake Write request
  closes the stream after its response, and an `AID` beyond the last issued
  message is rejected. Verified with the browser build of
  `firebase` 13.5.1 (`setDoc`, `getDocs` including a 4,200-document initial
  snapshot, `onSnapshot` on documents and queries, concurrent listeners).
- REST `documents:write` accepts `{streamId, writes, streamToken}` and returns
  a `WriteResponse` JSON object (`streamId`, `streamToken`, `writeResults`,
  `commitTime`); REST `documents:listen` streams newline-delimited
  `ListenResponse` JSON objects over chunked transfer encoding; malformed
  requests, targets without exactly one query or document list, and target
  IDs outside positive int32 (zero means automatic) are rejected with 400
  before a stream opens. Both are Fireblood extensions (the official
  emulator returns 404 for them).

### Composite indexes

- Per-collection-group composite index definitions with ordered fields
  (ascending/descending), query scopes and index entries maintained on every
  write. The query planner uses a matching composite index for multi-field
  ordered queries (forward and reverse scans, equality prefixes) and falls
  back to the field index when a field is unindexed.
- Admin API superset: `GET`/`POST .../collectionGroups/{g}/indexes`,
  `GET`/`DELETE .../indexes/{id}`, `GET .../fields`, `GET`/`PATCH
  .../fields/{field}` (the official emulator returns 404 for these).

### Multi-project and multi-database

- One process serves any number of projects and databases: Firestore REST and
  gRPC paths, Auth project paths, Storage buckets (including
  `.appspot.com`/`.firebasestorage.app` project mapping) and emulator control
  paths select the tenant. Each tenant has its own store, WAL and snapshot;
  Auth, Storage and rules state are shared per project. Non-default tenants
  persist under `--data DIR/tenants/{project}/{database}`.

### Export and import

- `POST /emulator/v1/projects/{p}:export` with `{database, export_directory,
  export_name}` writes `firestore_export/firestore_export.overall_export_metadata`
  (a Fireblood JSON snapshot) plus sibling `auth.json` and `storage.json`.
- `--seed_from_export FILE` (alias `--import`) loads that metadata file (and
  sibling Auth/Storage state) at startup. The official emulator's LevelDB
  export format is not read; exports are Fireblood JSON.

### Persistence

- MVCC history is stored in snapshots (`current_revision`, per-revision
  document states and tombstones), so history survives compaction and
  restarts. Snapshots written by older versions fall back to
  `update_time.seconds`.
- Auth and Storage emulator state persist across restarts under `--data DIR`.

## Not yet implemented

- Official emulator LevelDB export format (Fireblood exports are JSON) and
  Emulator Hub registration (the Hub is CLI-side; the export endpoint and
  `--seed_from_export` are implemented).
- Document timestamps are revision-based (`seconds = revision`, `nanos = 0`).
- One request per HTTP/1.1 connection (`Connection: close`); HTTP/2 is used
  for gRPC only.
- gRPC compression supports `gzip` only (deflate/zstd are not negotiated).
