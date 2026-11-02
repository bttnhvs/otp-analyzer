import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

// The one database client of the app. Other services inject it and run their queries through it.
// It connects lazily on the first query, so the app (and the health check) starts without a database.
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnApplicationShutdown
{
  constructor(config: ConfigService) {
    // Prisma 7 talks to PostgreSQL through a driver adapter that uses the `pg` package.
    super({
      adapter: new PrismaPg({
        connectionString: config.getOrThrow<string>('DATABASE_URL'),
      }),
    });
  }

  // The last shutdown hook Nest calls, so background jobs that wait in beforeApplicationShutdown
  // (see IngestionService) can still use the database.
  async onApplicationShutdown() {
    await this.$disconnect();
  }
}
