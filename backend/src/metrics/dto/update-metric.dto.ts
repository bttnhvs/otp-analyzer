import { IsNumber, Max, Min } from 'class-validator';

// PATCH /metrics/:id body: the corrected value in the metric's unit (e.g. 18.3 for 18.3%, 267.93 for HUF bn).
export class UpdateMetricDto {
  // The column is Decimal(12, 4): at most 4 decimals and 8 digits before the point.
  // Checking it here gives a 400 instead of a database error.
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 4 })
  @Min(-99_999_999)
  @Max(99_999_999)
  value!: number;
}
