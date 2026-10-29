import { Module } from '@nestjs/common';
import { UsageService } from './usage.service.js';
import { UsersService } from './users.service.js';

@Module({
  providers: [UsersService, UsageService],
  exports: [UsersService, UsageService],
})
export class UsersModule {}
