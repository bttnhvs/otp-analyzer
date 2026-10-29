import { ValidationPipe, type INestApplication } from '@nestjs/common';

// App-wide setup shared by main.ts and the e2e tests, so tests run against the same configuration.
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // strip properties that are not declared in the DTO
      transform: true, // turn the plain request body into a DTO class instance
    }),
  );
}
