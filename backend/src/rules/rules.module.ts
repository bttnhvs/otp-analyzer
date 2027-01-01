import { Module } from '@nestjs/common';
import { MetricsModule } from '../metrics/metrics.module.js';
import { UsersModule } from '../users/users.module.js';
import { RulesController } from './rules.controller.js';
import { RulesService } from './rules.service.js';

// The user's own conditions on the figures, e.g. "P/B below 1.5".
@Module({
  // MetricsModule: the figures. UsersModule: NoDemoGuard loads the user.
  imports: [MetricsModule, UsersModule],
  controllers: [RulesController],
  providers: [RulesService],
  exports: [RulesService], // for the demo seed (src/cli/seed-demo.ts)
})
export class RulesModule {}
