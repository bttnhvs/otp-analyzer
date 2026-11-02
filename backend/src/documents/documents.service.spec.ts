import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { IngestionService } from '../ingestion/ingestion.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { StorageService } from '../storage/storage.service.js';
import type { UsageService } from '../users/usage.service.js';
import { DocumentsService } from './documents.service.js';
import type { CreateDocumentDto } from './dto/create-document.dto.js';

const dto: CreateDocumentDto = {
  title: 'Q1 2026 report',
  type: 'QUARTERLY_REPORT',
  periodYear: 2026,
  periodQuarter: 1,
  language: 'en',
};

function makeFile(content: string): Express.Multer.File {
  return {
    originalname: 'report.pdf',
    buffer: Buffer.from(content),
  } as Express.Multer.File;
}

describe('DocumentsService', () => {
  let prisma: {
    document: {
      create: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
  };
  let storage: {
    save: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  let usage: { consume: ReturnType<typeof vi.fn> };
  let ingestion: { start: ReturnType<typeof vi.fn> };
  let service: DocumentsService;

  beforeEach(() => {
    prisma = {
      document: {
        create: vi.fn(({ data }) =>
          Promise.resolve({
            id: 'doc-1',
            status: 'UPLOADED',
            createdAt: new Date(),
            ...data,
          }),
        ),
        findMany: vi.fn().mockResolvedValue([]),
        findFirst: vi.fn().mockResolvedValue(null),
        delete: vi.fn().mockResolvedValue({}),
      },
    };
    storage = {
      save: vi.fn().mockResolvedValue('stored.pdf'),
      delete: vi.fn().mockResolvedValue(undefined),
    };
    usage = { consume: vi.fn().mockResolvedValue(undefined) };
    ingestion = { start: vi.fn() };
    const config = { getOrThrow: () => 10 } as unknown as ConfigService;
    service = new DocumentsService(
      prisma as unknown as PrismaService,
      storage as unknown as StorageService,
      usage as unknown as UsageService,
      config,
      ingestion as unknown as IngestionService,
    );
  });

  it('stores the file and creates the document for the user', async () => {
    const result = await service.create(
      'user-1',
      dto,
      makeFile('%PDF-1.7 content'),
    );

    expect(usage.consume).toHaveBeenCalledWith('user-1', 'DOCUMENT_UPLOAD', 10);
    expect(storage.save).toHaveBeenCalledWith(expect.any(Buffer), '.pdf');
    expect(prisma.document.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        fileName: 'report.pdf',
        storagePath: 'stored.pdf',
        periodQuarter: 1,
      }),
    });
    expect(result).not.toHaveProperty('storagePath');
    expect(result).not.toHaveProperty('userId');
    expect(ingestion.start).toHaveBeenCalledWith('doc-1');
  });

  it('rejects a file that is not a PDF, without storing it', async () => {
    await expect(
      service.create('user-1', dto, makeFile('just text, named .pdf')),
    ).rejects.toThrow(new BadRequestException('Only PDF files are accepted'));
    expect(storage.save).not.toHaveBeenCalled();
    expect(usage.consume).not.toHaveBeenCalled();
  });

  it('stores nothing when the daily limit is reached', async () => {
    usage.consume.mockRejectedValue(new Error('limit'));

    await expect(
      service.create('user-1', dto, makeFile('%PDF-1.7')),
    ).rejects.toThrow('limit');
    expect(storage.save).not.toHaveBeenCalled();
  });

  it('rejects a request without a file', async () => {
    await expect(service.create('user-1', dto, undefined)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('removes the stored file when the database insert fails', async () => {
    prisma.document.create.mockRejectedValue(new Error('db down'));

    await expect(
      service.create('user-1', dto, makeFile('%PDF-1.7')),
    ).rejects.toThrow('db down');
    expect(storage.delete).toHaveBeenCalledWith('stored.pdf');
    expect(ingestion.start).not.toHaveBeenCalled();
  });

  describe('reading and deleting', () => {
    const stored = {
      id: 'doc-1',
      userId: 'user-1',
      storagePath: 'stored.pdf',
      fileName: 'report.pdf',
    };

    it('always filters the list by the user', async () => {
      await service.list('user-1', { year: 2026 });

      expect(prisma.document.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId: 'user-1',
            periodYear: 2026,
          }),
        }),
      );
    });

    it('looks a document up by id and user together', async () => {
      prisma.document.findFirst.mockResolvedValue(stored);

      await service.findOne('user-1', 'doc-1');

      expect(prisma.document.findFirst).toHaveBeenCalledWith({
        where: { id: 'doc-1', userId: 'user-1' },
      });
    });

    it('answers 404 when the document is not the user’s', async () => {
      await expect(service.findOne('user-2', 'doc-1')).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.remove('user-2', 'doc-1')).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.document.delete).not.toHaveBeenCalled();
    });

    it('deletes the row first, then the file', async () => {
      prisma.document.findFirst.mockResolvedValue(stored);
      const calls: string[] = [];
      prisma.document.delete.mockImplementation(() => calls.push('row'));
      storage.delete.mockImplementation(() => calls.push('file'));

      await service.remove('user-1', 'doc-1');

      expect(calls).toEqual(['row', 'file']);
      expect(storage.delete).toHaveBeenCalledWith('stored.pdf');
    });
  });
});
