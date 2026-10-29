import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Document } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { UsageService } from '../users/usage.service.js';
import { CreateDocumentDto } from './dto/create-document.dto.js';

// What the API shows about a document. storagePath and userId stay internal.
export type DocumentResponse = Omit<Document, 'storagePath' | 'userId'>;

export function toDocumentResponse({
  storagePath: _storagePath,
  userId: _userId,
  ...rest
}: Document): DocumentResponse {
  return rest;
}

// Every PDF starts with these bytes. Checking them catches files that are only named .pdf.
const PDF_SIGNATURE = '%PDF-';

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly usage: UsageService,
    private readonly config: ConfigService,
  ) {}

  async create(
    userId: string,
    dto: CreateDocumentDto,
    file: Express.Multer.File | undefined,
  ): Promise<DocumentResponse> {
    if (!file) {
      throw new BadRequestException('A PDF file is required');
    }
    if (
      file.buffer.subarray(0, PDF_SIGNATURE.length).toString('latin1') !==
      PDF_SIGNATURE
    ) {
      throw new BadRequestException('Only PDF files are accepted');
    }
    // Only a valid upload counts towards the limit; it counts even if a later step fails.
    await this.usage.consume(
      userId,
      'DOCUMENT_UPLOAD',
      this.config.getOrThrow<number>('DAILY_UPLOAD_LIMIT'),
    );

    const storagePath = await this.storage.save(file.buffer, '.pdf');
    try {
      const document = await this.prisma.document.create({
        data: {
          userId,
          title: dto.title,
          type: dto.type,
          periodYear: dto.periodYear,
          periodQuarter: dto.periodQuarter ?? null,
          language: dto.language,
          fileName: file.originalname,
          storagePath,
        },
      });
      return toDocumentResponse(document);
    } catch (error) {
      // No database row means nobody would ever find or delete the file, so remove it now.
      await this.storage.delete(storagePath);
      throw error;
    }
  }
}
