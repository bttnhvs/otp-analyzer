import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import type { User } from '../generated/prisma/client.js';
import {
  toPublicUser,
  UsersService,
  type PublicUser,
} from '../users/users.service.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';

export interface AuthResponse {
  accessToken: string;
  user: PublicUser;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResponse> {
    const email = normalizeEmail(dto.email);

    if (await this.users.findByEmail(email)) {
      throw new ConflictException('Email is already registered');
    }

    // argon2 adds a random salt and stores it inside the hash string.
    const passwordHash = await argon2.hash(dto.password);
    const user = await this.users.create({ email, passwordHash });
    return this.createAuthResponse(user);
  }

  async login(dto: LoginDto): Promise<AuthResponse> {
    const user = await this.users.findByEmail(normalizeEmail(dto.email));

    // Same error for unknown email and wrong password, so the response does not reveal who is registered.
    if (!user || !(await argon2.verify(user.passwordHash, dto.password))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    return this.createAuthResponse(user);
  }

  // Opens the shared demo account without a password, so none has to be published.
  // Safe to leave public: it can only ever return the demo user, which cannot change data (NoDemoGuard).
  async loginAsDemo(): Promise<AuthResponse> {
    const demo = await this.users.findDemo();
    if (!demo) {
      throw new NotFoundException('The demo account is not set up');
    }
    return this.createAuthResponse(demo);
  }

  // Used by `npm run seed:demo`. Running it again only updates the password.
  async ensureDemoUser(email: string, password: string): Promise<PublicUser> {
    const normalized = normalizeEmail(email);
    const existing = await this.users.findByEmail(normalized);
    // Never turn a real account into the shared demo account.
    if (existing && !existing.isDemo) {
      throw new ConflictException(
        `${normalized} is a registered user, not the demo user`,
      );
    }
    const passwordHash = await argon2.hash(password);
    return toPublicUser(await this.users.upsertDemo(normalized, passwordHash));
  }

  async getProfile(userId: string): Promise<PublicUser> {
    const user = await this.users.findById(userId);
    // The token can outlive the user (e.g. account deleted), so a valid token alone is not enough.
    if (!user) {
      throw new UnauthorizedException('User no longer exists');
    }
    return toPublicUser(user);
  }

  private async createAuthResponse(user: User): Promise<AuthResponse> {
    // `sub` (subject) is the standard JWT claim for "who this token belongs to".
    const accessToken = await this.jwt.signAsync({ sub: user.id });
    return { accessToken, user: toPublicUser(user) };
  }
}

// Emails are compared case-insensitively, so store and look them up in one form.
function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
