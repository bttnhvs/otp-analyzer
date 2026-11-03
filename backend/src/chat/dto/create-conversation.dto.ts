import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

// Body of POST /conversations. Without a title the conversation is called "New conversation".
export class CreateConversationDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;
}
