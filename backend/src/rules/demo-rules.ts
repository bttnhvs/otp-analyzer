import type { CreateRuleDto } from './dto/create-rule.dto.js';

// Example rules of the shared demo account: a ratio that depends on the price, and two metrics.
// The thresholds are only examples, not a view on what is cheap or safe.
export const DEMO_RULES: CreateRuleDto[] = [
  { subject: 'PRICE_TO_BOOK', condition: 'ABOVE', threshold: 2 },
  { subject: 'ROE', condition: 'ABOVE', threshold: 20 },
  { subject: 'CET1', condition: 'BELOW', threshold: 16 },
];
