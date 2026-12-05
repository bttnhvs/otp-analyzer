import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from './storage.service.js';

// Keeps files in the StoredFile table. Used on free hosting, where the server's disk
// is wiped on every restart but the database stays. Fine for a few small PDFs;
// many or large files would belong in object storage (S3 and the like).
@Injectable()
export class DatabaseStorageService extends StorageService {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async save(data: Buffer, extension: string): Promise<string> {
    const key = `${randomUUID()}${extension}`;
    await this.prisma.storedFile.create({
      data: { key, data: new Uint8Array(data) },
    });
    return key;
  }

  // The contract returns a stream right away, but the database read is async:
  // the stream starts the query when it is first read, and a missing file
  // becomes a stream error, just like a missing file on disk.
  openReadStream(key: string): Readable {
    const prisma = this.prisma;
    async function* read() {
      const file = await prisma.storedFile.findUnique({ where: { key } });
      if (file === null) {
        throw new Error(`Stored file not found: ${key}`);
      }
      yield Buffer.from(file.data);
    }
    return Readable.from(read(), { objectMode: false });
  }

  async delete(key: string): Promise<void> {
    // deleteMany: no error if the file does not exist.
    await this.prisma.storedFile.deleteMany({ where: { key } });
  }
}
