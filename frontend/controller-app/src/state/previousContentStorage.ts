import { z } from 'zod';
import { SceneInputSchema, SceneSchema } from '../api/scene';
import type { PreviousContent } from './previousContent';

const KEY = 'tablet-wall-previous-content-v1';
const Stored = z.object({
  selection: SceneSchema,
  published: SceneInputSchema,
  generation: z.string().min(1),
  stale: z.boolean().optional(),
});

/* The return point is per browser tab, so a reload keeps it while a different
 * console or a new tab starts clean. The wall generation and current content
 * are still checked on the first snapshot; a server restart or a remote publish
 * clears a stale point before the operator can act on it. */
export function loadPreviousContent(): PreviousContent | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = Stored.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function savePreviousContent(value: PreviousContent | null): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (value) sessionStorage.setItem(KEY, JSON.stringify(value));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* Storage may be blocked; the in-memory return point still works. */
  }
}
