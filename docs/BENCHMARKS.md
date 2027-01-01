# Benchmarks

## Methodology

The workload is specified in `WORKLOAD.md`: splitmix64 from
`0x123456789abcdef0`, 20,000 orders, 2,000 customers and 6,000 items (28,000
documents), 26 query shapes, `value_key` result digests and a JSON report.

- Each shape runs 25 timed iterations; the reported median is the median of
  those iterations, with p99 and min also recorded.
- Each process run is repeated 3 times; the tables show the median of the 3
  process runs.
- Both implementations time the document-returning `execute` call.
- `fireblood` is in-memory; `Rust reference (memory)` is an in-memory store;
  `Rust reference (disk)` is a disk-backed store (the production path).
- Timings are wall-clock on a shared Apple Silicon host, so absolute numbers
  move with host load; the ratios compare runs taken back to back.
- Raw reports are in `bench/results/` (`fb20000_*.json` for fireblood,
  `rm20000_*.json` for the Rust in-memory reference, `rd20000_*.json` for the
  Rust disk reference).

## Per-shape results (20,000 docs, 25 timed runs per shape)

| shape | fireblood median (us) | Rust memory median (us) | Rust disk median (us) | fireblood vs Rust memory | fireblood vs Rust disk | count |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `id_in_10` | 4.46 | 12.3 | 20.5 | 2.76x | 4.61x | 10 |
| `collection_limit_1` | 0.29 | 2891.0 | 1.88 | 9900.83x | 6.42x | 1 |
| `small_eq_string` | 3.83 | 312.3 | 20.6 | 81.47x | 5.38x | 20 |
| `count_collection` | <0.1 | 0.17 | 2392.4 | 4.07x | 58350.61x | 20000 |
| `array_contains` | 10.2 | 2889.0 | 48.2 | 283.01x | 4.72x | 20 |
| `orderby_int_limit_20` | 6.08 | 12709.1 | 26.7 | 2088.94x | 4.38x | 20 |
| `range_int_limit_20` | 6.54 | 10705.2 | 28.8 | 1636.39x | 4.40x | 20 |
| `eq_bool_limit_20` | 5.75 | 2829.3 | 27.3 | 492.05x | 4.75x | 20 |
| `eq_plus_orderby` | 8.88 | 9960.9 | 381.2 | 1122.36x | 42.95x | 20 |
| `five_cursor_pages` | 33.9 | 71147.1 | 153.8 | 2097.74x | 4.53x | 100 |
| `eq_string_field` | 3.29 | 9384.3 | 14.8 | 2850.64x | 4.48x | 10 |
| `array_contains_any_5` | 7.12 | 3198.3 | 30.6 | 448.89x | 4.30x | 20 |
| `second_collection_array_contains_orderby` | 8.58 | 1008.6 | 58.1 | 117.51x | 6.77x | 20 |
| `orderby_timestamp_desc_limit_20` | 6.04 | 14901.5 | 28.4 | 2466.31x | 4.70x | 20 |
| `collection_group_limit_20` | 2.88 | 989.2 | 13.4 | 344.06x | 4.65x | 20 |
| `count_eq_bool` | <0.1 | 11049.8 | 7625.9 | 133129.52x | 91878.51x | 9969 |
| `offset_1000_limit_20` | 40.3 | 16769.3 | 1205.6 | 415.77x | 29.89x | 20 |
| `collection_limit_100` | 30.5 | 3708.0 | 129.1 | 121.74x | 4.24x | 100 |
| `second_collection_eq_bool_limit_50` | 9.67 | 426.5 | 47.5 | 44.12x | 4.91x | 50 |
| `second_collection_eq_plus_neq` | 11.2 | 2303.1 | 187.2 | 205.47x | 16.71x | 50 |
| `listener_first_snapshot_20` | 6.33 | 3386.0 | 31.8 | 534.65x | 5.02x | 20 |
| `batch_get_50` | 22.8 | 154.3 | 238.6 | 6.76x | 10.45x | 50 |
| `get_one_by_id` | 0.25 | 0.17 | 0.96 | 0.67x | 3.83x | 1 |
| `write_then_delete` | 1.38 | 23.5 | 117.6 | 17.09x | 85.52x | 1 |
| `transaction_read_modify_write` | 1.21 | 12.2 | 44.8 | 10.13x | 37.08x | 1 |
| `ids_only_limit_500` | 165.4 | 3454.9 | 710.5 | 20.89x | 4.30x | 500 |

## Ingest and memory

| metric | fireblood | Rust memory | Rust disk |
| --- | ---: | ---: | ---: |
| ingest (28,000 docs) | 74.6 ms | 313.3 ms | 3402.4 ms |
| ingest docs/s | 375,152 | 89,368 | 8,229 |
| peak RSS | 94 MB | 118 MB | 175 MB |
| wall time (whole process) | 0.23-0.28 s | 5.1-6.5 s | 3.8-4.7 s |

## Parity

All three runs agree on every digest and count:

- ingest digest `10d8a512e155bee5`
- store digest `1e3bf028ee3795e2`
- all 26 shape digests and counts identical (including `eq_string_field` count
  10 and `count_eq_bool` count 9969)

## Reading the numbers

- Fireblood's in-memory store wins on every index-backed shape (ordered walk,
  equality buckets, collection-group scan) and on ingest, because it avoids
  disk encoding and full-collection scans.
- `collection_limit_1` is at the clock's resolution (41.67 ns granularity); it
  reads the first stored path directly, while the disk reference seeks its
  ordered `__name__` index and the memory reference scans the collection.
- `get_one_by_id` is the only shape where the Rust memory reference is slightly
  faster (0.17 us vs 0.25 us); both are near the timer's resolution.
- `transaction_read_modify_write` is fast because `apply_set` diffs fields and
  only touches index entries whose value changed, and a no-op set leaves the
  document untouched.
- `batch_get_50` and `id_in_10` resolve `__name__` filters directly from the
  named candidates without re-evaluating the name filter per candidate.
- Fireblood's peak RSS is lower than both reference stores: `Value` is 32 bytes
  (maps are boxed), `IndexEntry` is 56 bytes, and the workload generator
  pre-sizes its maps and vectors.
