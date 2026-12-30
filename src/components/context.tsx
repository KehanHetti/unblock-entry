'use client';
import { createContext, useContext } from 'react';
import type { ImpactRow } from '@/domain/impact';
import type { Action, ActResult, Snapshot } from '@/server/store';

export type Data = Snapshot & { ai: { available: boolean; demo: boolean; provider: string; model: string } };
export type ViewName = 'overview' | 'projects' | 'followups' | 'replies' | 'exceptions' | 'reliability' | 'settings';
export type Ctx = {
  data: Data;
  item: (id: string) => Data['view']['items'][number];
  busy: string | null;
  run: (action: Action, label?: string) => Promise<ActResult | null>;
  preview: (input: unknown) => Promise<ImpactRow[]>;
  go: (view: ViewName, contact?: string) => void;
  contact: string | null;
  openItem: (id: string) => void;
  receive: (id: string) => void;
  lastChange: { title: string; rows: ImpactRow[]; undo?: string } | null;
  undo: (itemId: string) => void;
  dismissChange: () => void;
};
export const AppContext = createContext<Ctx | null>(null);
export const useApp = () => useContext(AppContext)!;
