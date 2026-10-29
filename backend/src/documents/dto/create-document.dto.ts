import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { DocumentType } from '../../generated/prisma/enums.js';

// The text fields of the multipart upload form. The file itself is validated in DocumentsService.
// Multipart fields always arrive as strings; @Type(() => Number) converts the numeric ones first.
export class CreateDocumentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @IsEnum(DocumentType)
  type!: DocumentType;

  @Type(() => Number)
  @IsInt()
  @Min(1990)
  @Max(2100)
  periodYear!: number;

  // Required for quarterly reports (the dashboard needs it), optional for everything else.
  @ValidateIf(
    (dto: CreateDocumentDto) =>
      dto.type === DocumentType.QUARTERLY_REPORT ||
      dto.periodQuarter !== undefined,
  )
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(4)
  periodQuarter?: number;

  @IsIn(['hu', 'en'])
  language!: string;
}
