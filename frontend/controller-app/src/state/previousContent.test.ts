import { afterEach, expect, it, vi } from 'vitest';
import { ConfigSchema } from '../api/config';
import type { Config } from '../api/config';
import { ConfigEtagSchema } from '../api/etag';
import { AssetIdSchema, HexColorSchema } from '../api/scene';
import type { SceneInput } from '../api/scene';
import { createSession } from '../session/session';
import { configFixture } from '../session/testFixtures';
import { show } from './commands/scene';
import { capturePreviousContent, stagePreviousContent } from './previousContent';
import { loadPreviousContent, savePreviousContent } from './previousContentStorage';
import { createWallStore, editContent, keepMine } from './store';

afterEach(() => {
  vi.unstubAllGlobals();
  try { sessionStorage.clear(); } catch { /* no web storage in this environment */ }
});

const IMAGE_A = 'sha256:' + 'a'.repeat(64);
const IMAGE_B = 'sha256:' + 'b'.repeat(64);
const color: SceneInput = { type: 'calibration' };
const response = (payload: unknown, status = 200) => new Response(JSON.stringify(payload), { status });

function config(etag: string, asset: string, generation = 'gen-1', width = 100): Config {
  const base = configFixture(etag);
  return ConfigSchema.parse({ ...base, generation,
    layout: { ...base.layout, width },
    scene: { content: { type: 'image', asset, fit: 'cover', background: '#0b1120' } } });
}
function selection(asset: string): SceneInput {
  return { type: 'image', asset: AssetIdSchema.parse(asset), fit: 'cover',
    background: HexColorSchema.parse('#0b1120') };
}
function setup(initial: Config, transport: typeof fetch) {
  const store = createWallStore();
  const session = createSession({ store, fetch: transport, isDirty: () => false });
  session.ingest(initial);
  return { store, session };
}
function memoryStorage() {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, String(value)); },
    removeItem: (key: string) => { data.delete(key); } };
}

it('keeps the return point across a reload only while the wall generation and content match', () => {
  vi.stubGlobal('sessionStorage', memoryStorage());
  savePreviousContent({ selection: selection(IMAGE_A), published: selection(IMAGE_B), generation: 'gen-1' });

  const store = createWallStore();
  expect(store.getState().previousContent).toMatchObject({ generation: 'gen-1' });
  const session = createSession({ store, fetch: vi.fn<typeof fetch>(), isDirty: () => false });
  session.ingest(config('after', IMAGE_B, 'gen-1'));
  expect(store.getState().previousContent).toMatchObject({ generation: 'gen-1' });

  session.ingest(config('later', IMAGE_A, 'gen-2'));
  expect(store.getState().previousContent).toBeNull();
  expect(loadPreviousContent()).toBeNull();
  session.destroy();
});

it('persists the stale notice so a reload explains why restore is unavailable', () => {
  vi.stubGlobal('sessionStorage', memoryStorage());
  savePreviousContent({ selection: selection(IMAGE_A), published: selection(IMAGE_B),
    generation: 'gen-1', stale: true });
  const store = createWallStore();
  expect(store.getState().previousContent).toMatchObject({ stale: true });
});

it('publishes then restores the last content through guarded scene writes, leaving layout untouched', async () => {
  const before = config('before', IMAGE_A), published = config('after', IMAGE_B), restored = config('restored', IMAGE_A);
  const calls: Array<{ path: string; method: string; body: unknown; ifMatch: string | undefined }> = [];
  let writes = 0;
  const transport = vi.fn<typeof fetch>(async (path, options) => {
    const body = options?.body ? JSON.parse(String(options.body)) : undefined;
    calls.push({ path: String(path), method: options?.method ?? '', body,
      ifMatch: (options?.headers as Record<string, string> | undefined)?.['If-Match'] });
    if (options?.method === 'GET') return response(before);
    writes += 1;
    return response(writes === 1 ? published : restored);
  });
  const { store, session } = setup(before, transport);
  editContent(store, { type: 'select', selection: selection(IMAGE_B), etag: ConfigEtagSchema.parse('before') });

  expect(await show(store, session)).toMatchObject({ kind: 'ok' });
  expect(store.getState().previousContent).toEqual({
    selection: selection(IMAGE_A), published: selection(IMAGE_B), generation: 'gen-1' });
  expect(store.getState().server.config?.layout).toEqual(before.layout);

  expect(stagePreviousContent(store)).toBe(true);
  expect(store.getState().content.selection).toEqual(selection(IMAGE_A));
  expect(store.getState().content.baseEtag).toBe('after');
  expect(store.getState().content.savedScene).toBeNull();
  expect(store.getState().server.config?.scene.content).toMatchObject({ asset: IMAGE_B });
  expect(store.getState().server.config?.layout).toEqual(before.layout);

  expect(await show(store, session)).toMatchObject({ kind: 'ok' });
  expect(store.getState().server.config?.scene.content).toMatchObject({ asset: IMAGE_A });
  expect(store.getState().server.config?.layout).toEqual(before.layout);
  const writesMade = calls.filter(call => call.method === 'PUT');
  expect(writesMade.map(call => call.path)).toEqual(['/api/v3/scene', '/api/v3/scene']);
  expect(writesMade.map(call => call.ifMatch)).toEqual(['before', 'after']);
  expect(writesMade.every(call => Object.keys(call.body as object).join() === 'content')).toBe(true);
  session.destroy();
});

it('does not install a return point from a competing receipt', async () => {
  const before = config('before', IMAGE_A), other = config('other', IMAGE_B, 'gen-2');
  const transport = vi.fn<typeof fetch>(async (_path, options) => {
    if (options?.method === 'GET') return response(before);
    session.ingest(other);
    return response(config('own', IMAGE_B));
  });
  const { store, session } = setup(before, transport);
  editContent(store, { type: 'select', selection: selection(IMAGE_B), etag: ConfigEtagSchema.parse('before') });
  const outcome = await show(store, session);
  expect(outcome).toMatchObject({ kind: 'ok', commandEtag: 'own' });
  expect(store.getState().previousContent).toBeNull();
  session.destroy();
});

it('captures the return point when the session already adopted the same receipt', async () => {
  const before = config('before', IMAGE_A), published = config('published', IMAGE_B);
  const transport = vi.fn<typeof fetch>(async (_path, options) => {
    if (options?.method === 'GET') return response(published);
    session.ingest(published);
    return response(published);
  });
  const { store, session } = setup(before, transport);
  try {
    editContent(store, { type: 'select', selection: selection(IMAGE_B), etag: ConfigEtagSchema.parse('before') });
    expect(await show(store, session)).toMatchObject({ kind: 'ok', commandEtag: 'published' });
    expect(store.getState().previousContent).toMatchObject({
      selection: selection(IMAGE_A), published: selection(IMAGE_B),
    });
  } finally {
    session.destroy();
  }
});

it('does not install a return point when the publish is uncertain', async () => {
  const before = config('before', IMAGE_A);
  const transport = vi.fn<typeof fetch>(async (_path, options) => options?.method === 'GET'
    ? response(before) : response({ detail: 'Server failed after processing the command' }, 500));
  const { store, session } = setup(before, transport);
  editContent(store, { type: 'select', selection: selection(IMAGE_B), etag: ConfigEtagSchema.parse('before') });
  expect(await show(store, session)).toMatchObject({ kind: 'uncertain' });
  expect(store.getState().previousContent).toBeNull();
  session.destroy();
});

it('does not capture a no-op scene write', async () => {
  const before = config('before', IMAGE_A);
  const transport = vi.fn<typeof fetch>(async (_path, options) => options?.method === 'GET'
    ? response(before) : response(config('after', IMAGE_A)));
  const { store, session } = setup(before, transport);
  editContent(store, { type: 'select', selection: selection(IMAGE_A), etag: ConfigEtagSchema.parse('before') });
  expect(await show(store, session)).toMatchObject({ kind: 'ok' });
  expect(store.getState().previousContent).toBeNull();
  session.destroy();
});

it('keeps the return point across a layout-only update and marks it stale on remote content', async () => {
  const before = config('before', IMAGE_A), published = config('after', IMAGE_B);
  const transport = vi.fn<typeof fetch>(async (_path, options) => options?.method === 'GET'
    ? response(before) : response(published));
  const { store, session } = setup(before, transport);
  editContent(store, { type: 'select', selection: selection(IMAGE_B), etag: ConfigEtagSchema.parse('before') });
  expect(await show(store, session)).toMatchObject({ kind: 'ok' });

  session.ingest(config('layout', IMAGE_B, 'gen-1', 240));
  expect(store.getState().previousContent).not.toBeNull();
  expect(store.getState().server.config?.scene.content).toMatchObject({ asset: IMAGE_B });

  session.ingest(config('remote', IMAGE_A));
  expect(store.getState().previousContent).toMatchObject({ stale: true });
  expect(store.getState().content.selection).toBeNull();
  expect(stagePreviousContent(store)).toBe(false);
  expect(store.getState().content.selection).toBeNull();
  session.destroy();
});

it('clears the return point when the wall generation changes', async () => {
  const before = config('before', IMAGE_A), published = config('after', IMAGE_B);
  const transport = vi.fn<typeof fetch>(async (_path, options) => options?.method === 'GET'
    ? response(before) : response(published));
  const { store, session } = setup(before, transport);
  editContent(store, { type: 'select', selection: selection(IMAGE_B), etag: ConfigEtagSchema.parse('before') });
  expect(await show(store, session)).toMatchObject({ kind: 'ok' });
  session.ingest(config('new-session', IMAGE_B, 'gen-2'));
  expect(store.getState().previousContent).toBeNull();
  session.destroy();
});

it('refuses to stage when a receipt never confirmed or a preview is already dirty', async () => {
  const before = config('before', IMAGE_A), published = config('after', IMAGE_B);
  const transport = vi.fn<typeof fetch>(async (_path, options) => options?.method === 'GET'
    ? response(before) : response(published));
  const { store, session } = setup(before, transport);
  expect(stagePreviousContent(store)).toBe(false);
  editContent(store, { type: 'select', selection: selection(IMAGE_B), etag: ConfigEtagSchema.parse('before') });
  expect(await show(store, session)).toMatchObject({ kind: 'ok' });
  editContent(store, { type: 'select', selection: color, etag: ConfigEtagSchema.parse('after') });
  expect(stagePreviousContent(store)).toBe(false);
  expect(store.getState().content.selection).toEqual(color);
  session.destroy();
});

it('keeps a layout-only return point through a 412 and restores only after a rebuild and fresh show', async () => {
  const before = config('before', IMAGE_A), published = config('after', IMAGE_B);
  const layout = config('layout', IMAGE_B, 'gen-1', 240);
  const later = config('later', IMAGE_B, 'gen-1', 260);
  const restored = config('restored', IMAGE_A, 'gen-1', 260);
  let writes = 0;
  const transport = vi.fn<typeof fetch>(async (_path, options) => {
    if (!options?.method || options.method === 'GET') return response(published);
    writes += 1;
    if (writes === 1) return response(published);
    if (writes === 2) return response({ detail: 'The wall changed during this command.' }, 412);
    return response(restored);
  });
  const { store, session } = setup(before, transport);
  editContent(store, { type: 'select', selection: selection(IMAGE_B), etag: ConfigEtagSchema.parse('before') });
  expect(await show(store, session)).toMatchObject({ kind: 'ok' });

  session.ingest(layout);
  expect(store.getState().previousContent).not.toBeNull();
  expect(stagePreviousContent(store)).toBe(true);

  expect(await show(store, session)).toMatchObject({ kind: 'conflict' });
  expect(store.getState().previousContent).not.toBeNull();

  session.ingest(later);
  expect(store.getState().previousContent).not.toBeNull();
  expect(store.getState().content.conflict).toBe(true);
  const content = store.getState().content;
  expect(keepMine(store, { kind: 'content' },
    { etag: store.getState().server.etag!, version: content.version })).toBe(true);
  expect(store.getState().content.conflict).toBe(false);

  expect(await show(store, session)).toMatchObject({ kind: 'ok' });
  expect(store.getState().server.config?.scene.content).toMatchObject({ asset: IMAGE_A });
  expect(store.getState().server.config?.layout).toEqual(restored.layout);
  expect(store.getState().previousContent).toMatchObject({
    selection: selection(IMAGE_B), published: selection(IMAGE_A) });
  session.destroy();
});

it('ignores an ok that cannot be matched to the adopted scene', () => {
  const store = createWallStore();
  const session = createSession({ store, fetch: async () => response(config('after', IMAGE_B)), isDirty: () => false });
  session.ingest(config('before', IMAGE_A));
  capturePreviousContent(store, store.getState(), { kind: 'ok', value: config('unrelated', IMAGE_B) });
  expect(store.getState().previousContent).toBeNull();
  session.destroy();
});
