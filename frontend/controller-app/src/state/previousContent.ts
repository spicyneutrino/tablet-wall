import { ConfigSchema } from '../api/config';
import type { Scene, SceneInput } from '../api/scene';
import type { CommandOutcome } from '../session/outcome';
import { arrangementDirty } from './drafts/arrangement';
import { contentReducer } from './drafts/content';
import type { WallStore, WallStoreApi } from './store';

const DEFAULT_BACKGROUND = '#0b1120';

export type PreviousContent = {
  selection: Scene;
  published: SceneInput;
  generation: string;
  stale?: boolean;
};

function input(content: Scene): SceneInput {
  if (content.type !== 'image') return { type: content.type };
  return { type: 'image', asset: content.asset, fit: content.fit, background: content.background, transform: content.transform };
}

function sameInput(left: SceneInput, right: SceneInput): boolean {
  if (left.type !== right.type) return false;
  if (left.type !== 'image' || right.type !== 'image') return true;
  return left.asset === right.asset && left.fit === right.fit
    && JSON.stringify(left.transform) === JSON.stringify(right.transform)
    && (left.background ?? DEFAULT_BACKGROUND) === (right.background ?? DEFAULT_BACKGROUND);
}

export function capturePreviousContent(store: WallStoreApi, before: WallStore, outcome: CommandOutcome<unknown>): void {
  if (outcome.kind !== 'ok') return;
  const receipt = ConfigSchema.safeParse(outcome.value);
  if (!receipt.success) return;
  const state = store.getState();
  const earlier = before.server.config, applied = state.server.config;
  if (!earlier || !applied || !state.server.etag || state.server.uncertain || state.server.etagState !== 'current') return;
  if ((outcome.commandEtag ?? receipt.data.etag) !== state.server.etag) return;
  if (!sameInput(input(receipt.data.scene.content), input(applied.scene.content))) return;
  const earlierContent = earlier.scene.content;
  const selection = input(earlierContent);
  const published = input(applied.scene.content);
  if (sameInput(selection, published)) return;
  store.setState({ previousContent: { selection: structuredClone(earlierContent), published, generation: applied.generation } });
}

export function reconcilePreviousContent(state: WallStore): Partial<WallStore> {
  const previous = state.previousContent;
  if (!previous) return {};
  const config = state.server.config;
  if (!config || config.generation !== previous.generation) return { previousContent: null };
  if (!sameInput(input(config.scene.content), previous.published)) {
    /* Keep the point as an explanation, never as an actionable undo. Once
     * the wall's content differs from what this point published, restoring
     * it would publish an older state under a false "previous" label. */
    return previous.stale ? {} : { previousContent: { ...previous, stale: true } };
  }
  return {};
}

export function previousContentBlock(state: WallStore): string | null {
  if (!state.previousContent) return 'No earlier content was published in this session.';
  if (state.previousContent.stale) return 'Content changed since your last publish. Pick a source from the library.';
  if (state.server.rosterUnreachable) return 'The server can’t be reached.';
  if (state.server.uncertain) return 'Refresh first.';
  if (state.server.etagState !== 'current' || !state.server.etag) return 'Refresh status first.';
  if (!state.server.supported) return 'Update the console before editing.';
  if (state.ui.measureStep) return 'Finish measuring first.';
  if (state.server.busy) return 'Another change is being sent. Wait for it to finish.';
  if (arrangementDirty(state.arrangement)) return 'Finish the layout draft first.';
  if (state.ui.testPattern) return 'Discard the test pattern first.';
  if (state.content.selection) return 'Discard the current preview first.';
  return null;
}

export function stagePreviousContent(store: WallStoreApi,
  image?: { id: string; url: string; width: number; height: number }): boolean {
  const state = store.getState();
  if (previousContentBlock(state)) return false;
  const saved = state.previousContent!.selection;
  const selection = saved.type === 'image' && image?.id === saved.asset
    ? { ...saved, url: image.url, intrinsicWidth: image.width, intrinsicHeight: image.height, available: true } : saved;
  const etag = state.server.etag!;
  store.setState(current => ({ ui: { ...current.ui, testPattern: null },
    content: contentReducer({ ...current.content, selection: null, baseEtag: null, conflict: false },
      { type: 'select', selection: structuredClone(selection), etag }) }));
  return true;
}
