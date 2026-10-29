import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { JwtService } from '@nestjs/jwt';
import { AuthGuard } from './auth.guard.js';

// A minimal ExecutionContext: only the parts the guard touches.
function makeContext(request: {
  headers: Record<string, string>;
  user?: unknown;
}) {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('AuthGuard', () => {
  let jwt: { verifyAsync: ReturnType<typeof vi.fn> };
  let reflector: { getAllAndOverride: ReturnType<typeof vi.fn> };
  let guard: AuthGuard;

  beforeEach(() => {
    jwt = { verifyAsync: vi.fn().mockResolvedValue({ sub: 'user-1' }) };
    reflector = { getAllAndOverride: vi.fn().mockReturnValue(false) };
    guard = new AuthGuard(
      jwt as unknown as JwtService,
      reflector as unknown as Reflector,
    );
  });

  it('lets @Public() routes through without a token', async () => {
    reflector.getAllAndOverride.mockReturnValue(true);

    await expect(guard.canActivate(makeContext({ headers: {} }))).resolves.toBe(
      true,
    );
    expect(jwt.verifyAsync).not.toHaveBeenCalled();
  });

  it('puts the user id from a valid token on the request', async () => {
    const request = { headers: { authorization: 'Bearer good-token' } } as {
      headers: Record<string, string>;
      user?: unknown;
    };

    await expect(guard.canActivate(makeContext(request))).resolves.toBe(true);
    expect(jwt.verifyAsync).toHaveBeenCalledWith('good-token');
    expect(request.user).toEqual({ id: 'user-1' });
  });

  it('rejects a request without a token', async () => {
    await expect(
      guard.canActivate(makeContext({ headers: {} })),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects a header that is not a Bearer token', async () => {
    const context = makeContext({ headers: { authorization: 'Basic abc' } });

    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(jwt.verifyAsync).not.toHaveBeenCalled();
  });

  it('rejects an invalid or expired token', async () => {
    jwt.verifyAsync.mockRejectedValue(new Error('jwt expired'));
    const context = makeContext({
      headers: { authorization: 'Bearer old-token' },
    });

    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
  });
});
