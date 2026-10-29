import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { UsageKind } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

// Per-user daily limits on costly actions. "Daily" is a rolling 24-hour window: no time zones involved.
@Injectable()
export class UsageService {
  constructor(private readonly prisma: PrismaService) {}

  // Call when the work starts: throws 429 if the user is at the limit, otherwise records the use.
  async consume(
    userId: string,
    kind: UsageKind,
    dailyLimit: number,
  ): Promise<void> {
    const usedToday = await this.prisma.usageEvent.count({
      where: {
        userId,
        kind,
        createdAt: { gte: new Date(Date.now() - ONE_DAY_MS) },
      },
    });
    if (usedToday >= dailyLimit) {
      throw new HttpException(
        `Daily limit reached (${dailyLimit} per 24 hours). Please try again later.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    await this.prisma.usageEvent.create({ data: { userId, kind } });
  }
}
