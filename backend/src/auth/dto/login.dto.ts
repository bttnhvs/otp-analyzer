import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';

// No minimum length here: login does not need to reveal the password rules.
export class LoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password!: string;
}
