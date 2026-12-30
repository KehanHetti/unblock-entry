import { describe, expect, it } from 'vitest';
import { localEvidence, savedRun } from '@/server/saved-run';

describe('the recorded evaluation shown when the database has none', () => {
  it('is the newest dated run, with every row labelled by model and prompt', () => {
    const rows = savedRun();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r, i) => r.id === i && r.model && r.promptVersion && r.runId)).toBe(true);
  });
  it('is empty when there is no folder', () => expect(savedRun('nowhere')).toEqual([]));
});

describe('evidence from the local model runs', () => {
  const e = localEvidence();
  it('shows a sentence a model really wrote, with the register line it contradicts', () => {
    const x = e.invented!.example;
    expect(x.model).toBe('qwen3:4b');
    expect(x.sentence).toContain(x.phrase);
    // The register line stops at the due date: anything after it on that line was the model's own note.
    expect(x.registerLine).toMatch(/due [A-Z][a-z]+ \d+, \d{4}\.$/);
    expect(x.reason).toContain(x.phrase);
  });
  it('counts every email with an invented deadline and how many were blocked', () => {
    expect(e.invented!.emails).toBeGreaterThanOrEqual(8);
    expect(e.invented!.blocked).toBe(e.invented!.emails);
  });
  it('counts the unseen replies from the saved run', () =>
    expect(e.unseen).toMatchObject({ model: 'qwen3.5:4b', total: 32, alone: 12, checked: 16, kept: 10, deliveries: 12, falseDeliveries: 0 }));
  it('shows nothing when there are no runs', () => expect(localEvidence('nowhere')).toEqual({ invented: null, unseen: null }));
});
