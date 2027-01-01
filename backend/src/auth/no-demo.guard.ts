import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { UsersService } from '../users/users.service.js';
import type { AuthenticatedRequest } from './current-user.decorator.js';

// Blocks the shared demo account from routes that change shared data (ARCHITECTURE.md 4, Demo user restrictions):
// `@UseGuards(NoDemoGuard)` on the handler. It runs after the global AuthGuard, so request.user is set.
// The user is loaded from the database, not read from the token, so the database stays the only source of truth.
// Guards run before interceptors, so an upload by the demo user is rejected before the file is read.
@Injectable()
export class NoDemoGuard implements CanActivate {
  constructor(private readonly users: UsersService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const found = await this.users.findById(user.id);
    if (found?.isDemo) {
      throw new ForbiddenException(
        'The demo account cannot upload or delete documents, correct metrics or change rules. Register your own account to do this.',
      );
    }
    return true;
  }
}
