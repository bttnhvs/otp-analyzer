import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  configureApp(app);
  // On SIGTERM (docker stop, a new deploy) close the server and the database connection before exiting.
  app.enableShutdownHooks();
  app.enableCors({ origin: config.getOrThrow<string>('FRONTEND_ORIGIN') });

  await app.listen(config.getOrThrow<number>('PORT'));
}
await bootstrap();
