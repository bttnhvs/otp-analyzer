import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthModule } from './auth/auth.module.js';
import { ChatModule } from './chat/chat.module.js';
import { validateEnv } from './config/env.validation.js';
import { DocumentsModule } from './documents/documents.module.js';
import { HealthModule } from './health/health.module.js';
import { MetricsModule } from './metrics/metrics.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RulesModule } from './rules/rules.module.js';

@Module({
  imports: [
    // Loads backend/.env and makes ConfigService injectable everywhere.
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    // Runs the @Cron methods (the demo conversation cleanup).
    ScheduleModule.forRoot(),
    PrismaModule,
    HealthModule,
    AuthModule,
    DocumentsModule,
    ChatModule,
    MetricsModule,
    RulesModule,
  ],
})
export class AppModule {}
