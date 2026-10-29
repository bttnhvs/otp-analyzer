import type { ConfigService } from '@nestjs/config';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { text } from 'node:stream/consumers';
import { LocalStorageService } from './local-storage.service.js';

describe('LocalStorageService', () => {
  let directory: string;
  let storage: LocalStorageService;

  beforeEach(async () => {
    // A fresh temporary folder per test, so tests never touch the real uploads folder.
    directory = await mkdtemp(path.join(tmpdir(), 'storage-test-'));
    const config = { getOrThrow: () => directory } as unknown as ConfigService;
    storage = new LocalStorageService(config);
    await storage.onModuleInit();
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('saves a file under a generated name and reads it back', async () => {
    const key = await storage.save(Buffer.from('pdf content'), '.pdf');

    expect(key).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(await text(storage.openReadStream(key))).toBe('pdf content');
  });

  it('deletes a file', async () => {
    const key = await storage.save(Buffer.from('pdf content'), '.pdf');

    await storage.delete(key);

    expect(await readdir(directory)).toEqual([]);
  });

  it('does not fail when deleting a file that is already gone', async () => {
    await expect(storage.delete('missing.pdf')).resolves.toBeUndefined();
  });

  it('rejects a key that points outside the upload folder', () => {
    expect(() => storage.openReadStream('../.env')).toThrow(
      'Invalid storage key',
    );
    expect(() => storage.openReadStream('/etc/passwd')).toThrow(
      'Invalid storage key',
    );
  });
});
