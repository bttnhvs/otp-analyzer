import { Injectable } from '@nestjs/common';
import type { User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

// What the API may show about a user. Never includes passwordHash.
export interface PublicUser {
  id: string;
  email: string;
  isDemo: boolean;
}

export function toPublicUser(user: User): PublicUser {
  return { id: user.id, email: user.email, isDemo: user.isDemo };
}

// The only place that reads and writes the User table.
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  create(data: { email: string; passwordHash: string }): Promise<User> {
    return this.prisma.user.create({ data });
  }

  // The shared demo account; null until the seed has run.
  findDemo(): Promise<User | null> {
    return this.prisma.user.findFirst({ where: { isDemo: true } });
  }

  // Creates the demo user, or sets a new password on it when the seed runs again.
  upsertDemo(email: string, passwordHash: string): Promise<User> {
    return this.prisma.user.upsert({
      where: { email },
      create: { email, passwordHash, isDemo: true },
      update: { passwordHash },
    });
  }
}
