// Runs the Fireblood benchmark workload (docs/WORKLOAD.md) against the
// official Firestore emulator and prints the same JSON report as the
// fireblood harness, so digests compare byte for byte.
//
// Usage:
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node bench/emulator/run.mjs \
//     [--docs N] [--queries Q] [--impl LABEL] [--batch B]

import { Firestore, FieldPath, Timestamp, DocumentReference, GeoPoint } from '@google-cloud/firestore';

const MASK = (1n << 64n) - 1n;
const SEED = 0x123456789abcdef0n;
const PROJECT = 'demo-project';
const DATABASE = '(default)';

function splitmixNext(state) {
  state = (state + 0x9e3779b97f4a7c15n) & MASK;
  let z = state;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK;
  return [state, z ^ (z >> 31n)];
}

function pad(n, width) {
  return n.toString().padStart(width, '0');
}

function hex16(x) {
  return x.toString(16).padStart(16, '0');
}

const STATUS = ['pending', 'paid', 'shipped', 'cancelled'];
const REGION = ['us', 'eu', 'ap', 'sa'];
const TAGS = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta'];

function generateDocuments(docs) {
  let state = SEED;
  const next = () => {
    const [s, v] = splitmixNext(state);
    state = s;
    return v;
  };
  const out = [];
  for (let index = 0; index < docs; index++) {
    const customer = 'cust-' + pad(next() % 2000n, 4);
    const status = STATUS[Number(next() % 4n)];
    const total = Number(next() % 100000n);
    const quantity = 1 + Number(next() % 20n);
    const active = next() % 2n === 0n;
    const created = new Timestamp(Number(1700000000n + (next() % 1000000n)), 0);
    const region = REGION[Number(next() % 4n)];
    const tagCount = 1 + Number(next() % 5n);
    const tags = [];
    for (let t = 0; t < tagCount; t++) tags.push(TAGS[Number(next() % 8n)]);
    const high = next();
    const low = next();
    const note = 'note-' + hex16(high) + '-' + hex16(low);
    const tier = Number(next() % 5n);
    const code = 'c' + (next() % 100n).toString();
    out.push({
      path: 'orders/' + pad(index, 6),
      fields: {
        customer,
        status,
        total,
        quantity,
        active,
        created,
        region,
        tags,
        note,
        nested: { tier, code },
      },
    });
  }
  const customers = Math.floor(docs / 10);
  for (let index = 0; index < customers; index++) {
    const name = 'Customer ' + index;
    const active = index % 2 === 0;
    const tier = index % 5;
    const region = REGION[index % 4];
    const created = new Timestamp(1700000000 + index * 7, 0);
    const tagCount = 1 + (index % 3);
    const tags = [];
    for (let t = 0; t < tagCount; t++) tags.push(TAGS[Number(next() % 8n)]);
    out.push({
      path: 'customers/c' + pad(index, 6),
      fields: { name, active, tier, region, created, tags },
    });
  }
  for (let index = 0; index < docs; index++) {
    if (index % 10 !== 0) continue;
    for (let item = 0; item < 3; item++) {
      const sku = 'sku-' + (next() % 50n).toString();
      const qty = 1 + Number(next() % 5n);
      const price = Number(next() % 1000n);
      out.push({
        path: 'orders/' + pad(index, 6) + '/items/' + item,
        fields: { sku, qty, price },
      });
    }
  }
  return out;
}

// --- digest helpers (mirror src/value.blood and bench/workload.blood) ---

function hexBytes(buf, limit) {
  const n = Math.min(buf.length, limit);
  let s = '';
  for (let i = 0; i < n; i++) s += buf[i].toString(16).padStart(2, '0');
  return s;
}

function doubleKey(d) {
  if (Number.isNaN(d)) return 'nan';
  if (d === 0) return 'i0';
  if (d >= -9223372036854775808 && d < 9223372036854775808 && Math.trunc(d) === d) {
    return 'i' + BigInt(d).toString();
  }
  const buf = new ArrayBuffer(8);
  new DataView(buf).setFloat64(0, d, false);
  const bits = new DataView(buf).getBigUint64(0, false);
  return 'd' + hex16(bits);
}

function canonicalResourcePath(path) {
  return path
    .split('/')
    .map((seg) => {
      const m = /^__id(\d+)__$/.exec(seg);
      return m ? '__id' + BigInt(m[1]).toString() + '__' : seg;
    })
    .join('/');
}

function valueKey(v) {
  if (v === null || v === undefined) return 'n';
  if (typeof v === 'boolean') return v ? 'bt' : 'bf';
  if (typeof v === 'number') {
    if (Number.isInteger(v)) return 'i' + BigInt(v).toString();
    return doubleKey(v);
  }
  if (typeof v === 'bigint') return 'i' + v.toString();
  if (typeof v === 'string') return 's' + hexBytes(Buffer.from(v, 'utf8'), 1500);
  if (v instanceof Timestamp) return 't' + v.seconds + ':' + v.nanoseconds;
  if (Buffer.isBuffer(v) || v instanceof Uint8Array) return 'b' + hexBytes(Buffer.from(v), 1500);
  if (v instanceof DocumentReference) return 'r' + canonicalResourcePath(v.path);
  if (v instanceof GeoPoint) return 'g' + doubleKey(v.latitude) + ':' + doubleKey(v.longitude);
  if (Array.isArray(v)) {
    let s = 'a[';
    for (const item of v) {
      const k = valueKey(item);
      s += k.length + ':' + k;
    }
    return s + ']';
  }
  if (typeof v === 'object') return valueKeyMap(v);
  throw new Error('unsupported value: ' + String(v));
}

function valueKeyMap(obj) {
  const keys = Object.keys(obj).sort((a, b) => Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8')));
  let s = 'm{';
  for (const k of keys) {
    const kb = Buffer.from(k, 'utf8');
    const vk = valueKey(obj[k]);
    s += kb.length + ':' + hexBytes(kb, kb.length) + vk.length + ':' + vk;
  }
  return s + '}';
}

function documentLine(path, data) {
  return path + '=' + valueKeyMap(data) + '\n';
}

function fnv1a(str) {
  let hash = 0xcbf29ce484222325n;
  const bytes = Buffer.from(str, 'utf8');
  for (const b of bytes) {
    hash ^= BigInt(b);
    hash = (hash * 0x100000001b3n) & MASK;
  }
  return hex16(hash);
}

function compareResourcePaths(a, b) {
  const pa = a.split('/');
  const pb = b.split('/');
  const n = Math.min(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const ma = /^__id(\d+)__$/.exec(pa[i]);
    const mb = /^__id(\d+)__$/.exec(pb[i]);
    if (ma && mb) {
      const na = BigInt(ma[1]);
      const nb = BigInt(mb[1]);
      if (na !== nb) return na < nb ? -1 : 1;
    } else {
      const c = Buffer.compare(Buffer.from(pa[i], 'utf8'), Buffer.from(pb[i], 'utf8'));
      if (c !== 0) return c < 0 ? -1 : 1;
    }
  }
  return pa.length - pb.length;
}

// --- report helpers ---

function finishShape(name, times, count, input) {
  times.sort((a, b) => a - b);
  const runs = times.length;
  const median = runs % 2 === 1 ? times[(runs - 1) / 2] : Math.floor((times[runs / 2 - 1] + times[runs / 2]) / 2);
  const p99Index = Math.floor((99 * runs + 99) / 100) - 1;
  return {
    name,
    runs,
    median_ns: median,
    p99_ns: times[p99Index],
    min_ns: times[0],
    count,
    digest: fnv1a(input),
  };
}

async function timed(fn) {
  const t0 = process.hrtime.bigint();
  const res = await fn();
  return { res, ns: Number(process.hrtime.bigint() - t0) };
}

async function runShape(name, queries, fn) {
  await fn();
  const times = [];
  let lastCount = 0;
  let lastInput = '';
  for (let i = 0; i < queries; i++) {
    const r = await fn();
    times.push(r.elapsedNs);
    lastCount = r.count;
    lastInput = r.input;
  }
  return finishShape(name, times, lastCount, lastInput);
}

function docsResult(snaps) {
  let input = '';
  for (const s of snaps) input += documentLine(s.ref.path, s.data());
  return { count: snaps.length, input };
}

function idsResult(snaps) {
  let input = '';
  for (const s of snaps) input += s.ref.path + '\n';
  return { count: snaps.length, input };
}

function countResult(n) {
  return { count: n, input: 'count=' + n + '\n' };
}

// --- main ---

function parseArgs(argv) {
  const opts = { docs: 20000, queries: 25, impl: 'firestore-emulator', batch: 500 };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const eq = arg.indexOf('=');
    const flag = eq >= 0 ? arg.slice(0, eq) : arg;
    const value = eq >= 0 ? arg.slice(eq + 1) : argv[++i];
    if (flag === '--docs') opts.docs = Number(value);
    else if (flag === '--queries') opts.queries = Number(value);
    else if (flag === '--impl') opts.impl = value;
    else if (flag === '--batch') opts.batch = Number(value);
    else throw new Error('unknown argument: ' + flag);
  }
  if (!Number.isInteger(opts.docs) || opts.docs <= 0) throw new Error('--docs must be positive');
  if (!Number.isInteger(opts.queries) || opts.queries <= 0) throw new Error('--queries must be positive');
  if (!Number.isInteger(opts.batch) || opts.batch <= 0) throw new Error('--batch must be positive');
  return opts;
}

async function readAll(db) {
  const [orders, customers, items] = await Promise.all([
    db.collection('orders').get(),
    db.collection('customers').get(),
    db.collectionGroup('items').get(),
  ]);
  const all = [...orders.docs, ...customers.docs, ...items.docs];
  all.sort((a, b) => compareResourcePaths(a.ref.path, b.ref.path));
  return all;
}

function storeDigest(snaps) {
  let input = '';
  for (const s of snaps) input += documentLine(s.ref.path, s.data());
  return fnv1a(input);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const db = new Firestore({ projectId: PROJECT });
  const generated = generateDocuments(opts.docs);

  const ingestStart = process.hrtime.bigint();
  for (let i = 0; i < generated.length; i += opts.batch) {
    const batch = db.batch();
    for (const g of generated.slice(i, i + opts.batch)) batch.set(db.doc(g.path), g.fields);
    await batch.commit();
  }
  const ingestNs = Number(process.hrtime.bigint() - ingestStart);

  const afterIngest = await readAll(db);
  const ingestDigest = storeDigest(afterIngest);

  const shapes = [];
  const orders = db.collection('orders');
  const customers = db.collection('customers');

  // 1. id_in_10
  {
    const ids = [];
    for (let i = 0; i < 10; i++) ids.push(pad(i * 100, 6));
    const q = orders.where(FieldPath.documentId(), 'in', ids);
    shapes.push(await runShape('id_in_10', opts.queries, async () => {
      const { res, ns } = await timed(() => q.get());
      return { ...docsResult(res.docs), elapsedNs: ns };
    }));
  }

  // 2. collection_limit_1
  shapes.push(await runShape('collection_limit_1', opts.queries, async () => {
    const { res, ns } = await timed(() => orders.limit(1).get());
    return { ...docsResult(res.docs), elapsedNs: ns };
  }));

  // 3. small_eq_string
  shapes.push(await runShape('small_eq_string', opts.queries, async () => {
    const { res, ns } = await timed(() => customers.where('region', '==', 'eu').limit(20).get());
    return { ...docsResult(res.docs), elapsedNs: ns };
  }));

  // 4. count_collection
  shapes.push(await runShape('count_collection', opts.queries, async () => {
    const { res, ns } = await timed(() => orders.count().get());
    return { ...countResult(res.data().count), elapsedNs: ns };
  }));

  // 5. array_contains
  shapes.push(await runShape('array_contains', opts.queries, async () => {
    const { res, ns } = await timed(() => orders.where('tags', 'array-contains', 'gamma').limit(20).get());
    return { ...docsResult(res.docs), elapsedNs: ns };
  }));

  // 6. orderby_int_limit_20
  shapes.push(await runShape('orderby_int_limit_20', opts.queries, async () => {
    const { res, ns } = await timed(() => orders.orderBy('total', 'asc').limit(20).get());
    return { ...docsResult(res.docs), elapsedNs: ns };
  }));

  // 7. range_int_limit_20
  shapes.push(await runShape('range_int_limit_20', opts.queries, async () => {
    const { res, ns } = await timed(() => orders.where('total', '>=', 50000).orderBy('total', 'asc').limit(20).get());
    return { ...docsResult(res.docs), elapsedNs: ns };
  }));

  // 8. eq_bool_limit_20
  shapes.push(await runShape('eq_bool_limit_20', opts.queries, async () => {
    const { res, ns } = await timed(() => orders.where('active', '==', true).limit(20).get());
    return { ...docsResult(res.docs), elapsedNs: ns };
  }));

  // 9. eq_plus_orderby
  shapes.push(await runShape('eq_plus_orderby', opts.queries, async () => {
    const { res, ns } = await timed(() => orders.where('status', '==', 'paid').orderBy('total', 'desc').limit(20).get());
    return { ...docsResult(res.docs), elapsedNs: ns };
  }));

  // 10. five_cursor_pages
  shapes.push(await runShape('five_cursor_pages', opts.queries, async () => {
    const base = orders.orderBy('total', 'asc').limit(20);
    let cursor = null;
    let input = '';
    let count = 0;
    let elapsed = 0;
    for (let page = 0; page < 5; page++) {
      const q = cursor ? base.startAfter(cursor) : base;
      const { res, ns } = await timed(() => q.get());
      elapsed += ns;
      if (res.empty) break;
      for (const doc of res.docs) {
        input += documentLine(doc.ref.path, doc.data());
        count++;
      }
      cursor = res.docs[res.docs.length - 1];
    }
    return { count, input, elapsedNs: elapsed };
  }));

  // 11. eq_string_field
  shapes.push(await runShape('eq_string_field', opts.queries, async () => {
    const { res, ns } = await timed(() => orders.where('customer', '==', 'cust-0123').limit(20).get());
    return { ...docsResult(res.docs), elapsedNs: ns };
  }));

  // 12. array_contains_any_5
  shapes.push(await runShape('array_contains_any_5', opts.queries, async () => {
    const { res, ns } = await timed(() => orders.where('tags', 'array-contains-any', ['alpha', 'beta', 'gamma', 'delta', 'epsilon']).limit(20).get());
    return { ...docsResult(res.docs), elapsedNs: ns };
  }));

  // 13. second_collection_array_contains_orderby
  shapes.push(await runShape('second_collection_array_contains_orderby', opts.queries, async () => {
    const { res, ns } = await timed(() => customers.where('tags', 'array-contains', 'alpha').orderBy('created', 'desc').limit(20).get());
    return { ...docsResult(res.docs), elapsedNs: ns };
  }));

  // 14. orderby_timestamp_desc_limit_20
  shapes.push(await runShape('orderby_timestamp_desc_limit_20', opts.queries, async () => {
    const { res, ns } = await timed(() => orders.orderBy('created', 'desc').limit(20).get());
    return { ...docsResult(res.docs), elapsedNs: ns };
  }));

  // 15. collection_group_limit_20
  shapes.push(await runShape('collection_group_limit_20', opts.queries, async () => {
    const { res, ns } = await timed(() => db.collectionGroup('items').limit(20).get());
    return { ...docsResult(res.docs), elapsedNs: ns };
  }));

  // 16. count_eq_bool
  shapes.push(await runShape('count_eq_bool', opts.queries, async () => {
    const { res, ns } = await timed(() => orders.where('active', '==', true).count().get());
    return { ...countResult(res.data().count), elapsedNs: ns };
  }));

  // 17. offset_1000_limit_20
  shapes.push(await runShape('offset_1000_limit_20', opts.queries, async () => {
    const { res, ns } = await timed(() => orders.orderBy('total', 'asc').offset(1000).limit(20).get());
    return { ...docsResult(res.docs), elapsedNs: ns };
  }));

  // 18. collection_limit_100
  shapes.push(await runShape('collection_limit_100', opts.queries, async () => {
    const { res, ns } = await timed(() => orders.limit(100).get());
    return { ...docsResult(res.docs), elapsedNs: ns };
  }));

  // 19. second_collection_eq_bool_limit_50
  shapes.push(await runShape('second_collection_eq_bool_limit_50', opts.queries, async () => {
    const { res, ns } = await timed(() => customers.where('active', '==', true).limit(50).get());
    return { ...docsResult(res.docs), elapsedNs: ns };
  }));

  // 20. second_collection_eq_plus_neq
  shapes.push(await runShape('second_collection_eq_plus_neq', opts.queries, async () => {
    const { res, ns } = await timed(() => customers.where('active', '==', true).where('region', '!=', 'eu').limit(50).get());
    return { ...docsResult(res.docs), elapsedNs: ns };
  }));

  // 21. listener_first_snapshot_20
  shapes.push(await runShape('listener_first_snapshot_20', opts.queries, async () => {
    const { res, ns } = await timed(() => orders.where('status', '==', 'paid').limit(20).get());
    return { ...docsResult(res.docs), elapsedNs: ns };
  }));

  // 22. batch_get_50
  {
    const refs = [];
    for (let i = 0; i < 50; i++) refs.push(db.doc('orders/' + pad(i * 200, 6)));
    shapes.push(await runShape('batch_get_50', opts.queries, async () => {
      const { res, ns } = await timed(() => db.getAll(...refs));
      return { ...docsResult(res.filter((s) => s.exists)), elapsedNs: ns };
    }));
  }

  // 23. get_one_by_id
  shapes.push(await runShape('get_one_by_id', opts.queries, async () => {
    const { res, ns } = await timed(() => orders.doc('000123').get());
    if (!res.exists) return { count: 0, input: 'missing\n', elapsedNs: ns };
    return { count: 1, input: documentLine(res.ref.path, res.data()), elapsedNs: ns };
  }));

  // 24. write_then_delete
  shapes.push(await runShape('write_then_delete', opts.queries, async () => {
    const ref = orders.doc('bench-tmp');
    const { ns } = await timed(async () => {
      await ref.set({ total: 1, status: 'pending' });
      await ref.delete();
    });
    return { count: 1, input: 'ok\n', elapsedNs: ns };
  }));

  // 25. transaction_read_modify_write
  shapes.push(await runShape('transaction_read_modify_write', opts.queries, async () => {
    const { ns } = await timed(() => db.runTransaction(async (tx) => {
      const ref = orders.doc('000042');
      const snap = await tx.get(ref);
      const total = snap.get('total');
      tx.update(ref, { total: total + 1 });
    }));
    return { count: 1, input: 'ok\n', elapsedNs: ns };
  }));

  // 26. ids_only_limit_500
  shapes.push(await runShape('ids_only_limit_500', opts.queries, async () => {
    const { res, ns } = await timed(() => orders.select(FieldPath.documentId()).limit(500).get());
    return { ...idsResult(res.docs), elapsedNs: ns };
  }));

  const finalDocs = await readAll(db);
  const finalDigest = storeDigest(finalDocs);

  const report = {
    impl: opts.impl,
    docs: opts.docs,
    queries: opts.queries,
    ingest: {
      total_ns: ingestNs,
      docs_per_s: generated.length * 1e9 / ingestNs,
      digest: ingestDigest,
    },
    shapes,
    store_digest: finalDigest,
  };
  process.stdout.write(JSON.stringify(report) + '\n');
  await db.terminate();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
