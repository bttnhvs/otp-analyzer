import { plainToInstance } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsInt,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  MinLength,
  ValidateIf,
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

  // Where uploaded files are kept. 'local': UPLOAD_DIR on the server's disk.
  // 'database': the StoredFile table, for hosts whose disk is wiped on restart.
  @IsIn(['local', 'database'])
  STORAGE_DRIVER: 'local' | 'database' = 'local';

  // Folder for uploaded files, relative to where the backend is started. Used when STORAGE_DRIVER=local.
  @IsString()
  @MinLength(1)
  UPLOAD_DIR: string = './uploads';

  @IsInt()
  @Min(1)
  MAX_UPLOAD_MB: number = 50;

  @IsInt()
  @Min(1)
  DAILY_UPLOAD_LIMIT: number = 10;

  // Questions per user per 24 hours; each one is a paid model call.
  @IsInt()
  @Min(1)
  DAILY_MESSAGE_LIMIT: number = 50;

  // The same for the shared demo account. Stricter, because every visitor uses it.
  @IsInt()
  @Min(1)
  DEMO_DAILY_MESSAGE_LIMIT: number = 10;

  // 'fake' needs no API key: a fixed test answer, for tests and for running the app offline.
  @IsIn(['openai', 'fake'])
  LLM_PROVIDER: 'openai' | 'fake' = 'fake';

  // Only required when a real provider is selected.
  @ValidateIf((env: EnvironmentVariables) => env.LLM_PROVIDER === 'openai')
  @IsString()
  @MinLength(1)
  LLM_API_KEY?: string;

  @IsString()
  @MinLength(1)
  LLM_CHAT_MODEL: string = 'gpt-5-mini';

  // An OpenAI-compatible API. For Google Gemini: https://generativelanguage.googleapis.com/v1beta/openai
  @IsUrl({
    protocols: ['https', 'http'],
    require_protocol: true,
    require_tld: false,
  })
  LLM_BASE_URL: string = 'https://api.openai.com/v1';

  // 'fake' needs no API key: deterministic vectors for tests and for running the app offline.
  @IsIn(['openai', 'fake'])
  EMBEDDING_PROVIDER: 'openai' | 'fake' = 'fake';

  // Only required when a real provider is selected.
  @ValidateIf(
    (env: EnvironmentVariables) => env.EMBEDDING_PROVIDER === 'openai',
  )
  @IsString()
  @MinLength(1)
  EMBEDDING_API_KEY?: string;

  @IsString()
  @MinLength(1)
  EMBEDDING_MODEL: string = 'text-embedding-3-small';

  // An OpenAI-compatible API, like LLM_BASE_URL. For Google Gemini:
  // https://generativelanguage.googleapis.com/v1beta/openai with EMBEDDING_MODEL=gemini-embedding-001.
  @IsUrl({
    protocols: ['https', 'http'],
    require_protocol: true,
    require_tld: false,
  })
  EMBEDDING_BASE_URL: string = 'https://api.openai.com/v1';

  // pgvector's HNSW index supports at most 2000 dimensions (ARCHITECTURE.md 3).
  @IsInt()
  @Min(1)
  @Max(2000)
  EMBEDDING_DIMENSION: number = 1536;

  // The shared demo account that `npm run seed:demo` creates (SPEC.md 2). example.com is reserved for examples,
  // so the address can never belong to a real person.
  @IsEmail()
  DEMO_EMAIL: string = 'demo@example.com';

  // Only the seed command needs it; the app starts without it. Same minimum as a registered password.
  @IsOptional()
  @IsString()
  @MinLength(8)
  DEMO_PASSWORD?: string;
}

// Called by ConfigModule at startup. Throws, so the app refuses to start with a broken config.
export function validateEnv(config: Record<string, unknown>) {
  // A line like "EMBEDDING_MODEL=" in .env means "not set", so the default above applies.
  const provided = Object.fromEntries(
    Object.entries(config).filter(([, value]) => value !== ''),
  );
  const validated = plainToInstance(EnvironmentVariables, provided, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validated, { skipMissingProperties: false });

  if (errors.length > 0) {
    throw new Error(`Invalid environment variables:\n${errors.toString()}`);
  }
  return validated;
}
