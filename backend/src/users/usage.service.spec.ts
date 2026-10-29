import { HttpException, HttpStatus } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service.js';
import { UsageService } from './usage.service.js';

describe('UsageService.consume', () => {
  let prisma: {
    usageEvent: {
      count: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
    };
  };
  let service: UsageService;

  beforeEach(() => {
    prisma = {
      usageEvent: { count: vi.fn(), create: vi.fn().mockResolvedValue({}) },
    };
    service = new UsageService(prisma as unknown as PrismaService);
  });

  it('records the use while under the limit', async () => {
    prisma.usageEvent.count.mockResolvedValue(2);

    await service.consume('user-1', 'DOCUMENT_UPLOAD', 3);

    expect(prisma.usageEvent.create).toHaveBeenCalledWith({
      data: { userId: 'user-1', kind: 'DOCUMENT_UPLOAD' },
    });
  });

  it('throws 429 and records nothing at the limit', async () => {
    prisma.usageEvent.count.mockResolvedValue(3);

    const error = await service
      .consume('user-1', 'DOCUMENT_UPLOAD', 3)
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(
      HttpStatus.TOO_MANY_REQUESTS,
    );
    expect(prisma.usageEvent.create).not.toHaveBeenCalled();
  });

  it('counts only this user and kind in the last 24 hours', async () => {
    vi.useFakeTimers({ now: new Date('2026-10-29T12:00:00Z') });
    prisma.usageEvent.count.mockResolvedValue(0);

    await service.consume('user-1', 'CHAT_MESSAGE', 5);

    expect(prisma.usageEvent.count).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        kind: 'CHAT_MESSAGE',
        createdAt: { gte: new Date('2026-10-28T12:00:00Z') },
      },
    });
    vi.useRealTimers();
  });
});
