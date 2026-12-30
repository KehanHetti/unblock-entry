// Zero-setup demo: in-memory database and a local stand-in for the language model. Nothing is kept.
import { spawn } from 'node:child_process';

spawn('npx next dev -H 127.0.0.1', { stdio: 'inherit', shell: true, env: { ...process.env, UNBLOCK_DEMO: '1' } });
