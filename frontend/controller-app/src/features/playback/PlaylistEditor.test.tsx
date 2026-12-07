// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { MediaSchema, type Media } from '../../api/images';
import upload from '../../api/__fixtures__/upload.json';
import { PlaylistResponseSchema } from '../../api/playback';
import { createSession } from '../../session/session';
import { createWallStore, editPlaylist } from '../../state/store';
import { ShellContext } from '../preview/ShellContext';
import PlaylistEditor from './PlaylistEditor';

afterEach(cleanup);

it('keeps saved rows named and gives each available asset one add option', async () => {
  const hidden = { ...upload.asset, name: 'Hidden.jpg' };
  const visible = { ...upload.asset, id: `sha256:${'b'.repeat(64)}`, name: 'Visible.jpg' };
  const media = MediaSchema.parse({ pipeline_version: 1, removed: [hidden.id],
    assets: [hidden, visible, { ...visible, name: 'Duplicate.jpg' }] });
  const { playlist, etag } = PlaylistResponseSchema.parse({ etag: 'playlist-test',
    playlist: { items: [{ asset: hidden.id, dwell_ms: 5000 }], loop: false } });
  const store = createWallStore();
  const session = createSession({ store, isDirty: () => false });
  editPlaylist(store, { type: 'observe', value: playlist, etag });
  try {
    render(<ShellContext value={{ store, session }}>
      <PlaylistEditor media={{ kind: 'ready', value: media }} ready refreshMedia={async () => media} />
    </ShellContext>);

    expect(screen.getByLabelText('Hidden.jpg: seconds on screen')).toBeTruthy();
    const picker = screen.getByRole('combobox', { name: 'Image to add' });
    expect(within(picker).getAllByRole('option').map(option => option.textContent)).toEqual(['Visible.jpg']);
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect((picker as HTMLSelectElement).disabled).toBe(true);
    await waitFor(() => expect(store.getState().playlist.draft?.items.map(item => item.asset)).toEqual([hidden.id, visible.id]));
    expect((picker as HTMLSelectElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Move Visible.jpg up' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Move Visible.jpg down' }));
  } finally {
    session.destroy();
  }
});

it.each(['unmount', 'discard'])('ignores a pending Add after %s', async action => {
  const media = MediaSchema.parse({ pipeline_version: 1, removed: [], assets: [upload.asset] });
  const saved = PlaylistResponseSchema.parse({ etag: 'playlist-test',
    playlist: { items: [{ asset: upload.asset.id, dwell_ms: 5000 }], loop: false } });
  const store = createWallStore();
  const session = createSession({ store, isDirty: () => false, fetch: async () => Response.json(saved) });
  editPlaylist(store, { type: 'observe', value: saved.playlist, etag: saved.etag });
  if (action === 'discard') {
    editPlaylist(store, { type: 'edit', value: { ...saved.playlist!, loop: true } });
  }
  let finish!: (value: Media) => void;
  const response = new Promise<Media>(resolve => { finish = resolve; });
  try {
    const { unmount } = render(<ShellContext value={{ store, session }}>
      <PlaylistEditor media={{ kind: 'ready', value: media }} ready refreshMedia={() => response} />
    </ShellContext>);
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    if (action === 'unmount') {
      unmount();
    } else {
      fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
      await waitFor(() => expect(store.getState().playlist.dirty).toBe(false));
    }
    await act(async () => { finish(media); });
    expect(store.getState().playlist.draft).toEqual(saved.playlist);
    expect(store.getState().playlist.dirty).toBe(false);
  } finally {
    session.destroy();
  }
});
