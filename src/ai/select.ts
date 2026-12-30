import { local } from './local';
import { groq, ollama, type Provider } from './provider';

const CHOICES = { groq, ollama, classifier: local } as const;

/** The one place a model service is chosen. AI_PROVIDER names it; nothing switches on its own. */
export function provider(env: Record<string, string | undefined> = process.env): Provider {
  const name = env.AI_PROVIDER || 'groq';
  if (!(name in CHOICES)) throw new Error(`AI_PROVIDER must be one of ${Object.keys(CHOICES).join(', ')}, not "${name}".`);
  return CHOICES[name as keyof typeof CHOICES](env);
}
