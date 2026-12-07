import { createElement, Fragment, useState } from 'react';
import { PICK_A_SOURCE, REVIEW_CHANGE_FIRST } from '../../copy';
import { imageOutsideWall } from '../../domain/layout';
import { PATTERN_ALREADY_APPLIED, patternOnWall, patternOutcomeText, selectTestPattern, showTestPattern } from '../../state/commands/testPatterns';
import { show } from '../../state/commands/scene';
import { recallSavedScene } from '../../state/commands/savedScenes';
import { editContent, keepMine } from '../../state/store';
import { useWallStore } from '../../state/hooks';
import type { Scene, SceneInput } from '../../api/scene';
import { ContentActionFeedback } from '../sources/images/ContentActionFeedback';
import { Button } from '../../ui/Button';
import { useShell } from './ShellContext';
import type { PreviewAction } from './PrimaryAction';

const wallBackground = '#0b1120';

function alreadyOnWall(draft: SceneInput, wall: Scene): boolean {
  if (draft.type !== wall.type) return false;
  if (draft.type !== 'image' || wall.type !== 'image') return true;
  return wall.available !== false && draft.asset === wall.asset && draft.fit === wall.fit
    && JSON.stringify(draft.transform) === JSON.stringify(wall.transform)
    && (draft.background ?? wallBackground) === (wall.background ?? wallBackground);
}

export function useContentAction(): PreviewAction | null {
  const { store, session } = useShell();
  const pattern = useWallStore(store, state => state.ui.testPattern);
  const content = useWallStore(store, state => state.content);
  const config = useWallStore(store, state => state.server.config);
  const wall = config?.scene.content;
  const [feedback, setFeedback] = useState<{ version: number; text: string } | null>(null);
  const [fitOpen, setFitOpen] = useState(false);
  const message = feedback?.version === content.version ? feedback.text : '';
  const saved = content.savedScene;
  function report(text: string, version: number, mayHaveDiscarded = false) {
    const current = store.getState();
    if (current.ui.testPattern !== pattern || (current.content.version !== version
      && !(mayHaveDiscarded && current.content.version === version + 1 && !current.content.selection))) return false;
    setFeedback({ version: current.content.version, text });
    return true;
  }
  async function applyPattern(selection: NonNullable<typeof pattern>) {
    const { content } = store.getState();
    setFeedback(null);
    const outcome = await showTestPattern(store, session, selection);
    report(patternOutcomeText(outcome), content.version, outcome.kind === 'ok');
  }
  if (pattern) return {
    label: 'Show on wall', busyLabel: 'Showing…',
    disabledReason: patternOnWall(config, pattern) ? PATTERN_ALREADY_APPLIED : undefined,
    onClick: () => { void applyPattern(pattern); },
    secondary: createElement(Fragment, null,
      createElement('div', { className: 'image-action-options' },
        createElement(Button, { variant: 'ghost', size: 'sm', onClick: () => selectTestPattern(store, null) }, 'Discard')),
      createElement('p', { className: 't-caption', role: 'status' }, message)),
  };
  if (!content.selection && !message) return null;
  async function apply() {
    const trigger = document.activeElement;
    const version = store.getState().content.version;
    let moved = false;
    const track = (event: FocusEvent) => { if (event.target !== trigger) moved = true; };
    document.addEventListener('focusin', track);
    setFeedback(null);
    try {
      const outcome = saved
        ? await recallSavedScene(store, session, saved.name)
        : await show(store, session);
      if (outcome.kind === 'conflict') {
        try { await session.refresh(); } catch {
          report('The wall changed. Refresh status before rebuilding this preview.', version, !!saved);
          return;
        }
      }
      const applied = saved ? `Content “${saved.name}” is on the wall.` : 'Content applied.';
      const changed = saved ? 'The wall changed. Pick the saved content again to show it.'
        : 'The wall changed. Review On wall, then rebuild this preview.';
      if (!report(outcome.kind === 'ok' ? applied : outcome.kind === 'conflict' ? changed
        : outcome.kind === 'uncertain' ? 'Not confirmed. Refresh status and inspect the wall before retrying.'
        : outcome.kind === 'rejected' ? outcome.message : 'Refresh status before showing this preview.',
      version, outcome.kind === 'ok' || !!saved && outcome.kind === 'conflict')) return;
      requestAnimationFrame(() => {
        const active = document.activeElement;
        if (moved || active !== trigger && active !== document.body && active !== document.documentElement) return;
        if (trigger instanceof HTMLElement && trigger.isConnected && !trigger.matches(':disabled')) return;
        const selected = store.getState().ui.selected;
        const target = outcome.kind === 'ok' ? (selected ? document.querySelector('#tablet-action-name') : null) ?? document.querySelector('[data-all-images]')
          : document.querySelector('[data-rebuild-preview]');
        if (target instanceof HTMLElement) target.focus({ preventScroll: true });
      });
    } finally { document.removeEventListener('focusin', track); }
  }
  return {
    label: 'Show on wall', busyLabel: 'Showing…', onClick: () => { void apply(); },
    disabledReason: !content.selection ? PICK_A_SOURCE : content.conflict ? REVIEW_CHANGE_FIRST
      : config && content.selection.type === 'image' && imageOutsideWall(config.layout, content.selection)
        ? 'The image is outside the wall. Move it back into view before showing it.'
      : wall && alreadyOnWall(content.selection, wall) ? 'This is already on the wall.' : undefined,
    secondary: createElement(ContentActionFeedback, { content, message, fitOpen, setFitOpen,
      discard: () => { editContent(store, { type: 'discard' }); setFeedback(null); },
      rebuild: () => {
        const { server, content } = store.getState();
        if (server.etag && keepMine(store, { kind: 'content' }, { etag: server.etag, version: content.version })) {
          report('Preview rebuilt. Choose Show on wall.', store.getState().content.version);
        }
      } }),
  };
}
