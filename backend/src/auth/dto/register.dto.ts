import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

// Shape of the POST /auth/register body. The global ValidationPipe rejects anything else with 400.
export class RegisterDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128) // hashing very long inputs is slow, so cap it
  password!: string;
}
