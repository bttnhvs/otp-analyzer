import { plainToInstance } from 'class-transformer';
import {
  IsInt,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

// A duration like '15m' or '1d', in the format the JWT library accepts.
export type Duration = `${number}${'s' | 'm' | 'h' | 'd'}`;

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

  // Signs the access tokens. Long and random, so it cannot be guessed by brute force.
  @IsString()
  @MinLength(32)
  JWT_SECRET!: string;

  @Matches(/^\d+[smhd]$/, {
    message: "JWT_EXPIRES_IN must look like '15m' or '1d'",
  })
  JWT_EXPIRES_IN: Duration = '1d';

  // Folder for uploaded files, relative to where the backend is started.
  @IsString()
  @MinLength(1)
  UPLOAD_DIR: string = './uploads';

  @IsInt()
  @Min(1)
  MAX_UPLOAD_MB: number = 50;

  @IsInt()
  @Min(1)
  DAILY_UPLOAD_LIMIT: number = 10;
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
