import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';

// How long a conversation of the shared demo account is kept (SPEC.md 2).
export const DEMO_CONVERSATION_TTL_MS = 24 * 60 * 60 * 1000;

// Every visitor uses the same demo account and can see its conversations, so old ones are removed
// (ARCHITECTURE.md 4, Demo user restrictions). Messages go with their conversation (onDelete: Cascade).
// UsageEvent rows stay, so deleting conversations does not reset the demo message limit.
@Injectable()
export class DemoCleanupService implements OnApplicationBootstrap {
  private readonly logger = new Logger(DemoCleanupService.name);

  constructor(private readonly prisma: PrismaService) {}

  // A lifecycle hook: Nest calls it once at startup, after every module is ready.
  // On free hosting the server sleeps when nobody uses it, so the hourly job may rarely run;
  // waking up is a good moment to catch up. A failed cleanup must not stop the app from starting.
  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.deleteOldDemoConversations();
    } catch (error) {
      this.logger.error('Demo conversation cleanup at startup failed', error);
    }
  }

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
