// Development with a model on this computer. No hosted calls: the provider refuses anything but Ollama here.
import { spawn } from 'node:child_process';

spawn('npx next dev -H 127.0.0.1', { stdio: 'inherit', shell: true, env: { ...process.env, AI_PROVIDER: 'ollama', GROQ_API_KEY: '' } });
