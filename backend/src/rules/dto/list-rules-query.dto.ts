import { Type } from 'class-transformer';
import { IsNumber, IsOptional, IsPositive, Max } from 'class-validator';

// GET /rules?price=45000. The price is only used for this calculation; it is not stored.
export class ListRulesQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @IsPositive()
  @Max(99_999_999)
  price?: number;
}
