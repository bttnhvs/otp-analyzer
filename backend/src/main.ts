import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // strip properties that are not declared in the DTO
      transform: true, // turn the plain request body into a DTO class instance
    }),
  );
  app.enableCors({ origin: config.getOrThrow<string>('FRONTEND_ORIGIN') });

  await app.listen(config.getOrThrow<number>('PORT'));
}
await bootstrap();
