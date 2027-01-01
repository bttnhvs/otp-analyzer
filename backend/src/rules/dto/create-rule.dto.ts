import { IsIn, IsNumber, Max, Min } from 'class-validator';
import { RuleCondition } from '../../generated/prisma/enums.js';
import { RULE_SUBJECT_KEYS, type RuleSubject } from '../rule-subjects.js';

// POST /rules body, e.g. { subject: 'PRICE_TO_BOOK', condition: 'BELOW', threshold: 1.5 }.
export class CreateRuleDto {
  @IsIn(RULE_SUBJECT_KEYS)
  subject!: RuleSubject;

  @IsIn(Object.values(RuleCondition))
  condition!: RuleCondition;

  // In the subject's unit, with two decimals, as the app shows figures. The limits fit the
  // Decimal(12, 4) column, so a bad number is a 400 and not a database error.
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 })
  @Min(-99_999_999)
  @Max(99_999_999)
  threshold!: number;
}
