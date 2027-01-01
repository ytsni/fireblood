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

## Not yet implemented

- gRPC, REST and WebChannel protocol fronts.
- Emulator control endpoints and the Emulator Hub.
- Real-time listeners and watch streams.
- Security rules evaluation.
- Composite indexes and index merging.
- Multi-database and multi-tenant stores.
- Official import/export formats.
- Authentication, storage and other emulator services.
- Persistence of MVCC history across compaction (a snapshot stores current
  documents; history is rebuilt only from WAL replay).
