import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';

// How long a conversation of the shared demo account is kept (SPEC.md 2).
export const DEMO_CONVERSATION_TTL_MS = 24 * 60 * 60 * 1000;

// Every visitor uses the same demo account and can see its conversations, so old ones are removed
// (ARCHITECTURE.md 4, Demo user restrictions). Messages go with their conversation (onDelete: Cascade).
// UsageEvent rows stay, so deleting conversations does not reset the demo message limit.
@Injectable()
export class DemoCleanupService {
  private readonly logger = new Logger(DemoCleanupService.name);

  constructor(private readonly prisma: PrismaService) {}

  // @Cron: ScheduleModule (registered in AppModule) calls this at minute 0 of every hour.
  // At most about an hour late, which is fine for a cleanup. `now` is a parameter so tests can pick the time.
  @Cron(CronExpression.EVERY_HOUR)
  async deleteOldDemoConversations(now: Date = new Date()): Promise<number> {
    const { count } = await this.prisma.conversation.deleteMany({
      where: {
        user: { isDemo: true },
        createdAt: { lt: new Date(now.getTime() - DEMO_CONVERSATION_TTL_MS) },
      },
    });
    if (count > 0) {
      this.logger.log(
        `Deleted ${count} demo conversation(s) older than 24 hours`,
      );
    }
    return count;
  }
}
