import { ConflictException } from '@nestjs/common';
import * as argon2 from 'argon2';
import type { User } from '../generated/prisma/client.js';
import type { UsersService } from '../users/users.service.js';
import { AuthService } from './auth.service.js';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-1',
    email: 'anna@example.com',
    passwordHash: 'hash',
    isDemo: false,
    createdAt: new Date(),
    ...overrides,
  };
}

describe('AuthService.register', () => {
  let users: {
    findByEmail: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
  let service: AuthService;

  beforeEach(() => {
    users = {
      findByEmail: vi.fn().mockResolvedValue(null),
      create: vi.fn((data: { email: string; passwordHash: string }) =>
        Promise.resolve(makeUser(data)),
      ),
    };
    service = new AuthService(users as unknown as UsersService);
  });

  it('stores an argon2 hash, never the plain password', async () => {
    await service.register({
      email: 'anna@example.com',
      password: 'secret-password',
    });

    const { passwordHash } = users.create.mock.calls[0][0];
    expect(passwordHash).not.toBe('secret-password');
    expect(await argon2.verify(passwordHash, 'secret-password')).toBe(true);
  });

  it('normalizes the email to lowercase', async () => {
    await service.register({
      email: ' Anna@Example.COM ',
      password: 'secret-password',
    });

    expect(users.findByEmail).toHaveBeenCalledWith('anna@example.com');
    expect(users.create.mock.calls[0][0].email).toBe('anna@example.com');
  });

  it('returns the user without the password hash', async () => {
    const result = await service.register({
      email: 'anna@example.com',
      password: 'secret-password',
    });

    expect(result).toEqual({
      id: 'user-1',
      email: 'anna@example.com',
      isDemo: false,
    });
  });

  it('rejects an email that is already registered', async () => {
    users.findByEmail.mockResolvedValue(makeUser());

    await expect(
      service.register({
        email: 'anna@example.com',
        password: 'secret-password',
      }),
    ).rejects.toThrow(ConflictException);
    expect(users.create).not.toHaveBeenCalled();
  });
});
