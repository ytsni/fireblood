// Smoke-tests the Fireblood REST streaming endpoints: `documents:write`
// (stream tokens and write results) and `documents:listen` (chunked
// newline-delimited ListenResponse JSON, initial snapshot, live changes and
// `once` targets).
//
// Usage:
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node bench/emulator/rest_stream_smoke.mjs
//   EMU_PORT=8080 node bench/emulator/rest_stream_smoke.mjs

const host = process.env.FIRESTORE_EMULATOR_HOST || `127.0.0.1:${process.env.EMU_PORT || 8080}`;
const BASE = `http://${host}`;
const P = 'demo-project';
const ROOT = `${BASE}/v1/projects/${P}/databases/(default)`;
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
  const text = await r.text();
  return { status: r.status, json: text ? JSON.parse(text) : null };
}

// Reads newline-delimited JSON objects from a streaming response until `stop`
// returns true or the stream ends. The reader is kept across calls so a test
// can keep consuming the same stream.
class LineReader {
  constructor(res) {
    this.reader = res.body.getReader();
    this.decoder = new TextDecoder();
    this.buffer = '';
    this.pending = [];
  }
  async readUntil(stop, timeoutMs = 5000) {
    const lines = [];
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      while (this.pending.length > 0) {
        lines.push(this.pending.shift());
        if (stop(lines)) return lines;
      }
      const { value, done } = await Promise.race([
        this.reader.read(),
        new Promise((r) => setTimeout(() => r({ value: undefined, done: false, timeout: true }), Math.max(1, deadline - Date.now()))),
      ]);
      if (done) break;
      if (value === undefined) continue;
      this.buffer += this.decoder.decode(value, { stream: true });
      let nl;
      while ((nl = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, nl).trim();
        this.buffer = this.buffer.slice(nl + 1);
        if (line) this.pending.push(JSON.parse(line));
      }
    }
    while (this.pending.length > 0) {
      lines.push(this.pending.shift());
      if (stop(lines)) return lines;
    }
    return lines;
  }
  async cancel() {
    try {
      await this.reader.cancel();
    } catch {}
  }
}

async function writeStream() {
  const first = await rest('POST', `${ROOT}/documents:write`, {
    streamId: 's1',
    writes: [{ update: { name: `${DB}/documents/users/alice`, fields: { name: { stringValue: 'Alice' } } } }],
  });
  check('write stream first response', first.status === 200 && first.json.streamId === 's1' && first.json.streamToken === 'MQ==', first);
  check('write stream writeResults and commitTime', Array.isArray(first.json.writeResults) && first.json.writeResults.length === 1 && typeof first.json.commitTime === 'string', first.json);

  const second = await rest('POST', `${ROOT}/documents:write`, {
    streamToken: 'MQ==',
    writes: [{ update: { name: `${DB}/documents/users/bob`, fields: { name: { stringValue: 'Bob' } } } }],
  });
  check('write stream token advances', second.status === 200 && second.json.streamToken === 'Mg==', second.json);

  const empty = await rest('POST', `${ROOT}/documents:write`, { streamToken: 'Mg==' });
  check('write stream empty request only advances token', empty.status === 200 && empty.json.streamToken === 'Mw==' && empty.json.writeResults === undefined, empty.json);
}

async function listenStream() {
  const res = await fetch(`${ROOT}/documents:listen`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      database: DB,
      addTarget: { query: { structuredQuery: { from: [{ collectionId: 'users' }] } }, targetId: 100 },
    }),
  });
  check('listen stream status', res.status === 200 && (res.headers.get('content-type') || '').includes('application/json'), res.status);
  const reader = new LineReader(res);
  const initial = await reader.readUntil((lines) => lines.some((l) => l.targetChange && l.targetChange.targetChangeType === 'CURRENT'));
  const kinds = initial.map((l) => Object.keys(l)[0]);
  check('listen initial ADD', kinds[0] === 'targetChange' && initial[0].targetChange.targetChangeType === 'ADD', initial[0]);
  check('listen initial documents', initial.filter((l) => l.documentChange).length === 2, kinds);
  check('listen initial CURRENT', initial.some((l) => l.targetChange && l.targetChange.targetChangeType === 'CURRENT' && l.targetChange.resumeToken), kinds);

  // A live change arrives on the same stream.
  const created = await rest('POST', `${ROOT}/documents/users?documentId=carol`, { fields: { name: { stringValue: 'Carol' } } });
  check('listen live create', created.status === 200, created.status);
  const live = await reader.readUntil((lines) => lines.some((l) => l.documentChange && l.documentChange.document.name.endsWith('/users/carol')) && lines.some((l) => l.targetChange && l.targetChange.resumeToken));
  check('listen live documentChange', live.some((l) => l.documentChange && l.documentChange.document.name.endsWith('/users/carol')), live);
  check('listen live targetChange', live.some((l) => l.targetChange && l.targetChange.resumeToken), live);

  // Deleting a document produces a documentDelete.
  const deleted = await rest('DELETE', `${ROOT}/documents/users/alice`);
  check('listen live delete', deleted.status === 200, deleted.status);
  const gone = await reader.readUntil((lines) => lines.some((l) => l.documentDelete));
  check('listen live documentDelete', gone.some((l) => l.documentDelete && l.documentDelete.document.endsWith('/users/alice')), gone);
  await reader.cancel();
}

async function listenOnce() {
  const res = await fetch(`${ROOT}/documents:listen`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      database: DB,
      addTarget: { query: { structuredQuery: { from: [{ collectionId: 'users' }] } }, targetId: 200, once: true },
    }),
  });
  const reader = new LineReader(res);
  const lines = await reader.readUntil((lines) => lines.some((l) => l.targetChange && l.targetChange.targetChangeType === 'REMOVE'));
  check('listen once ends with REMOVE', lines.some((l) => l.targetChange && l.targetChange.targetChangeType === 'REMOVE'), lines);
  await reader.cancel();
}

async function listenErrors() {
  const bad = await rest('POST', `${ROOT}/documents:listen`, { addTarget: { targetId: 1 } });
  check('listen rejects target without query or documents', bad.status === 400, bad.status);
  const badId = await rest('POST', `${ROOT}/documents:listen`, {
    addTarget: { query: { structuredQuery: { from: [{ collectionId: 'users' }] } }, targetId: -1 },
  });
  check('listen rejects negative target id', badId.status === 400, badId.status);
}

await writeStream();
await listenStream();
await listenOnce();
await listenErrors();
console.log('FAILS:', fails);
process.exit(fails === 0 ? 0 : 1);
