# Benchmarks

## Methodology

The workload is specified in `WORKLOAD.md`: splitmix64 from
`0x123456789abcdef0`, 20,000 orders, 2,000 customers and 6,000 items (28,000
documents), 26 query shapes, `value_key` result digests and a JSON report.

- Each shape runs 25 timed iterations; the reported median is the median of
  those iterations, with p99 and min also recorded.
- Each process run is repeated 3 times; the tables show the median of the 3
  process runs.
- All implementations time the document-returning query call.
- `fireblood` is in-memory.
- `Firenook (memory)` is the Rust reference implementation's in-memory store;
  `Firenook (disk)` is its disk-backed store (the production path).
- `Firestore emulator` is the official Firestore emulator (Java), driven over
  gRPC by `bench/emulator/run.mjs` using `@google-cloud/firestore`. Ingest
  uses batched `Set` writes of 500 documents per batch; queries use the
  standard Node client calls (`where`, `orderBy`, `limit`, `offset`,
  `startAfter`, `count`, `getAll`, `select`, `runTransaction`).
- Timings are wall-clock on a shared Apple Silicon host, so absolute numbers
  move with host load; the ratios compare runs taken back to back. The
  emulator runs were taken while the host load average was 38-58, which
  inflates its absolute numbers.
- The emulator's wall time is the whole `firebase emulators:exec` invocation
  (emulator startup, the Node harness, and shutdown); the harness alone took
  169 s. Its peak RSS is the emulator JVM's resident size sampled every 200 ms
  with `proc_pid_rusage` during the run.
- Raw reports are in `bench/results/` (`fb20000_*.json` for fireblood,
  `rm20000_*.json` for Firenook memory, `rd20000_*.json` for Firenook disk,
  `fe20000_*.json` for the Firestore emulator).

## Per-shape results (20,000 docs, 25 timed runs per shape)

| shape | fireblood (us) | Firenook memory (us) | Firenook disk (us) | Firestore emulator (us) | fireblood vs Firenook memory | fireblood vs Firenook disk | fireblood vs emulator | count |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `id_in_10` | 4.46 | 12.29 | 20.54 | 1185295.6 | 2.76x | 4.61x | 265821x | 10 |
| `collection_limit_1` | 0.29 | 2891.0 | 1.88 | 163612.3 | 9900.83x | 6.42x | 560316x | 1 |
| `small_eq_string` | 3.83 | 312.3 | 20.62 | 14600.0 | 81.47x | 5.38x | 3809x | 20 |
| `count_collection` | <0.1 | 0.17 | 2392.4 | 164403.6 | 4.07x | 58350.61x | 4009845x | 20000 |
| `array_contains` | 10.21 | 2889.0 | 48.17 | 464621.5 | 283.01x | 4.72x | 45515x | 20 |
| `orderby_int_limit_20` | 6.08 | 12709.1 | 26.67 | 89639.0 | 2088.94x | 4.38x | 14734x | 20 |
| `range_int_limit_20` | 6.54 | 10705.2 | 28.79 | 82346.0 | 1636.39x | 4.40x | 12587x | 20 |
| `eq_bool_limit_20` | 5.75 | 2829.3 | 27.29 | 166601.1 | 492.05x | 4.75x | 28974x | 20 |
| `eq_plus_orderby` | 8.88 | 9960.9 | 381.2 | 128306.2 | 1122.36x | 42.95x | 14457x | 20 |
| `five_cursor_pages` | 33.92 | 71147.1 | 153.8 | 468162.0 | 2097.74x | 4.53x | 13804x | 100 |
| `eq_string_field` | 3.29 | 9384.3 | 14.75 | 196209.5 | 2850.64x | 4.48x | 59602x | 10 |
| `array_contains_any_5` | 7.12 | 3198.3 | 30.62 | 2343856.1 | 448.89x | 4.30x | 328962x | 20 |
| `second_collection_array_contains_orderby` | 8.58 | 1008.6 | 58.12 | 14895.2 | 117.51x | 6.77x | 1735x | 20 |
| `orderby_timestamp_desc_limit_20` | 6.04 | 14901.5 | 28.38 | 85929.6 | 2466.31x | 4.70x | 14222x | 20 |
| `collection_group_limit_20` | 2.88 | 989.2 | 13.38 | 41360.2 | 344.06x | 4.65x | 14386x | 20 |
| `count_eq_bool` | <0.1 | 11049.8 | 7625.9 | 164366.3 | 133129.52x | 91878.51x | 1980317x | 9969 |
| `offset_1000_limit_20` | 40.33 | 16769.3 | 1205.6 | 77189.6 | 415.77x | 29.89x | 1914x | 20 |
| `collection_limit_100` | 30.46 | 3708.0 | 129.1 | 163722.6 | 121.74x | 4.24x | 5375x | 100 |
| `second_collection_eq_bool_limit_50` | 9.67 | 426.5 | 47.50 | 14239.7 | 44.12x | 4.91x | 1473x | 50 |
| `second_collection_eq_plus_neq` | 11.21 | 2303.1 | 187.2 | 15537.0 | 205.47x | 16.71x | 1386x | 50 |
| `listener_first_snapshot_20` | 6.33 | 3386.0 | 31.79 | 197545.2 | 534.65x | 5.02x | 31193x | 20 |
| `batch_get_50` | 22.83 | 154.3 | 238.6 | 4649.2 | 6.76x | 10.45x | 204x | 50 |
| `get_one_by_id` | 0.25 | 0.17 | 0.96 | 2950.6 | 0.67x | 3.83x | 11802x | 1 |
| `write_then_delete` | 1.38 | 23.50 | 117.6 | 4029.9 | 17.09x | 85.52x | 2931x | 1 |
| `transaction_read_modify_write` | 1.21 | 12.25 | 44.83 | 6499.2 | 10.13x | 37.08x | 5376x | 1 |
| `ids_only_limit_500` | 165.4 | 3454.9 | 710.5 | 168420.7 | 20.89x | 4.30x | 1018x | 500 |

## Ingest and memory

| metric | fireblood | Firenook memory | Firenook disk | Firestore emulator |
| --- | ---: | ---: | ---: | ---: |
| ingest (28,000 docs) | 74.6 ms | 313.3 ms | 3402.4 ms | 1804.4 ms |
| ingest docs/s | 375,152 | 89,368 | 8,229 | 15,518 |
| peak RSS | 94 MB | 118 MB | 175 MB | 1,245 MB (JVM) |
| wall time (whole process) | 0.23-0.28 s | 5.1-6.5 s | 3.8-4.7 s | 174 s (169 s harness) |

## Parity

All four runs agree on every digest and count:

- ingest digest `10d8a512e155bee5`
- store digest `1e3bf028ee3795e2`
- all 26 shape digests and counts identical (including `eq_string_field` count
  10 and `count_eq_bool` count 9969)

The Firestore emulator run is the conformance check: the same workload,
generated by `bench/emulator/run.mjs` and executed through the official
Firestore emulator, produces the same document, query and store digests as
fireblood and Firenook.

## Reading the numbers

- Fireblood's in-memory store wins on every index-backed shape (ordered walk,
  equality buckets, collection-group scan) and on ingest, because it avoids
  disk encoding and full-collection scans.
- Firenook's disk store is the closest comparison: it is within 4-7x on most
  shapes and 30-85x on the write and offset shapes.
- The Firestore emulator is a separate Java process reached over gRPC, so
  every shape pays a network round trip plus emulator query planning; its
  absolute numbers are also inflated by the host load during the run. The
  comparison is about order of magnitude, not a like-for-like in-process
  measurement.
- `collection_limit_1` is at the clock's resolution (41.67 ns granularity); it
  reads the first stored path directly, while Firenook disk seeks its ordered
  `__name__` index and Firenook memory scans the collection.
- `get_one_by_id` is the only shape where Firenook memory is slightly faster
  (0.17 us vs 0.25 us); both are near the timer's resolution.
- `transaction_read_modify_write` is fast because `apply_set` diffs fields and
  only touches index entries whose value changed, and a no-op set leaves the
  document untouched.
- `batch_get_50` and `id_in_10` resolve `__name__` filters directly from the
  named candidates without re-evaluating the name filter per candidate.
- Fireblood's peak RSS is lower than both Firenook stores: `Value` is 32 bytes
  (maps are boxed), `IndexEntry` is 56 bytes, and the workload generator
  pre-sizes its maps and vectors.
