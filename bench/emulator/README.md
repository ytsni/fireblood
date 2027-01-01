# Firestore emulator benchmark

Runs the Fireblood benchmark workload (`docs/WORKLOAD.md`) against the official
Firestore emulator and prints the same JSON report as the fireblood harness, so
digests compare byte for byte.

## Run

```sh
cd bench/emulator
npm ci
firebase emulators:exec --config bench/emulator/firebase.json --only firestore --project demo-project \
  "node bench/emulator/run.mjs --docs 20000 --queries 25"
```

The emulator needs Java 17+ and `firebase-tools`. `run.mjs` accepts `--docs N`,
`--queries Q`, `--impl LABEL` and `--batch B` (ingest batch size, default 500).

## Smoke scripts

The same directory holds smoke tests for the Fireblood emulator front, run by
CI against a local `fireblood-emulator`:

```sh
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node bench/emulator/grpc_smoke.mjs
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node bench/emulator/grpc_raw_smoke.mjs
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node bench/emulator/rest_stream_smoke.mjs
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node bench/emulator/web_sdk_smoke.mjs
```

`web_sdk_smoke.mjs` drives the browser Firestore SDK build over WebChannel,
including a dropped back channel that reconnects with `AID` and replays missed
frames.
