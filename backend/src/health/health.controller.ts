import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  // Liveness check: answers as long as the process is up. A database check is added with Prisma in M1.
  @Get()
  check() {
    return { status: 'ok' };
  }
}
