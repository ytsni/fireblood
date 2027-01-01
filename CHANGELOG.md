## [0.1.7](https://github.com/ytsni/fireblood/compare/v0.1.6...v0.1.7) (2027-01-01)


### Bug Fixes

* keep HTTP/1.1 connections alive between requests ([456f502](https://github.com/ytsni/fireblood/commit/456f502a0ec4ecf97cf4c6a22739ccc3f06b1c65e6bf980465853d58edb139a4))
* treat a ternary with one failing branch as unknown when the condition is unknown ([61ce204](https://github.com/ytsni/fireblood/commit/61ce20404a27066d050bc82f8c700c0e4b3c2ab695389b9f6dbe69a005986336))
* use wall-clock commit timestamps for documents and read times ([28b6104](https://github.com/ytsni/fireblood/commit/28b61043d318e5832b4d7186a19fda8eab01ecdf153d056d74e5d14b12720dac))

## [0.1.6](https://github.com/ytsni/fireblood/compare/v0.1.5...v0.1.6) (2027-01-01)


### Bug Fixes

* add composite indexes and index merging to the query engine ([6361194](https://github.com/ytsni/fireblood/commit/6361194ba6ae2b16908dab09b11bcb76ca66dcb600d780bffe530e5bf3c8bdc1))
* add emulator export and seed import endpoints ([0204402](https://github.com/ytsni/fireblood/commit/0204402b872a347d8768270d14b4cfac2ff689fd169f116a999c04868d1279dd))
* add real-time listeners, WebChannel and REST streaming ([a3256c4](https://github.com/ytsni/fireblood/commit/a3256c4e396692f88ea3bd746b3746212c15e443ae77a0f40b9c316452111d83))
* address streaming review findings ([9a9d4cc](https://github.com/ytsni/fireblood/commit/9a9d4cc0bbef765969b2d397e4bc2e9b45838a00ca1f8ddb8991825f41a2a690))
* advance revision on clear and validate WebChannel reconnects ([b29dc6a](https://github.com/ytsni/fireblood/commit/b29dc6ac63fd6881fd574437c0b52a9413df64e9a56870b817aa36f43d60ba4c))
* authorize historical queries and tighten probe and stream edge cases ([e869125](https://github.com/ytsni/fireblood/commit/e86912511e85645ba85555d65e01ea85b393b86816a7665ba9ebe4792d02d5f2))
* close finished write streams and validate listen acknowledgments ([3c2b4eb](https://github.com/ytsni/fireblood/commit/3c2b4ebae366c92cfd57cfa63c99d1b7d268d1f688fb206962d6ade6cc15c3fc))
* close remaining auth, rules and transaction gaps ([4a9a2ab](https://github.com/ytsni/fireblood/commit/4a9a2ab5d77b456787dd18e117f4b7f82d7694e4adb51d2ba8fb0c0bf3522fd7))
* evaluate remaining rule literal elements after unknown ones ([2753f85](https://github.com/ytsni/fireblood/commit/2753f8545ae27006467cd87c116e4e97acda273101bf77e325f06c40ea19ae82))
* evaluate rule index expressions on unknown objects ([e672ced](https://github.com/ytsni/fireblood/commit/e672ced4e87317f6947ef513a2de7adb6041dd3b655be31b497757ffc2d4b3c6))
* evict WebChannel history in one pass and refine rule probes ([a9b6b26](https://github.com/ytsni/fireblood/commit/a9b6b26f7a1b152b81bb9c30f044ad553fea862214c864ad216fcaec8a92b302))
* harden auth, storage and security rules emulators ([c4ca6e1](https://github.com/ytsni/fireblood/commit/c4ca6e10f82949561a4ca6747028b8fcc623272d7f0fd36b43e4c40f680178ae))
* harden streaming admission, WebChannel replay and rule probes ([581402e](https://github.com/ytsni/fireblood/commit/581402e4bc5bf6259b169e66ddd3da6012547403d38889eee6945b5e6aff1cd6))
* harden streaming listeners, WebChannel and REST write rules ([ba91947](https://github.com/ytsni/fireblood/commit/ba919470b019cfbb3dd07cfef28284b4d112a01819485f8fc058fd7c91b26b5e))
* keep HTTP/1.1 connections alive between requests ([8cff980](https://github.com/ytsni/fireblood/commit/8cff9802155fa0152c40cb9b0ec659398b61d273f8c5baf9977f04a567632eaf))
* keep listeners alive on empty rule results and harden clear recovery ([f1cd47b](https://github.com/ytsni/fireblood/commit/f1cd47bb11fb915ce4a1a3e9b72855a42c259804ba31994dd4fb2e47187e32a3))
* keep rule function arguments and bare bindings unknown in probes ([1ad692a](https://github.com/ytsni/fireblood/commit/1ad692adc313a893557176c42a4480e8999374145a13bde2cde0b02291a8cbbf))
* keep WebChannel replay contiguous and validate stream protocol details ([7c5f631](https://github.com/ytsni/fireblood/commit/7c5f6313e2aa3300ccfaf647330eee741e15daf84f1ae024a00899ec0213f1d2))
* persist auth and storage emulator state across restarts ([692de98](https://github.com/ytsni/fireblood/commit/692de987fc5f3098dabb5c6e3c04cfa8f3f26303d6db38d1f03cd910b43c0630))
* persist MVCC history, real storage MD5 and gRPC compression ([6ed1f0b](https://github.com/ytsni/fireblood/commit/6ed1f0b4a88e8a5bb9245a2d5b4a3057cd32d4d8efbac29be8d7a11c24eb09ec))
* scope showMissing probe denial and keep unknown path segments ([5a8db97](https://github.com/ytsni/fireblood/commit/5a8db9798ba8b09256e199fb0ec1e4600f4ff9a063510076726e1b2208702a42))
* serve multiple projects and databases in one emulator process ([01bcc44](https://github.com/ytsni/fireblood/commit/01bcc44dfc222d8cf1213a6598d9fb51b2047f5c227e4f86410cde24f6d877c1))
* support firestore lookups from storage rules ([19cd10f](https://github.com/ytsni/fireblood/commit/19cd10f427e6b77237cd3b3f15c75d305f50d3130428504855d5245797784239))
* tighten rule probes and stream protocol validation ([ac51610](https://github.com/ytsni/fireblood/commit/ac51610b65bde8f5cb5783fb244cad0cc98e7ddda01d3a576fd345f4fd3a15cf))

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
