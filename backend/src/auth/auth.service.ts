import { ConflictException, Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';
import {
  toPublicUser,
  UsersService,
  type PublicUser,
} from '../users/users.service.js';
import { RegisterDto } from './dto/register.dto.js';

@Injectable()
export class AuthService {
  constructor(private readonly users: UsersService) {}

  async register(dto: RegisterDto): Promise<PublicUser> {
    // Emails are compared case-insensitively, so store them in one form.
    const email = dto.email.trim().toLowerCase();

    if (await this.users.findByEmail(email)) {
      throw new ConflictException('Email is already registered');
    }

    // argon2 adds a random salt and stores it inside the hash string.
    const passwordHash = await argon2.hash(dto.password);
    const user = await this.users.create({ email, passwordHash });
    return toPublicUser(user);
  }
}
