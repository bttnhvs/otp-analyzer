import { plainToInstance } from 'class-transformer';
import { IsInt, IsUrl, Max, Min, validateSync } from 'class-validator';

// Environment variables the app needs. Extend this class when a feature adds a new variable.
class EnvironmentVariables {
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  @IsUrl({ require_tld: false })
  FRONTEND_ORIGIN: string = 'http://localhost:4200';

  // No default: the app should not start against a database nobody configured.
  @IsUrl({ protocols: ['postgresql'], require_tld: false })
  DATABASE_URL!: string;
}

// Called by ConfigModule at startup. Throws, so the app refuses to start with a broken config.
export function validateEnv(config: Record<string, unknown>) {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validated, { skipMissingProperties: false });

  if (errors.length > 0) {
    throw new Error(`Invalid environment variables:\n${errors.toString()}`);
  }
  return validated;
}
