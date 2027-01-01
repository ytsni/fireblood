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
  its width, defaulting to the CPU count) over shared emulator state. Each
  HTTP/1.1 connection handles one request, with a 10 second request read
  deadline (`408`) and a 64 MiB body limit (`413`).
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
  message frame, compressed request messages return `UNIMPLEMENTED`, and
  unknown methods return `UNIMPLEMENTED`. Verified against
  `@google-cloud/firestore` 9.4.1: the 20,000-document benchmark workload
  produces the same ingest, store and 26 query-shape digests as the in-memory
  library and the official emulator.

## Not yet implemented

- WebChannel protocol front.
- Real-time listeners and watch streams (gRPC `Listen` and `Write` streams
  return `UNIMPLEMENTED`; REST `documents:listen` and `documents:write` return
  `501 UNIMPLEMENTED`).
- Security rules evaluation and authentication enforcement.
- Composite indexes and index merging.
- Multi-database and multi-tenant stores (one project/database per process).
- Official import/export formats and the Emulator Hub.
- Authentication, storage and other emulator services.
- Persistence of MVCC history across compaction (a snapshot stores current
  documents; history is rebuilt only from WAL replay).
