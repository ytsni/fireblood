# Fireblood

A Firestore-compatible document store, ordered field index and query engine
written in Blood.

Fireblood is an in-memory library with optional disk persistence (atomic
snapshot plus write-ahead log), MVCC snapshots, server-side field transforms,
transactions with read-set conflict detection, vector nearest-neighbor search,
aggregations, query planning and incremental queries.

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
| `tests/*_tests.blood` | value ordering/digest, store/MVCC/index/GC, query semantics, transforms, transactions, disk persistence/codecs, randomized differential tests (indexed engine vs brute-force scan, MVCC history) |
| `docs/` | workload spec, benchmark results, design notes, compatibility matrix |

## Status

Implemented: in-memory MVCC store, ordered field index, query engine (filters,
ordering, cursors, offset/limit, projection, count, vector nearest-neighbor,
aggregations, partitioning, planning, incremental queries), server-side
transforms, transactions, disk persistence (snapshot + WAL + recovery +
compaction), change feeds with reset signalling, and a benchmark harness.

Not yet implemented: gRPC/REST/WebChannel fronts, real-time listeners, security
rules, composite indexes, multi-database support, and import/export formats.
See `docs/COMPATIBILITY.md` for the full matrix.

## Running

```sh
blood check .
blood test .
blood lint .
blood build --release fireblood.main -o fireblood-bench
./fireblood-bench --docs 20000 --queries 25
```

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
| peak RSS | 94 MB | 118 MB | 175 MB | n/a (separate JVM) |
| wall time (whole process) | 0.23-0.28 s | 5.1-6.5 s | 3.8-4.7 s | n/a |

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
