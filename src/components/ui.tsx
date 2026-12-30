'use client';
import { cva, type VariantProps } from 'class-variance-authority';
import { clsx } from 'clsx';
import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { twMerge } from 'tailwind-merge';
import type { ImpactRow } from '@/domain/impact';
import { STAGE_LABEL } from '@/domain/impact';
import type { Stage } from '@/domain/types';

export const cn = (...c: Parameters<typeof clsx>) => twMerge(clsx(c));

const button = cva('inline-flex items-center justify-center gap-1.5 rounded-lg border font-semibold transition-[transform,background-color,border-color] duration-150 ease-out enabled:active:scale-[0.97] disabled:cursor-not-allowed disabled:!border-transparent disabled:!bg-plain disabled:!text-muted whitespace-nowrap', {
  variants: {
    variant: {
      primary: 'border-accent bg-accent text-white hover:bg-accent-strong',
      secondary: 'border-field bg-surface hover:bg-accent-soft',
      quiet: 'border-field bg-surface text-accent hover:bg-accent-soft',
      danger: 'border-urgent bg-surface text-urgent hover:bg-urgent-soft',
    },
    size: { md: 'min-h-10 px-4 py-2 text-[0.9375rem]', sm: 'min-h-8 px-3 py-1 text-sm' },
  },
  defaultVariants: { variant: 'secondary', size: 'md' },
});
export function Button({ variant, size, className, type = 'button', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof button>) {
  return <button type={type} className={cn(button({ variant, size }), className)} {...props} />;
}

// Words carry the meaning; colour only repeats it.
const tone = { escalate: 'bg-urgent-soft text-urgent', firm: 'bg-plain text-warn', friendly: 'bg-success-soft text-success', plain: 'bg-plain text-muted' };
export function Tag({ kind = 'plain', children }: { kind?: keyof typeof tone; children: React.ReactNode }) {
  return <span className={cn('inline-block rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap', tone[kind])}>{children}</span>;
}
export const StageTag = ({ stage }: { stage: Stage }) => <Tag kind={stage}>{STAGE_LABEL[stage]}</Tag>;

export function Panel({ title, action, children, className }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-xl border border-line bg-surface p-6 max-sm:p-4', className)}>
      {title && <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2>{title}</h2>{action}</div>}
      {children}
    </section>
  );
}

/** A figure that briefly highlights when it changes, so the eye finds what an action did. */
export function Figure({ value, className }: { value: number | string; className?: string }) {
  const [seen, setSeen] = useState({ value, changed: false });
  if (seen.value !== value) setSeen({ value, changed: true });
  return <span key={String(value)} className={cn('rounded tabular-nums', seen.changed && 'animate-flash', className)}>{value}</span>;
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={() => { onClose(); rescueFocus(); }} aria-label={title}>
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h2>{title}</h2>
        <Button variant="quiet" size="sm" onClick={() => ref.current?.close()} aria-label="Close"><X size={16} /></Button>
      </div>
      <div className="max-h-[80vh] overflow-y-auto px-5 py-4">{children}</div>
    </dialog>
  );
}

export function ImpactTable({ rows }: { rows: ImpactRow[] }) {
  const changed = rows.filter((r) => r.changed);
  if (!changed.length) return <p className="text-muted">Nothing on the list would change.</p>;
  return (
    <table>
      <thead><tr><th>What changes</th><th>Now</th><th>After</th></tr></thead>
      <tbody className="break-words">{changed.map((r) => <tr key={r.label}><td>{r.label}</td><td className="text-muted [overflow-wrap:anywhere]">{r.before.replace('@', '\u200b@')}</td><td className="font-semibold whitespace-nowrap">{r.after}</td></tr>)}</tbody>
    </table>
  );
}

/** Text to paste elsewhere. Nothing is sent from here. */
export function CopyDialog({ title, text, note, onClose }: { title: string; text: string; note: string; onClose: () => void }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <Dialog title={title} onClose={onClose}>
      <textarea readOnly aria-label={title} rows={Math.min(16, text.split('\n').length + 2)} value={text} className="w-full" onFocus={(e) => e.target.select()} />
      <p className="mt-2 text-xs text-muted">{note}</p>
      <div className="mt-3 flex items-center gap-3">
        <Button variant="primary" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => setCopied(false))}>Copy</Button>
        <span role="status" className="text-sm text-muted">{copied === true ? 'Copied.' : copied === false ? 'Could not copy. Select the text and copy it.' : ''}</span>
      </div>
    </Dialog>
  );
}

/** When the focused control has just disappeared, put focus on the content instead of losing it. */
export function rescueFocus(always = false) {
  requestAnimationFrame(() => {
    // Prefer the result of what was just done (the copy button after approving) over the top of the page.
    if (always || !document.activeElement || document.activeElement === document.body) ((always ? null : document.querySelector<HTMLElement>('[data-copy]')) ?? document.querySelector<HTMLElement>('main'))?.focus({ preventScroll: true });
  });
}
