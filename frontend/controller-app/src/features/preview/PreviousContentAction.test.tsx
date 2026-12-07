// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ConfigEtagSchema } from '../../api/etag';
import { createSession } from '../../session/session';
import { configFixture } from '../../session/testFixtures';
import { createWallStore, editContent } from '../../state/store';
import { ImagesProvider } from '../sources/images/ImagesContext';
import PreviousContentAction from './PreviousContentAction';
import { ShellContext } from './ShellContext';

afterEach(() => { cleanup(); sessionStorage.clear(); });

function setup() {
  const store = createWallStore();
  const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(Response.json({ images: [] })));
  const session = createSession({ store, fetch, isDirty: () => false });
  session.ingest(configFixture('current'));
  store.setState({ previousContent: {
    selection: { type: 'color' }, published: { type: 'calibration' }, generation: 'gen-1' } });
  const action = <ShellContext value={{ store, session }}><ImagesProvider><PreviousContentAction /></ImagesProvider></ShellContext>;
  const view = render(action);
  const rerender = () => view.rerender(action);
  return { store, session, rerender };
}

it('stages the earlier content in Preview without publishing it', () => {
  const { store } = setup();
  const applied = store.getState().server.config?.scene.content;
  const button = screen.getByRole('button', { name: 'Preview Tablet colours again' });
  fireEvent.click(button);
  expect(store.getState().content.selection).toEqual({ type: 'color' });
  expect(store.getState().server.config?.scene.content).toEqual(applied);
  expect(store.getState().server.config?.layout).toEqual(configFixture('current').layout);
});

it('keeps a stale return point visible and explains why it cannot be used', () => {
  const { store, rerender } = setup();
  store.setState(state => ({ previousContent: { ...state.previousContent!, stale: true } }));
  rerender();
  const button = screen.getByRole('button', { name: 'Preview Tablet colours again' });
  expect(button).toBeDisabled();
  expect(button).toHaveAccessibleDescription('Content changed since your last publish. Pick a source from the library.');
});

it('never replaces a dirty preview and explains why', () => {
  const { store, rerender } = setup();
  editContent(store, { type: 'select', selection: { type: 'calibration' },
    etag: ConfigEtagSchema.parse('current') });
  rerender();
  const button = screen.getByRole('button', { name: 'Preview Tablet colours again' });
  expect(button).toBeDisabled();
  expect(button).toHaveAccessibleDescription('Discard the current preview first.');
  fireEvent.click(button);
  expect(store.getState().content.selection).toEqual({ type: 'calibration' });
});

it('uses the existing refresh-first block while an earlier publish is uncertain', () => {
  const { store, rerender } = setup();
  store.setState(state => ({ server: { ...state.server, uncertain: true } }));
  rerender();
  const button = screen.getByRole('button', { name: 'Preview Tablet colours again' });
  expect(button).toBeDisabled();
  expect(button).toHaveAccessibleDescription('Refresh first.');
});
