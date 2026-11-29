import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Document } from '../generated/prisma/client.js';
import { IngestionService } from '../ingestion/ingestion.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { UsageService } from '../users/usage.service.js';
import type { Readable } from 'node:stream';
import { CreateDocumentDto } from './dto/create-document.dto.js';
import { ListDocumentsQueryDto } from './dto/list-documents-query.dto.js';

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
export const PDF_SIGNATURE = '%PDF-';

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly usage: UsageService,
    private readonly config: ConfigService,
    private readonly ingestion: IngestionService,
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
      // Processing runs in the background; the response already returns the UPLOADED document.
      this.ingestion.start(document.id);
      return toDocumentResponse(document);
    } catch (error) {
      // No database row means nobody would ever find or delete the file, so remove it now.
      await this.storage.delete(storagePath);
      throw error;
    }
  }

  list(
    userId: string,
    query: ListDocumentsQueryDto,
  ): Promise<DocumentResponse[]> {
    return this.prisma.document
      .findMany({
        // Filters left undefined are ignored by Prisma; userId is always there.
        where: {
          userId,
          type: query.type,
          periodYear: query.year,
          periodQuarter: query.quarter,
        },
        // Newest period first; annual reports (no quarter) after the quarters of their year.
        orderBy: [
          { periodYear: 'desc' },
          { periodQuarter: { sort: 'desc', nulls: 'last' } },
          { createdAt: 'desc' },
        ],
      })
      .then((documents) => documents.map(toDocumentResponse));
  }

  async findOne(userId: string, id: string): Promise<DocumentResponse> {
    return toDocumentResponse(await this.findOwned(userId, id));
  }

  async openFile(
    userId: string,
    id: string,
  ): Promise<{ stream: Readable; fileName: string }> {
    const document = await this.findOwned(userId, id);
    return {
      stream: this.storage.openReadStream(document.storagePath),
      fileName: document.fileName,
    };
  }

  async remove(userId: string, id: string): Promise<void> {
    const document = await this.findOwned(userId, id);
    // Row first, then file: if the file delete fails, an unused file is left behind,
    // which is harmless. The other order could leave a row that points to a missing file.
    await this.prisma.document.delete({ where: { id: document.id } });
    await this.storage.delete(document.storagePath);
  }

  // The one place that loads a document by id. Filtering by userId means another user's document
  // looks exactly like a missing one (404), so ids of other users' documents cannot be probed.
  private async findOwned(userId: string, id: string): Promise<Document> {
    const document = await this.prisma.document.findFirst({
      where: { id, userId },
    });
    if (!document) {
      throw new NotFoundException('Document not found');
    }
    return document;
  }
}
