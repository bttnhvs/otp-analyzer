import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DatabaseStorageService } from './database-storage.service.js';
import { LocalStorageService } from './local-storage.service.js';
import { StorageService } from './storage.service.js';

@Module({
  providers: [
    LocalStorageService,
    DatabaseStorageService,
    {
      // Whoever injects StorageService gets the implementation named by STORAGE_DRIVER.
      provide: StorageService,
      inject: [ConfigService, LocalStorageService, DatabaseStorageService],
      useFactory: (
        config: ConfigService,
        local: LocalStorageService,
        database: DatabaseStorageService,
      ): StorageService =>
        config.getOrThrow<string>('STORAGE_DRIVER') === 'database'
          ? database
          : local,
    },
  ],
  exports: [StorageService],
})
export class StorageModule {}
