import { Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { StorageService } from './storage.service.js';

// Keeps files in UPLOAD_DIR on the local disk. Used in development.
@Injectable()
export class LocalStorageService
  extends StorageService
  implements OnModuleInit
{
  private readonly directory: string;

  constructor(config: ConfigService) {
    super();
    this.directory = path.resolve(config.getOrThrow<string>('UPLOAD_DIR'));
  }

  async onModuleInit(): Promise<void> {
    await mkdir(this.directory, { recursive: true });
  }

  async save(data: Buffer, extension: string): Promise<string> {
    // A generated name: the user's file name never becomes part of a path on disk.
    const key = `${randomUUID()}${extension}`;
    await writeFile(this.pathOf(key), data);
    return key;
  }

  openReadStream(key: string): Readable {
    return createReadStream(this.pathOf(key));
  }

  async delete(key: string): Promise<void> {
    // force: no error if the file does not exist.
    await rm(this.pathOf(key), { force: true });
  }

  // Keys are plain file names. Rejecting anything else keeps a bad key from reaching outside the directory.
  private pathOf(key: string): string {
    if (key !== path.basename(key) || key.startsWith('.')) {
      throw new Error(`Invalid storage key: ${key}`);
    }
    return path.join(this.directory, key);
  }
}
