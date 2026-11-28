import { ConfigSchema } from '../api/config';
import type { Scene, SceneInput } from '../api/scene';
import type { CommandOutcome } from '../session/outcome';
import { arrangementDirty } from './drafts/arrangement';
import { contentReducer } from './drafts/content';
import type { WallStore, WallStoreApi } from './store';

const DEFAULT_BACKGROUND = '#0b1120';

export type PreviousContent = {
  selection: SceneInput;
  published: SceneInput;
  generation: string;
};

function input(content: Scene): SceneInput {
  if (content.type !== 'image') return { type: content.type };
  return { type: 'image', asset: content.asset, fit: content.fit, background: content.background };
}

function sameInput(left: SceneInput, right: SceneInput): boolean {
  if (left.type !== right.type) return false;
  if (left.type !== 'image' || right.type !== 'image') return true;
  return left.asset === right.asset && left.fit === right.fit
    && (left.background ?? DEFAULT_BACKGROUND) === (right.background ?? DEFAULT_BACKGROUND);
}

export function capturePreviousContent(store: WallStoreApi, before: WallStore, outcome: CommandOutcome<unknown>): void {
  if (outcome.kind !== 'ok' || outcome.commandEtag) return;
  const receipt = ConfigSchema.safeParse(outcome.value);
  if (!receipt.success) return;
  const state = store.getState();
  const earlier = before.server.config, applied = state.server.config;
  if (!earlier || !applied || !state.server.etag || state.server.uncertain || state.server.etagState !== 'current') return;
  if (receipt.data.etag !== state.server.etag) return;
  if (!sameInput(input(receipt.data.scene.content), input(applied.scene.content))) return;
  const selection = input(earlier.scene.content);
  const published = input(applied.scene.content);
  if (sameInput(selection, published)) return;
  store.setState({ previousContent: { selection, published, generation: applied.generation } });
}

export function reconcilePreviousContent(state: WallStore): Partial<WallStore> {
  const previous = state.previousContent;
  if (!previous) return {};
  const config = state.server.config;
  if (!config || config.generation !== previous.generation
    || !sameInput(input(config.scene.content), previous.published)) return { previousContent: null };
  return {};
}

export function previousContentBlock(state: WallStore): string | null {
  if (!state.previousContent) return 'No earlier content was published in this session.';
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

export function stagePreviousContent(store: WallStoreApi): boolean {
  const state = store.getState();
  if (previousContentBlock(state)) return false;
  const selection = state.previousContent!.selection;
  const etag = state.server.etag!;
  store.setState(current => ({ ui: { ...current.ui, testPattern: null },
    content: contentReducer({ ...current.content, selection: null, baseEtag: null },
      { type: 'select', selection: structuredClone(selection), etag }) }));
  return true;
}
