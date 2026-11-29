import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { INestApplicationContext } from '@nestjs/common';
import { AppModule } from '../app.module.js';
import { PrismaService } from '../prisma/prisma.service.js';

// Runs a command for the registered user whose email is the first argument:
// `npm run <command> -- anna@example.com`. Shared by the scripts in this folder.
export async function runForUser(
  command: string,
  run: (app: INestApplicationContext, userId: string) => Promise<void>,
): Promise<void> {
  const logger = new Logger(command);
  const email = process.argv[2];
  if (!email) {
    logger.error(`Usage: npm run ${command} -- <email of a registered user>`);
    process.exitCode = 1;
    return;
  }
  // An application context: the app's services without the HTTP server.
  const app = await NestFactory.createApplicationContext(AppModule);
  try {
    const user = await app
      .get(PrismaService)
      .user.findUnique({ where: { email }, select: { id: true } });
    if (!user) {
      logger.error(`No user with email ${email}. Register in the app first.`);
      process.exitCode = 1;
      return;
    }
    await run(app, user.id);
  } finally {
    await app.close();
  }
}
