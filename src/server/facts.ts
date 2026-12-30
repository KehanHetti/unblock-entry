import { createHash } from 'node:crypto';
import type { DraftFacts } from '@/ai/drafts';
import type { Group, View } from '@/domain/rules';
import type { State } from '@/domain/types';

export function draftFacts(state: State, view: View, group: Group, sender: string): DraftFacts {
  const mine = group.itemIds.map((id) => view.items.find((i) => i.id === id)!);
  return {
    recipient: group.contact, org: group.org, partyType: group.type,
    stage: group.escalationPending ? 'firm' : group.stage, sender, ccName: group.ccName, ccEmail: group.cc,
    directException: group.escalationPending, today: view.settings.today,
    allProjects: view.byProject.map((p) => p.name), allItemIds: view.items.map((i) => i.id),
    items: mine.map((i) => ({
      id: i.id, project: i.project, title: i.title, due: i.due!, stage: i.stage!, blocking: i.blocking, notes: i.notes,
      promises: state.commitments.filter((c) => c.itemId === i.id && c.date && c.kind === 'confirmed').map((c) => c.date!),
    })),
  };
}

/** Changes whenever anything the email depends on changes. The sender is handled separately. */
export function factsHash(group: Group, facts: DraftFacts) {
  const { sender: _, allProjects: __, allItemIds: ___, ...rest } = facts;
  return createHash('sha256').update(JSON.stringify([group.email, group.stage, rest])).digest('hex').slice(0, 16);
}
