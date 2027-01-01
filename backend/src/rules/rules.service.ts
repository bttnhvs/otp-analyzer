import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Rule } from '../generated/prisma/client.js';
import type { MetricUnit } from '../metrics/metric-definitions.js';
import { MetricsService } from '../metrics/metrics.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateRuleDto } from './dto/create-rule.dto.js';
import {
  findCurrentValue,
  isMet,
  type CurrentValue,
} from './rule-evaluation.js';
import { RULE_SUBJECTS, type RuleSubject } from './rule-subjects.js';

export const MAX_RULES_PER_USER = 20;

export interface StoredRule {
  id: string;
  subject: RuleSubject;
  condition: Rule['condition'];
  threshold: number;
}

// A rule with its result. States a fact about the user's own condition, never advice (SPEC.md 3).
export interface EvaluatedRule extends StoredRule {
  names: { hu: string; en: string };
  unit: MetricUnit | null;
  met: boolean | null; // null = no figure to compare with yet
  current: CurrentValue | null;
}

@Injectable()
export class RulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly metrics: MetricsService,
  ) {}

  // Every rule of the user, checked against the newest figures.
  async list(userId: string, price?: number): Promise<EvaluatedRule[]> {
    const rules = await this.prisma.rule.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });
    if (rules.length === 0) {
      return [];
    }
    const series = await this.metrics.list(userId, { granularity: 'quarter' });

    return rules.map(toStoredRule).flatMap((rule) => {
      const subject = RULE_SUBJECTS.find((s) => s.key === rule.subject);
      if (!subject) {
        return []; // a metric that was removed from the definitions later
      }
      const current = findCurrentValue(rule.subject, series, price);
      return {
        ...rule,
        names: subject.names,
        unit: subject.unit,
        met: current && isMet(rule.condition, current.value, rule.threshold),
        current,
      };
    });
  }

  async create(userId: string, dto: CreateRuleDto): Promise<StoredRule> {
    const count = await this.prisma.rule.count({ where: { userId } });
    if (count >= MAX_RULES_PER_USER) {
      throw new ConflictException(
        `You can have at most ${MAX_RULES_PER_USER} rules. Delete one to add another.`,
      );
    }
    const rule = await this.prisma.rule.create({
      data: {
        userId,
        subject: dto.subject,
        condition: dto.condition,
        threshold: dto.threshold,
      },
    });
    return toStoredRule(rule);
  }

  // For the demo seed: adds the rules only if the user has none, so running the seed again adds no copies.
  // Returns how many were added.
  async createIfNone(userId: string, rules: CreateRuleDto[]): Promise<number> {
    if ((await this.prisma.rule.count({ where: { userId } })) > 0) {
      return 0;
    }
    // One by one, not createMany: each gets its own createdAt, which is the order of the list.
    for (const rule of rules) {
      await this.create(userId, rule);
    }
    return rules.length;
  }

  // One query that checks the owner and deletes. Another user's rule looks like a missing one (404).
  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.rule.deleteMany({
      where: { id, userId },
    });
    if (count === 0) {
      throw new NotFoundException('Rule not found');
    }
  }
}

// Decimal → number for the JSON response, and only the fields the client needs.
function toStoredRule(rule: Rule): StoredRule {
  return {
    id: rule.id,
    subject: rule.subject as RuleSubject, // checked by CreateRuleDto before it was stored
    condition: rule.condition,
    threshold: rule.threshold.toNumber(),
  };
}
