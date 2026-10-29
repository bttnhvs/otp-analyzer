import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

// What the auth guard puts on the request after a token is verified.
export interface AuthUser {
  id: string;
}

export interface AuthenticatedRequest extends Request {
  user: AuthUser;
}

// Lets a handler take the logged-in user as a parameter: `me(@CurrentUser() user: AuthUser)`.
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext) => {
    return context.switchToHttp().getRequest<AuthenticatedRequest>().user;
  },
);
