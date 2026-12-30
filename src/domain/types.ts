export type Settings = { today: string; gapDays: number; escalateAfter: number; headsUpDays: number };
export type Contact = { name: string; org: string; type: string; email: string | null; escName: string | null; escEmail: string | null };
export type Item = {
  id: string; row: number; project: string; title: string; type: string; owedBy: string; org: string; partyType: string;
  email: string | null; requestedBy: string; requested: string | null; due: string | null; status: string;
  received: string | null; sent: number; lastReminder: string | null; priority: string; blocking: string | null; notes: string | null; problem: string | null;
};
export type CommitmentKind = 'confirmed' | 'estimate' | 'conditional' | 'ambiguous' | 'withdrawn';
export type Commitment = { itemId: string; date: string | null; expression: string; quote: string; kind: CommitmentKind; source: 'note' | 'reply' };
export type State = { settings: Settings; contacts: Contact[]; items: Item[]; commitments: Commitment[] };
export type Stage = 'friendly' | 'firm' | 'escalate';
export type Issue = { sheet: string; row: number | null; message: string };
