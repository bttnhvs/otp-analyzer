import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { text } from 'node:stream/consumers';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { DatabaseStorageService } from './../src/storage/database-storage.service.js';
import { LocalStorageService } from './../src/storage/local-storage.service.js';
import { StorageService } from './../src/storage/storage.service.js';

// Runs against the test database: the point is that the bytes survive the bytea column.
describe('DatabaseStorageService (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let storage: DatabaseStorageService;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    storage = app.get(DatabaseStorageService);
  });

  beforeEach(async () => {
    await prisma.storedFile.deleteMany();
  });

  afterAll(async () => {
    await app.close();
  });

  it('saves a file under a generated name and reads it back', async () => {
    const key = await storage.save(Buffer.from('pdf content'), '.pdf');

    expect(key).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(await text(storage.openReadStream(key))).toBe('pdf content');
  });

  it('keeps every byte of a binary file', async () => {
    const bytes = Buffer.from(Array.from({ length: 256 }, (_, i) => i));
    const key = await storage.save(bytes, '.pdf');

    const read = Buffer.concat(
      (await storage.openReadStream(key).toArray()) as Buffer[],
    );
    expect(read.equals(bytes)).toBe(true);
  });

  it('deletes a file, and does not fail when it is already gone', async () => {
    const key = await storage.save(Buffer.from('pdf content'), '.pdf');

    await storage.delete(key);
    await storage.delete(key);

    expect(await prisma.storedFile.count()).toBe(0);
  });

  it('reports a missing file as a stream error', async () => {
    await expect(
      storage.openReadStream('missing.pdf').toArray(),
    ).rejects.toThrow('Stored file not found: missing.pdf');
  });

  it('is not used unless STORAGE_DRIVER=database', () => {
    // The e2e config does not set STORAGE_DRIVER, so the default applies.
    expect(app.get(StorageService)).toBeInstanceOf(LocalStorageService);
  });
});
