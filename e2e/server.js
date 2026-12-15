// Builds nothing: run `npm run build` first. Starts a throwaway database and serves the built app.
import { writeFileSync } from 'node:fs';
import { testEnv } from '../server/tests/testEnv.js';
import setup from '../server/tests/globalSetup.js';

Object.assign(process.env, testEnv, { PORT: '4100', APP_ORIGIN: 'http://localhost:4100' });
const teardown = await setup();
// Windows kills this process without running handlers, so record the data folder for e2e/teardown.js.
writeFileSync(new URL(".pgdir", import.meta.url), setup.databaseDir);
await import('../server/src/server.js');
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, teardown);
