import { Transform, Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
} from 'class-validator';
import { METRIC_KEYS, type MetricKey } from '../metric-definitions.js';
import { GRANULARITIES, type Granularity } from '../metric-series.js';

// GET /metrics?granularity=quarter|year&keys=ROE,NIM&fromYear=&toYear=. Query values arrive as strings.
export class ListMetricsQueryDto {
  @IsOptional()
  @IsIn(GRANULARITIES)
  granularity: Granularity = 'quarter';

  // "ROE,NIM" → ['ROE', 'NIM']. Every key must be one of the metric definitions; omitted means all.
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value.split(',').map((key) => key.trim())
      : value,
  )
  @IsArray()
  @ArrayNotEmpty()
  @IsIn(METRIC_KEYS, { each: true })
  keys?: MetricKey[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  fromYear?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  toYear?: number;
}
