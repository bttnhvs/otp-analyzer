import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { IngestionModule } from '../ingestion/ingestion.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { UsersModule } from '../users/users.module.js';
import { DocumentsController } from './documents.controller.js';
import { DocumentsService } from './documents.service.js';
import { ReportImportService } from './report-import.service.js';

@Module({
  imports: [
    IngestionModule,
    StorageModule,
    UsersModule,
    // Multer keeps the upload in memory (file.buffer) and stops reading once it passes the limit,
    // so an oversized upload is rejected with 413 before it fills the memory.
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        limits: {
          fileSize: config.getOrThrow<number>('MAX_UPLOAD_MB') * 1024 * 1024,
          files: 1,
        },
      }),
    }),
  ],
  controllers: [DocumentsController],
  providers: [DocumentsService, ReportImportService],
  exports: [ReportImportService],
})
export class DocumentsModule {}
