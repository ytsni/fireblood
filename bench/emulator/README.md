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
