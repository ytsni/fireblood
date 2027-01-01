# Fireblood benchmark workload

The benchmark harness generates the same documents, runs the same query shapes and
prints the same JSON on every run, so result digests can be compared byte for byte
across runs and implementations.

## PRNG

`splitmix64` over wrapping `u64`:

```
state = state + 0x9e3779b97f4a7c15
z = state
z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9
z = (z ^ (z >> 27)) * 0x94d049bb133111eb
return z ^ (z >> 31)
```

The generator starts at `state = 0x123456789abcdef0`. Every `next()` advances the
state and returns the mixed value. All arithmetic wraps modulo 2^64.

## Documents

`N` orders in collection `orders`, id = 6-digit zero-padded index (`000000`..`N-1`).
For each order, draw values in this exact order (each `r` is one `next()`):

| field | value |
| --- | --- |
| `customer` | `"cust-"` + 4-digit zero-padded `r % 2000` |
| `status` | `["pending","paid","shipped","cancelled"][r % 4]` |
| `total` | `Integer(r % 100000)` |
| `quantity` | `Integer(1 + r % 20)` |
| `active` | `Boolean(r % 2 == 0)` |
| `created` | `Timestamp(1700000000 + (r % 1000000), 0)` |
| `region` | `["us","eu","ap","sa"][r % 4]` |
| `tags` | array of `1 + (r % 5)` strings: for each element draw `x = next()`, `["alpha","beta","gamma","delta","epsilon","zeta","eta","theta"][x % 8]` |
| `note` | `"note-"` + 16 lowercase hex digits of `next()` + `"-"` + 16 lowercase hex digits of `next()` |
| `nested` | map `{ "tier": Integer(next() % 5), "code": "c" + decimal(next() % 100) }` |

`M = N / 10` customers in collection `customers`, id = `"c"` + 6-digit zero-padded index.
For each customer, draw in this order:

| field | value |
| --- | --- |
| `name` | `"Customer "` + decimal index |
| `active` | `Boolean(index % 2 == 0)` |
| `tier` | `Integer(index % 5)` |
| `region` | `["us","eu","ap","sa"][index % 4]` |
| `created` | `Timestamp(1700000000 + index * 7, 0)` |
| `tags` | array of `1 + (index % 3)` strings: for each element draw `x = next()`, `["alpha","beta","gamma","delta","epsilon","zeta","eta","theta"][x % 8]` |

For every order whose index `i % 10 == 0`, add 3 items in subcollection
`orders/{order_id}/items/{j}` (`j` = 0, 1, 2), drawing in this order:

| field | value |
| --- | --- |
| `sku` | `"sku-"` + decimal(`next() % 50`) |
| `qty` | `Integer(1 + next() % 5)` |
| `price` | `Integer(next() % 1000)` |

All documents are written with `Set` (create-or-replace) in this order: all orders,
then all customers, then all items (order by order, item 0..2).

## Query shapes

Each shape runs `Q` timed iterations after one warmup. `orders` = collection `orders`,
`customers` = collection `customers`. Query shapes time the document-returning
`execute` call (paths plus documents), not a path-only variant.

| # | name | query |
| --- | --- | --- |
| 1 | `id_in_10` | orders, `__name__ in` 10 references `orders/000000`, `orders/000100`, ..., `orders/000900` |
| 2 | `collection_limit_1` | orders, limit 1 |
| 3 | `small_eq_string` | customers, `region == "eu"`, limit 20 |
| 4 | `count_collection` | count() of orders |
| 5 | `array_contains` | orders, `tags array-contains "gamma"`, limit 20 |
| 6 | `orderby_int_limit_20` | orders, orderBy `total` asc, limit 20 |
| 7 | `range_int_limit_20` | orders, `total >= 50000`, orderBy `total` asc, limit 20 |
| 8 | `eq_bool_limit_20` | orders, `active == true`, limit 20 |
| 9 | `eq_plus_orderby` | orders, `status == "paid"`, orderBy `total` desc, limit 20 |
| 10 | `five_cursor_pages` | orders, orderBy `total` asc, limit 20, 5 pages: first page no cursor, each next page `start_after([last_total, last_path_ref])` |
| 11 | `eq_string_field` | orders, `customer == "cust-0123"`, limit 20 |
| 12 | `array_contains_any_5` | orders, `tags array-contains-any ["alpha","beta","gamma","delta","epsilon"]`, limit 20 |
| 13 | `second_collection_array_contains_orderby` | customers, `tags array-contains "alpha"`, orderBy `created` desc, limit 20 |
| 14 | `orderby_timestamp_desc_limit_20` | orders, orderBy `created` desc, limit 20 |
| 15 | `collection_group_limit_20` | collection group `items`, limit 20 |
| 16 | `count_eq_bool` | count() of orders where `active == true` |
| 17 | `offset_1000_limit_20` | orders, orderBy `total` asc, offset 1000, limit 20 |
| 18 | `collection_limit_100` | orders, limit 100 |
| 19 | `second_collection_eq_bool_limit_50` | customers, `active == true`, limit 50 |
| 20 | `second_collection_eq_plus_neq` | customers, `active == true` AND `region != "eu"`, limit 50 |
| 21 | `listener_first_snapshot_20` | orders, `status == "paid"`, limit 20 (one snapshot read) |
| 22 | `batch_get_50` | orders, `__name__ in` 50 references `orders/000000`, `orders/000200`, ..., `orders/009800` |
| 23 | `get_one_by_id` | get `orders/000123` |
| 24 | `write_then_delete` | set `orders/bench-tmp` (fields: `total: Integer(1)`, `status: "pending"`), then delete it |
| 25 | `transaction_read_modify_write` | read `orders/000042`, set `total = total + 1`, write it back |
| 26 | `ids_only_limit_500` | orders, select `__name__`, limit 500 |

For `five_cursor_pages`, the cursor values are `[Integer(total of last doc), Reference("projects/demo-project/databases/(default)/documents/" + last path)]`.

## Digest

`value_key(v)`:

- Null `n`; Boolean `bt`/`bf`
- Integer `i` + decimal
- Double: NaN `nan`; `0.0`/`-0.0` `i0`; integral in `[-2^63, 2^63)` `i` + decimal; else `d` + 16 lowercase hex digits of IEEE-754 bits
- Timestamp `t` + seconds + `:` + nanos
- String `s` + lowercase hex of the first 1,500 UTF-8 bytes
- Bytes `b` + lowercase hex of the first 1,500 bytes
- Reference `r` + canonical resource path (each `__idN__` segment rewritten to `__id` + decimal integer + `__`)
- GeoPoint `g` + double_key(lat) + `:` + double_key(lng)
- Array `a[` + for each element `len(key)` + `:` + key + `]`
- Vector `v[` + for each element `len(double_key)` + `:` + double_key + `]`
- Map `m{` + keys sorted by UTF-8 bytes, each `len(key)` + `:` + hex(key) + `len(value_key)` + `:` + value_key + `}`

A document digest line is `path + "=" + value_key(Map(fields)) + "\n"` (fields as a Map value).
The result digest is FNV-1a 64 (offset `0xcbf29ce484222325`, prime `0x100000001b3`) over
the concatenation of the result lines in result order, printed as 16 lowercase hex digits.
For count shapes the digest is FNV-1a over `"count=" + decimal(count) + "\n"`.
For `ids_only_limit_500` the line is `path + "\n"` (projected fields are the name only).
For `get_one_by_id` the line is `path + "=" + value_key(Map(fields)) + "\n"` (or `"missing\n"`).
For `write_then_delete` and `transaction_read_modify_write` the digest is FNV-1a over
`"ok\n"` after the operation completes.

## Output JSON

One JSON object on stdout:

```json
{
  "impl": "fireblood-memory",
  "docs": 20000,
  "queries": 25,
  "ingest": { "total_ns": 0, "docs_per_s": 0, "digest": "0000000000000000" },
  "shapes": [
    { "name": "id_in_10", "runs": 25, "median_ns": 0, "p99_ns": 0, "min_ns": 0, "count": 10, "digest": "0000000000000000" }
  ],
  "store_digest": "0000000000000000"
}
```

`median_ns` is the median of the timed runs, `p99_ns` the nearest-rank 99th percentile
(sorted index `ceil(0.99 * runs) - 1`), `min_ns` the minimum. `count` is the number of
results (or the count for count shapes). `ingest.docs_per_s` is the number of documents
written (orders + customers + items) divided by `ingest.total_ns`. `store_digest` is
FNV-1a over every stored document line in resource-path order (orders, customers, items
interleaved by path order).
