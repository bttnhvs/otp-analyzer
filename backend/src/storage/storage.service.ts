import type { Readable } from 'node:stream';

// Where uploaded files live. Code outside this folder only knows this contract,
// so moving from local disk to object storage means writing one new implementation.
// An abstract class (not an interface) because Nest needs a runtime value as the injection token.
export abstract class StorageService {
  // Stores the file and returns its key; the key is what goes into Document.storagePath.
  abstract save(data: Buffer, extension: string): Promise<string>;

  abstract openReadStream(key: string): Readable;

  // Deleting a file that is already gone is not an error.
  abstract delete(key: string): Promise<void>;
}
