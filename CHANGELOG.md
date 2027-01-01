## [0.1.5](https://github.com/ytsni/fireblood/compare/v0.1.4...v0.1.5) (2027-01-01)


### Bug Fixes

* keep no-op patch semantics consistent in validation and WAL replay ([373446b](https://github.com/ytsni/fireblood/commit/373446bc983cf1737adce31db1bd8dc20d123e512e1e7058493a1c1c3e3b70ad))

## [0.1.4](https://github.com/ytsni/fireblood/compare/v0.1.3...v0.1.4) (2027-01-01)


### Bug Fixes

* harden the gRPC front and emulator concurrency ([e2bca92](https://github.com/ytsni/fireblood/commit/e2bca925fcf2d735d7167ab0ec3db8035986a2e6a9a4b1b9272dd73fa143b6fd))

## [0.1.3](https://github.com/ytsni/fireblood/compare/v0.1.2...v0.1.3) (2027-01-01)


### Bug Fixes

* support kindless queries for recursive delete ([4574fd8](https://github.com/ytsni/fireblood/commit/4574fd8b92de0e648172023e45a96a2961f7c2acfbe4477323436fa4d6b7f7a9))

## [0.1.2](https://github.com/ytsni/fireblood/compare/v0.1.1...v0.1.2) (2027-01-01)


### Bug Fixes

* harden emulator write validation, transactions and HTTP deadlines ([afe94ea](https://github.com/ytsni/fireblood/commit/afe94ea43c3dac5ad9c53e374bd5cf77cc2f161920fb81b572d52710a5bb040e))

## [0.1.1](https://github.com/ytsni/fireblood/compare/v0.1.0...v0.1.1) (2027-01-01)


### Bug Fixes

* require verify preconditions and report verify update times ([aecaae5](https://github.com/ytsni/fireblood/commit/aecaae5af8175f64d81b7033215382ff299b271b32dddf7ae80783fd1036bcc0))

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
