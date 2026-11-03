import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { DocumentType } from '../../generated/prisma/enums.js';

// Optional filters chosen before asking (SPEC.md 5.3). The year range is inclusive.
export class MessageFiltersDto {
  @IsOptional()
  @IsEnum(DocumentType)
  type?: DocumentType;

  @IsOptional()
  @IsInt()
  @Min(1990)
  @Max(2100)
  fromYear?: number;

  @IsOptional()
  @IsInt()
  @Min(1990)
  @Max(2100)
  toYear?: number;
}

// Body of POST /conversations/:id/messages.
export class SendMessageDto {
  // A question, not a document: the limit keeps the prompt and its cost small.
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  content!: string;

  // @ValidateNested checks the inner object; @Type tells class-transformer which class it is.
  @IsOptional()
  @ValidateNested()
  @Type(() => MessageFiltersDto)
  filters?: MessageFiltersDto;
}
