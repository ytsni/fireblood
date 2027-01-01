# Changelog

## 0.1.0

- In-memory MVCC document store with ordered field indexes, collection and
  collection-group path lists, bounded change log and history GC.
- Query engine: filters, ordering, cursors, offset/limit, projection, count,
  vector nearest-neighbor search, aggregations, partitioning, query planning
  and incremental queries.
- Server-side field transforms and transactions with read-set and query-set
  conflict detection.
- Disk persistence: atomic snapshot plus append-only WAL, recovery with
  torn-tail truncation, compaction and tagged JSON codecs.
- Benchmark harness and shared workload spec with result digests.
