import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import type { MetricUnit } from './metrics';

export type RuleCondition = 'BELOW' | 'ABOVE';

// Mirrors CreateRuleDto in backend/src/rules/dto/create-rule.dto.ts.
export interface CreateRuleDto {
  subject: string; // PRICE_TO_BOOK, PRICE_TO_EARNINGS or a metric key
  condition: RuleCondition;
  threshold: number;
}

// Mirrors EvaluatedRule in backend/src/rules/rules.service.ts: a rule with its result.
export interface RuleDto extends CreateRuleDto {
  id: string;
  names: { hu: string; en: string };
  unit: MetricUnit | null; // null: a ratio has no unit
  met: boolean | null; // null = no figure to compare with yet
  current: {
    value: number;
    periodYear: number;
    periodQuarter: number;
    price: number | null; // the share price used; only for P/B and P/E
    documentId: string | null;
    sourcePage: number | null;
  } | null;
}

@Injectable({ providedIn: 'root' })
export class RulesApi {
  private readonly http = inject(HttpClient);

  // Without a price, P/B and P/E use the closing price of the newest report.
  list(price: number | null = null): Observable<RuleDto[]> {
    return this.http.get<RuleDto[]>('/api/rules', { params: price === null ? {} : { price } });
  }

  create(rule: CreateRuleDto): Observable<unknown> {
    return this.http.post('/api/rules', rule);
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`/api/rules/${id}`);
  }
}
