import { ConflictException, UnauthorizedException } from '@nestjs/common';
import type { JwtService } from '@nestjs/jwt';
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

describe('AuthService', () => {
  let users: {
    findById: ReturnType<typeof vi.fn>;
    findByEmail: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    upsertDemo: ReturnType<typeof vi.fn>;
  };
  let jwt: { signAsync: ReturnType<typeof vi.fn> };
  let service: AuthService;

  beforeEach(() => {
    users = {
      findById: vi.fn().mockResolvedValue(null),
      findByEmail: vi.fn().mockResolvedValue(null),
      create: vi.fn((data: { email: string; passwordHash: string }) =>
        Promise.resolve(makeUser(data)),
      ),
      upsertDemo: vi.fn((email: string, passwordHash: string) =>
        Promise.resolve(makeUser({ email, passwordHash, isDemo: true })),
      ),
    };
    jwt = { signAsync: vi.fn().mockResolvedValue('signed-token') };
    service = new AuthService(
      users as unknown as UsersService,
      jwt as unknown as JwtService,
    );
  });

  describe('register', () => {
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

    it('returns a token and the user without the password hash', async () => {
      const result = await service.register({
        email: 'anna@example.com',
        password: 'secret-password',
      });

      expect(jwt.signAsync).toHaveBeenCalledWith({ sub: 'user-1' });
      expect(result).toEqual({
        accessToken: 'signed-token',
        user: { id: 'user-1', email: 'anna@example.com', isDemo: false },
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

  describe('login', () => {
    beforeEach(async () => {
      users.findByEmail.mockResolvedValue(
        makeUser({ passwordHash: await argon2.hash('secret-password') }),
      );
    });

    it('returns a token for the correct password', async () => {
      const result = await service.login({
        email: 'anna@example.com',
        password: 'secret-password',
      });

      expect(result.accessToken).toBe('signed-token');
      expect(result.user).toEqual({
        id: 'user-1',
        email: 'anna@example.com',
        isDemo: false,
      });
    });

    it('looks the user up by the normalized email', async () => {
      await service.login({
        email: ' Anna@Example.COM ',
        password: 'secret-password',
      });

      expect(users.findByEmail).toHaveBeenCalledWith('anna@example.com');
    });

    it('rejects a wrong password', async () => {
      await expect(
        service.login({
          email: 'anna@example.com',
          password: 'wrong-password',
        }),
      ).rejects.toThrow(UnauthorizedException);
      expect(jwt.signAsync).not.toHaveBeenCalled();
    });

    it('rejects an unknown email with the same error', async () => {
      users.findByEmail.mockResolvedValue(null);

      await expect(
        service.login({
          email: 'nobody@example.com',
          password: 'secret-password',
        }),
      ).rejects.toThrow(new UnauthorizedException('Invalid email or password'));
    });
  });

  describe('getProfile', () => {
    it('returns the user without the password hash', async () => {
      users.findById.mockResolvedValue(makeUser());

      await expect(service.getProfile('user-1')).resolves.toEqual({
        id: 'user-1',
        email: 'anna@example.com',
        isDemo: false,
      });
    });

    it('rejects a token whose user no longer exists', async () => {
      await expect(service.getProfile('deleted-user')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });
  describe('ensureDemoUser', () => {
    it('creates the demo user with a hashed password', async () => {
      const demo = await service.ensureDemoUser(
        ' Demo@Example.com ',
        'demo-password',
      );

      const [email, passwordHash] = users.upsertDemo.mock.calls[0];
      expect(email).toBe('demo@example.com');
      expect(await argon2.verify(passwordHash, 'demo-password')).toBe(true);
      expect(demo).toEqual({
        id: 'user-1',
        email: 'demo@example.com',
        isDemo: true,
      });
    });

    it('updates the existing demo user when run again', async () => {
      users.findByEmail.mockResolvedValue(makeUser({ isDemo: true }));

      await service.ensureDemoUser('demo@example.com', 'new-password');

      expect(users.upsertDemo).toHaveBeenCalledOnce();
    });

    it('never turns a registered user into the demo user', async () => {
      users.findByEmail.mockResolvedValue(makeUser({ isDemo: false }));

      await expect(
        service.ensureDemoUser('anna@example.com', 'demo-password'),
      ).rejects.toThrow(ConflictException);
      expect(users.upsertDemo).not.toHaveBeenCalled();
    });
  });
});
