// Smoke-tests the Fireblood WebChannel front with the browser Firestore SDK
// build (the transport web apps use), including a dropped back channel that
// reconnects with AID and replays missed frames without losing updates or
// duplicating writes.
//
// Usage:
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node bench/emulator/web_sdk_smoke.mjs
//   EMU_PORT=8080 node bench/emulator/web_sdk_smoke.mjs

import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import http from 'node:http';

const require = createRequire(import.meta.url);
const host = process.env.FIRESTORE_EMULATOR_HOST || `127.0.0.1:${process.env.EMU_PORT || 8080}`;
const [emuHost, emuPortText] = host.split(':');
const EMU = { host: emuHost, port: Number(emuPortText) };
const BASE = `http://${host}`;
const P = 'demo-project';

const firestoreDir = dirname(require.resolve('@firebase/firestore/package.json'));
const { initializeApp } = await import('firebase/app');
const {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  setDoc,
  onSnapshot,
  collection,
  getDocs,
  deleteDoc,
  updateDoc,
  query,
  where,
  orderBy,
  increment,
} = await import(pathToFileURL(join(firestoreDir, 'dist/index.esm.js')).href);

let fails = 0;
function check(name, cond, extra) {
  if (cond) {
    console.log(`ok   ${name}`);
  } else {
    fails++;
    console.log(`FAIL ${name}${extra !== undefined ? ' :: ' + JSON.stringify(extra) : ''}`);
  }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function connect(port, name) {
  const app = initializeApp({ projectId: 'demo-project', apiKey: 'fake-key' }, name);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', port);
  return db;
}

async function basic() {
  await fetch(`${BASE}/emulator/v1/projects/${P}/databases/(default)/documents`, { method: 'DELETE' });
  const db = connect(EMU.port, 'basic');
  await setDoc(doc(db, 'users/alice'), { name: 'Alice', age: 30 });
  const snap = await getDocs(collection(db, 'users'));
  check('setDoc and getDocs', snap.size === 1 && snap.docs[0].data().name === 'Alice', snap.size);

  const events = [];
  const unsub = onSnapshot(doc(db, 'users/alice'), (s) => {
    events.push(s.exists() ? s.data().name : null);
  }, (err) => console.log('snapshot error:', err.code, err.message));
  await wait(800);
  check('initial snapshot', events.length >= 1 && events[0] === 'Alice', JSON.stringify(events));
  await setDoc(doc(db, 'users/alice'), { name: 'Alice2', age: 31 });
  await wait(800);
  check('update snapshot', events.includes('Alice2'), JSON.stringify(events));
  await deleteDoc(doc(db, 'users/alice'));
  await wait(800);
  check('delete snapshot', events.includes(null), JSON.stringify(events));
  unsub();

  await setDoc(doc(db, 'items/a'), { n: 1, group: 'x' });
  await setDoc(doc(db, 'items/b'), { n: 2, group: 'x' });
  await setDoc(doc(db, 'items/c'), { n: 3, group: 'y' });
  const qevents = [];
  const qunsub = onSnapshot(query(collection(db, 'items'), where('group', '==', 'x'), orderBy('n')), (s) => {
    qevents.push(s.docs.map((d) => d.id));
  }, (err) => console.log('query snapshot error:', err.code, err.message));
  await wait(800);
  check('query initial', qevents.length >= 1 && JSON.stringify(qevents[qevents.length - 1]) === JSON.stringify(['a', 'b']), JSON.stringify(qevents));
  await setDoc(doc(db, 'items/d'), { n: 4, group: 'x' });
  await wait(800);
  check('query add', qevents.some((ids) => JSON.stringify(ids) === JSON.stringify(['a', 'b', 'd'])), JSON.stringify(qevents));
  await updateDoc(doc(db, 'items/a'), { group: 'y' });
  await wait(800);
  check('query remove', qevents.some((ids) => JSON.stringify(ids) === JSON.stringify(['b', 'd'])), JSON.stringify(qevents));
  qunsub();

  const l1 = [];
  const l2 = [];
  const u1 = onSnapshot(collection(db, 'alpha'), (s) => l1.push(s.size), (err) => console.log('alpha error:', err.code, err.message));
  const u2 = onSnapshot(collection(db, 'beta'), (s) => l2.push(s.size), (err) => console.log('beta error:', err.code, err.message));
  await wait(500);
  await setDoc(doc(db, 'alpha/one'), { v: 1 });
  await setDoc(doc(db, 'beta/two'), { v: 2 });
  await wait(800);
  check('concurrent listener alpha', l1.length >= 2 && l1[l1.length - 1] === 1, JSON.stringify(l1));
  check('concurrent listener beta', l2.length >= 2 && l2[l2.length - 1] === 1, JSON.stringify(l2));
  u1();
  u2();
}

// A proxy in front of the emulator that drops the first back channel of each
// stream kind after forwarding one chunk, forcing the SDK to reconnect with
// AID and replay from the server's history.
async function reconnect() {
  let droppedListen = false;
  let droppedWrite = false;
  const backChannels = [];
  const server = http.createServer((req, res) => {
    const isBack = req.url.includes('RID=rpc') && req.url.includes('TYPE=xmlhttp');
    const isListen = req.url.includes('/Listen/channel');
    if (isBack) backChannels.push(req.url);
    const up = http.request({ host: EMU.host, port: EMU.port, path: req.url, method: req.method, headers: req.headers }, (ures) => {
      const drop = isBack && ((isListen && !droppedListen) || (!isListen && !droppedWrite));
      if (drop) {
        if (isListen) droppedListen = true;
        else droppedWrite = true;
        res.writeHead(ures.statusCode, ures.headers);
        let sent = 0;
        ures.on('data', (chunk) => {
          if (sent < 1) {
            res.write(chunk);
            sent++;
          } else {
            res.destroy();
            ures.destroy();
          }
        });
        ures.on('end', () => {
          try {
            res.end();
          } catch {}
        });
        return;
      }
      res.writeHead(ures.statusCode, ures.headers);
      ures.pipe(res);
    });
    up.on('error', () => {
      try {
        res.destroy();
      } catch {}
    });
    req.pipe(up);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const db = connect(port, 'reconnect');

  const events = [];
  const unsub = onSnapshot(doc(db, 'reconnect/doc'), (s) => {
    events.push(s.exists() ? s.data().name : null);
  }, (err) => console.log('reconnect snapshot error:', err.code, err.message));
  await wait(800);
  await setDoc(doc(db, 'reconnect/doc'), { name: 'one' });
  await wait(800);
  await setDoc(doc(db, 'reconnect/doc'), { name: 'two' });
  await wait(1500);
  check('reconnect listener keeps every update', JSON.stringify(events) === JSON.stringify([null, 'one', 'two']), JSON.stringify(events));
  check('reconnect used AID', backChannels.some((u) => /[?&]AID=[1-9]/.test(u)), backChannels);
  unsub();

  // A dropped Write back channel must not duplicate a write: the increment
  // lands once and the response is replayed from history.
  await setDoc(doc(db, 'reconnect/counter'), { n: 0 });
  await wait(300);
  await updateDoc(doc(db, 'reconnect/counter'), { n: increment(1) });
  await wait(1500);
  const counter = await getDocs(collection(db, 'reconnect'));
  const n = counter.docs.find((d) => d.id === 'counter')?.data().n;
  check('reconnect write applied once', n === 1, n);
  check('reconnect dropped both back channels', droppedListen && droppedWrite, { droppedListen, droppedWrite });

  server.close();
}

await basic();
await reconnect();
console.log('FAILS:', fails);
process.exit(fails === 0 ? 0 : 1);
