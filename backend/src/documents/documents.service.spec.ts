import { BadRequestException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { StorageService } from '../storage/storage.service.js';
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

describe('DocumentsService.create', () => {
  let prisma: { document: { create: ReturnType<typeof vi.fn> } };
  let storage: {
    save: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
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
      },
    };
    storage = {
      save: vi.fn().mockResolvedValue('stored.pdf'),
      delete: vi.fn().mockResolvedValue(undefined),
    };
    service = new DocumentsService(
      prisma as unknown as PrismaService,
      storage as unknown as StorageService,
    );
  });

  it('stores the file and creates the document for the user', async () => {
    const result = await service.create(
      'user-1',
      dto,
      makeFile('%PDF-1.7 content'),
    );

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
  });

  it('rejects a file that is not a PDF, without storing it', async () => {
    await expect(
      service.create('user-1', dto, makeFile('just text, named .pdf')),
    ).rejects.toThrow(new BadRequestException('Only PDF files are accepted'));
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
  });
});
