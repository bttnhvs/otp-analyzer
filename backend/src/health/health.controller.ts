import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/public.decorator.js';

@Public()
@Controller('health')
export class HealthController {
  // Liveness check: answers as long as the process is up. It does not query the database on purpose:
  // the host calls it often, which would keep the free database awake and use up its monthly hours.
  @Get()
  check() {
    return { status: 'ok' };
  }
}
