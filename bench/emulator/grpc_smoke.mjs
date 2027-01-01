// Smoke-tests the Fireblood gRPC front with the official Node SDK.
//
// Usage:
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node bench/emulator/grpc_smoke.mjs

import { Firestore, FieldPath, FieldValue, Timestamp, GeoPoint, AggregateField } from '@google-cloud/firestore';

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  console.error('FIRESTORE_EMULATOR_HOST must be set to the emulator host:port');
  process.exit(2);
}

const db = new Firestore({ projectId: 'demo-project' });
let fails = 0;

function check(name, cond, extra) {
  if (cond) {
    console.log(`ok   ${name}`);
  } else {
    fails++;
    console.log(`FAIL ${name}${extra !== undefined ? ' :: ' + JSON.stringify(extra) : ''}`);
  }
}

async function expectCode(name, fn, code) {
  try {
    await fn();
    check(name, false, 'no error');
  } catch (e) {
    check(name, e.code === code, { code: e.code, message: e.message });
  }
}

async function main() {
  const ref = db.collection('users').doc('u1');
  await ref.set({
    name: 'Ada',
    age: 36,
    tags: ['a', 'b'],
    nested: { x: 1 },
    ts: Timestamp.fromMillis(1700000000000),
    geo: new GeoPoint(1.5, 2.5),
    bytes: Buffer.from([1, 2, 3]),
  });
  const snap = await ref.get();
  const d = snap.data();
  check('get', snap.exists && d.name === 'Ada' && d.age === 36 && d.tags.join(',') === 'a,b' && d.nested.x === 1, d);
  check('types', d.ts.toMillis() === 1700000000000 && d.geo.latitude === 1.5 && Buffer.isBuffer(d.bytes) && d.bytes[1] === 2);

  await ref.update({ age: 37, 'nested.y': 'hi' });
  await ref.update({ age: FieldValue.increment(3), tags: FieldValue.arrayUnion('c'), updatedAt: FieldValue.serverTimestamp() });
  const snap2 = await ref.get();
  check('update', snap2.get('age') === 40 && snap2.get('nested.y') === 'hi' && snap2.get('tags').join(',') === 'a,b,c', snap2.data());
  check('serverTimestamp', snap2.get('updatedAt') instanceof Timestamp);

  await expectCode('create duplicate', () => ref.create({ name: 'dup' }), 6);
  await expectCode('update missing', () => db.collection('users').doc('nope').update({ v: 1 }), 5);
  const missing = await db.collection('users').doc('nope').get();
  check('get missing', !missing.exists);

  const batch = db.batch();
  batch.set(db.collection('users').doc('u2'), { name: 'Bob', age: 20 });
  batch.set(db.collection('users').doc('u3'), { name: 'Cara', age: 30 });
  batch.update(ref, { age: 41 });
  await batch.commit();
  const ordered = await db.collection('users').orderBy('age').get();
  check('batch', ordered.docs.map((x) => x.id).join(',') === 'u2,u3,u1', ordered.docs.map((x) => x.id));

  const q = await db.collection('users').where('age', '>=', 30).orderBy('age').limit(2).get();
  check('query', q.docs.map((x) => x.id).join(',') === 'u3,u1', q.docs.map((x) => x.id));
  const inQ = await db.collection('users').where(FieldPath.documentId(), 'in', ['u2', 'u3']).get();
  check('documentId in', inQ.docs.map((x) => x.id).sort().join(',') === 'u2,u3', inQ.docs.map((x) => x.id));

  const count = await db.collection('users').count().get();
  check('count', count.data().count === 3, count.data());
  const agg = await db.collection('users').aggregate({ total: AggregateField.sum('age'), avg: AggregateField.average('age') }).get();
  check('aggregate', agg.data().total === 91 && Math.abs(agg.data().avg - 91 / 3) < 1e-9, agg.data());

  const cols = await db.listCollections();
  check('listCollections', cols.some((c) => c.id === 'users'), cols.map((c) => c.id));
  const docs = await db.collection('users').listDocuments();
  check('listDocuments', docs.map((x) => x.id).sort().join(',') === 'u1,u2,u3', docs.map((x) => x.id));

  await db.runTransaction(async (tx) => {
    const r = db.collection('users').doc('u2');
    const s = await tx.get(r);
    tx.update(r, { age: s.get('age') + 5 });
  });
  check('transaction', (await db.collection('users').doc('u2').get()).get('age') === 25);

  const got = await db.getAll(db.collection('users').doc('u1'), db.collection('users').doc('u3'));
  check('getAll', got.map((x) => x.id).join(',') === 'u1,u3', got.map((x) => x.id));

  await db.collection('users').doc('u1').collection('workouts').doc('w1').set({ name: 'run', reps: 5 });
  const sub = await db.collection('users').doc('u1').collection('workouts').get();
  check('subcollection', sub.docs.length === 1 && sub.docs[0].id === 'w1', sub.docs.map((x) => x.id));
  const cg = await db.collectionGroup('workouts').get();
  check('collectionGroup', cg.docs.length === 1 && cg.docs[0].id === 'w1', cg.docs.map((x) => x.id));

  const bw = db.bulkWriter();
  bw.set(db.collection('bulk').doc('b1'), { v: 1 });
  bw.set(db.collection('bulk').doc('b2'), { v: 2 });
  await bw.close();
  check('bulkWriter', (await db.collection('bulk').get()).docs.length === 2);

  await db.recursiveDelete(db.collection('users').doc('u1'));
  check('recursiveDelete', !(await db.collection('users').doc('u1').get()).exists && !(await db.collection('users').doc('u1').collection('workouts').doc('w1').get()).exists);

  await db.collection('users').doc('u2').update({ age: FieldValue.delete() });
  check('delete field', !('age' in (await db.collection('users').doc('u2').get()).data()));

  await db.collection('users').doc('u3').delete();
  const afterDel = await db.collection('users').get();
  check('delete', afterDel.docs.map((x) => x.id).join(',') === 'u2', afterDel.docs.map((x) => x.id));

  console.log(`FAILS: ${fails}`);
  await db.terminate();
  process.exit(fails === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('ERROR', e);
  process.exit(2);
});
