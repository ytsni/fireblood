// Exercises the Fireblood gRPC front at the protobuf and HTTP/2 framing
// level, covering behaviors the Node SDK does not expose directly: empty
// response messages, explicitly empty field masks, ListDocuments options,
// transaction metadata messages, explain metrics, zero-valued wrappers and
// unary request framing.
//
// Usage:
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node bench/emulator/grpc_raw_smoke.mjs

import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import http2 from 'node:http2';

const require = createRequire(import.meta.url);
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');

const HOST = process.env.FIRESTORE_EMULATOR_HOST;
if (!HOST) {
  console.error('FIRESTORE_EMULATOR_HOST must be set to the emulator host:port');
  process.exit(2);
}

const PROTO_ROOT = join(dirname(require.resolve('@google-cloud/firestore/package.json')), 'build', 'protos');
const pkg = protoLoader.loadSync('google/firestore/v1/firestore.proto', {
  includeDirs: [PROTO_ROOT],
  keepCase: true,
  longs: String,
  enums: String,
  defaults: false,
  oneofs: true,
});
const proto = grpc.loadPackageDefinition(pkg);
const client = new proto.google.firestore.v1.Firestore(HOST, grpc.credentials.createInsecure());

const BASE = `http://${HOST}`;
const P = 'demo-project';
const ROOT = `${BASE}/v1/projects/${P}/databases/(default)/documents`;
const DB = `projects/${P}/databases/(default)`;

let fails = 0;
function check(name, cond, extra) {
  if (cond) {
    console.log(`ok   ${name}`);
  } else {
    fails++;
    console.log(`FAIL ${name}${extra !== undefined ? ' :: ' + JSON.stringify(extra) : ''}`);
  }
}
async function rest(method, url, body) {
  const r = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, text: await r.text() };
}
function unary(method, req) {
  return new Promise((resolve) => client[method](req, (err, resp) => resolve({ err: err && { code: err.code, message: err.message }, resp })));
}
function serverStream(method, req) {
  return new Promise((resolve) => {
    const out = [];
    const call = client[method](req);
    call.on('data', (d) => out.push(d));
    call.on('error', (err) => resolve({ err: { code: err.code, message: err.message }, out }));
    call.on('end', () => resolve({ out }));
  });
}
function rawCall(path, frames) {
  return new Promise((resolve) => {
    const c = http2.connect(BASE);
    const req = c.request({ ':method': 'POST', ':path': path, 'content-type': 'application/grpc', 'te': 'trailers' });
    const chunks = [];
    let headers = {};
    let trailers = {};
    req.on('response', (h) => { headers = h; });
    req.on('trailers', (t) => { trailers = t; });
    req.on('data', (d) => chunks.push(d));
    req.on('end', () => { c.close(); resolve({ headers, trailers, body: Buffer.concat(chunks) }); });
    req.on('error', (e) => { c.close(); resolve({ error: e.message }); });
    for (const f of frames) req.write(f);
    req.end();
  });
}
function frame(payload) {
  const b = Buffer.alloc(5 + payload.length);
  b.writeUInt32BE(payload.length, 1);
  payload.copy(b, 5);
  return b;
}
function grpcStatus(r) {
  return (r.trailers && r.trailers['grpc-status']) || (r.headers && r.headers['grpc-status']);
}

async function main() {
  await rest('DELETE', `${BASE}/emulator/v1/projects/${P}/databases/(default)/documents`);
  await rest('PATCH', `${ROOT}/users/alice/workouts/w1`, { fields: { a: { integerValue: '1' } } });
  await rest('PATCH', `${ROOT}/users/bob`, { fields: { a: { integerValue: '2' }, age: { integerValue: '30' } } });
  await rest('PATCH', `${ROOT}/users/carol/workouts/w2`, { fields: { a: { integerValue: '3' } } });
  await rest('PATCH', `${ROOT}/users/dave`, { fields: { a: { integerValue: '4' }, age: { integerValue: '20' } } });

  // DeleteDocument and Rollback return one empty message.
  const del = await unary('deleteDocument', { name: `${DB}/documents/users/dave` });
  check('deleteDocument empty message', !del.err && del.resp && Object.keys(del.resp).length === 0, del);
  const bt = await unary('beginTransaction', { database: DB, options: { read_write: {} } });
  const rb = await unary('rollback', { database: DB, transaction: bt.resp.transaction });
  check('rollback empty message', !rb.err && rb.resp && Object.keys(rb.resp).length === 0, rb);
  await rest('PATCH', `${ROOT}/users/dave`, { fields: { a: { integerValue: '4' }, age: { integerValue: '20' } } });

  // Empty response masks.
  const g0 = await unary('getDocument', { name: `${DB}/documents/users/bob`, mask: { field_paths: [] } });
  check('getDocument empty mask has no fields', !g0.err && !g0.resp.fields && g0.resp.name.endsWith('/users/bob'), g0);
  const g1 = await unary('getDocument', { name: `${DB}/documents/users/bob` });
  check('getDocument no mask has fields', !g1.err && g1.resp.fields && g1.resp.fields.age.integer_value === '30', g1);

  const u0 = await unary('updateDocument', {
    document: { name: `${DB}/documents/users/bob`, fields: { a: { integer_value: '9' } } },
    update_mask: { field_paths: [] },
    mask: { field_paths: [] },
  });
  check('updateDocument empty update+response mask', !u0.err && !u0.resp.fields, u0);
  const g2 = await unary('getDocument', { name: `${DB}/documents/users/bob` });
  check('empty update mask leaves fields unchanged', !g2.err && g2.resp.fields.a.integer_value === '2' && g2.resp.fields.age.integer_value === '30', g2);
  const u1 = await unary('updateDocument', {
    document: { name: `${DB}/documents/users/bob`, fields: { a: { integer_value: '9' } } },
    update_mask: { field_paths: [] },
  });
  check('updateDocument empty update mask no response mask', !u1.err && u1.resp.fields && u1.resp.fields.a.integer_value === '2', u1);

  // ListDocuments showMissing, empty mask, orderBy, kindless.
  const l0 = await unary('listDocuments', { parent: `${DB}/documents`, collection_id: 'users', show_missing: true, mask: { field_paths: [] } });
  const l0names = ((l0.resp && l0.resp.documents) || []).map((d) => d.name.split('/').pop());
  check('listDocuments showMissing empty mask', !l0.err && l0names.join(',') === 'alice,bob,carol,dave' && l0.resp.documents.every((d) => !d.fields), l0);
  const l1 = await unary('listDocuments', { parent: `${DB}/documents`, collection_id: 'users', show_missing: true });
  check('listDocuments showMissing placeholders have no times', !l1.err && !l1.resp.documents[0].create_time && !l1.resp.documents[0].update_time && l1.resp.documents[1].fields, l1);
  const l2 = await unary('listDocuments', { parent: `${DB}/documents`, collection_id: 'users', order_by: 'age' });
  check('listDocuments order_by age', !l2.err && l2.resp.documents.map((d) => d.name.split('/').pop()).join(',') === 'dave,bob', l2);
  const l3 = await unary('listDocuments', { parent: `${DB}/documents`, collection_id: 'users', order_by: 'age DESC' });
  check('listDocuments order_by age DESC', !l3.err && l3.resp.documents.map((d) => d.name.split('/').pop()).join(',') === 'bob,dave', l3);
  const l4 = await unary('listDocuments', { parent: `${DB}/documents`, collection_id: 'users', order_by: '__name__ desc' });
  check('listDocuments descending key scan rejected', l4.err && l4.err.code === 9, l4);
  const l5 = await unary('listDocuments', { parent: `${DB}/documents`, collection_id: 'users', order_by: 'a..b' });
  check('listDocuments bad order clause rejected', l5.err && l5.err.code === 3, l5);
  const l6 = await unary('listDocuments', { parent: `${DB}/documents`, collection_id: 'users', show_missing: true, order_by: 'age' });
  check('listDocuments showMissing+order rejected', l6.err && l6.err.code === 3, l6);
  const l7 = await unary('listDocuments', { parent: `${DB}/documents`, collection_id: '' });
  check('listDocuments kindless root', !l7.err && l7.resp.documents.map((d) => d.name.split('/').pop()).join(',') === 'bob,dave', l7);
  const l8 = await unary('listDocuments', { parent: `${DB}/documents/users/alice`, collection_id: '' });
  check('listDocuments kindless doc parent', !l8.err && l8.resp.documents.map((d) => d.name.split('/').pop()).join(',') === 'w1', l8);
  const l9 = await unary('listDocuments', { parent: `${DB}/documents`, collection_id: '', show_missing: true });
  check('listDocuments kindless showMissing rejected', l9.err && l9.err.code === 3, l9);

  // RunQuery newTransaction: separate transaction message.
  const rq = await serverStream('runQuery', {
    parent: `${DB}/documents`,
    structured_query: { from: [{ collection_id: 'users' }] },
    new_transaction: {},
  });
  check('runQuery newTransaction separate message', !rq.err && rq.out.length === 3 && rq.out[0].transaction && !rq.out[0].document && !rq.out[0].read_time && rq.out[1].document && rq.out[2].done === true, rq);
  const rq0 = await serverStream('runQuery', {
    parent: `${DB}/documents`,
    structured_query: { from: [{ collection_id: 'nope' }] },
    new_transaction: {},
  });
  check('runQuery newTransaction no matches', !rq0.err && rq0.out.length === 2 && rq0.out[0].transaction && !rq0.out[0].read_time && rq0.out[1].read_time && rq0.out[1].done === true, rq0);

  // RunAggregationQuery newTransaction: separate transaction message.
  const ag = await serverStream('runAggregationQuery', {
    parent: `${DB}/documents`,
    structured_aggregation_query: { structured_query: { from: [{ collection_id: 'users' }] }, aggregations: [{ count: {} }] },
    new_transaction: {},
  });
  check('runAggregationQuery newTransaction separate message', !ag.err && ag.out.length === 2 && ag.out[0].transaction && !ag.out[0].result && ag.out[1].result && ag.out[1].result.aggregate_fields.field_1.integer_value === '2', ag);

  // Explain options.
  const ex = await serverStream('runQuery', {
    parent: `${DB}/documents`,
    structured_query: { from: [{ collection_id: 'users' }] },
    explain_options: { analyze: true },
  });
  const exLast = ex.out[ex.out.length - 1];
  check('runQuery explain analyze', !ex.err && ex.out.length === 2 && exLast.explain_metrics && exLast.explain_metrics.execution_stats.results_returned === '2' && exLast.explain_metrics.plan_summary, ex);
  const ex0 = await serverStream('runQuery', {
    parent: `${DB}/documents`,
    structured_query: { from: [{ collection_id: 'users' }] },
    explain_options: { analyze: false },
  });
  check('runQuery explain plan only', !ex0.err && ex0.out.length === 1 && ex0.out[0].explain_metrics && !ex0.out[0].document && !ex0.out[0].explain_metrics.execution_stats, ex0);
  const exa = await serverStream('runAggregationQuery', {
    parent: `${DB}/documents`,
    structured_aggregation_query: { structured_query: { from: [{ collection_id: 'users' }] }, aggregations: [{ count: {} }] },
    explain_options: { analyze: true },
  });
  check('runAggregationQuery explain analyze', !exa.err && exa.out.length === 1 && exa.out[0].explain_metrics && exa.out[0].explain_metrics.execution_stats.results_returned === '1', exa);

  // Zero-valued wrappers.
  const fn0 = await serverStream('runQuery', {
    parent: `${DB}/documents`,
    structured_query: {
      from: [{ collection_id: 'users' }],
      find_nearest: {
        vector_field: { field_path: 'embedding' },
        query_vector: { map_value: { fields: { __type__: { string_value: '__vector__' }, value: { array_value: { values: [{ double_value: 1 }, { double_value: 0 }] } } } } },
        distance_measure: 'EUCLIDEAN',
        limit: {},
      },
    },
  });
  check('findNearest zero limit wrapper rejected', fn0.err && fn0.err.code === 3, fn0);
  const cnt0 = await serverStream('runAggregationQuery', {
    parent: `${DB}/documents`,
    structured_aggregation_query: { structured_query: { from: [{ collection_id: 'users' }] }, aggregations: [{ count: { up_to: {} } }] },
  });
  check('count zero upTo wrapper', !cnt0.err && cnt0.out.length === 1 && cnt0.out[0].result.aggregate_fields.field_1.integer_value === '0', cnt0);

  // Unary framing.
  const commitPath = '/google.firestore.v1.Firestore/Commit';
  const two = await rawCall(commitPath, [frame(Buffer.alloc(0)), frame(Buffer.alloc(0))]);
  check('two unary messages rejected', grpcStatus(two) === '13', two);
  const trunc = await rawCall(commitPath, [Buffer.from([0, 0, 0, 0, 5, 1, 2])]);
  check('truncated unary message rejected', grpcStatus(trunc) === '13', trunc);
  const dbBuf = Buffer.from(DB);
  const commitPayload = Buffer.concat([Buffer.from([0x0a, dbBuf.length]), dbBuf]);
  const one = await rawCall(commitPath, [frame(commitPayload)]);
  check('single empty commit accepted', grpcStatus(one) === '0', one);
  const zero = await rawCall(commitPath, []);
  check('empty body commit rejected', grpcStatus(zero) === '13', zero);

  console.log(`FAILS: ${fails}`);
  client.close();
  process.exit(fails === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('ERROR', e);
  process.exit(2);
});
