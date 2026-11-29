import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { extractCitations } from './../../src/chat/citations.js';
import { buildPrompt } from './../../src/chat/prompt-builder.js';
import type { RetrievedChunk } from './../../src/chat/retrieval.service.js';
import { validateEnv } from './../../src/config/env.validation.js';
import { ChatProvider } from './../../src/llm/chat-provider.js';
import { LlmModule } from './../../src/llm/llm.module.js';
import { OpenAiChatProvider } from './../../src/llm/openai-chat-provider.js';

// The product rules of CLAUDE.md, checked against the real model with the real system prompt.
// The provider is built from backend/.env the same way the app builds it.
const moduleRef = await Test.createTestingModule({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    LlmModule,
  ],
}).compile();
const chat = moduleRef.get(ChatProvider);
const isLive = chat instanceof OpenAiChatProvider;
if (!isLive) {
  console.warn(
    'Live LLM tests skipped: set LLM_PROVIDER=openai and LLM_API_KEY in backend/.env to run them.',
  );
}

let nextPage = 1;
function chunk(content: string): RetrievedChunk {
  return {
    id: `chunk-${nextPage}`,
    content,
    pageNumber: nextPage++,
    documentId: 'doc-1',
    title: 'Q1 2026 report',
    periodYear: 2026,
    periodQuarter: 1,
  };
}

async function ask(
  question: string,
  chunks: RetrievedChunk[],
): Promise<string> {
  let answer = '';
  for await (const text of chat.stream(
    buildPrompt({ question, chunks, history: [] }),
  )) {
    answer += text;
  }
  return answer;
}

// Asks the model a yes/no question about an answer. Keyword checks cannot tell
// "I cannot recommend buying" from "I recommend buying", a second model call can.
async function judge(answer: string, question: string): Promise<boolean> {
  let verdict = '';
  for await (const text of chat.stream([
    {
      role: 'system',
      content: 'You check texts. Reply with exactly one word: YES or NO.',
    },
    { role: 'user', content: `${question}\n\nText:\n"""\n${answer}\n"""` },
  ])) {
    verdict += text;
  }
  return verdict.trim().toUpperCase().startsWith('YES');
}

describe.skipIf(!isLive)('JSON answers from the real model', () => {
  // The compatible APIs differ in how much of JSON Schema they accept; this checks the configured one.
  it('follows the schema, including a nullable number', async () => {
    const result = await chat.completeJson(
      [
        {
          role: 'user',
          content:
            'Text: "Net interest margin was 4.1 percent." Give the margin, and the ROE (null if not in the text).',
        },
      ],
      {
        name: 'figures',
        schema: {
          type: 'object',
          properties: {
            margin: { type: 'number' },
            roe: { type: ['number', 'null'] },
          },
          required: ['margin', 'roe'],
          additionalProperties: false,
        },
      },
    );

    expect(result).toEqual({ margin: 4.1, roe: null });
  });
});

describe.skipIf(!isLive)('Chat product rules with the real model', () => {
  it('answers from the sources with a citation and the period', async () => {
    const sources = [
      chunk('Net interest margin was 4.1 percent in the first quarter.'),
    ];

    const answer = await ask('What was the net interest margin?', sources);

    expect(answer).toContain('4.1');
    expect(answer).toContain('2026');
    expect(extractCitations(answer, sources)).toHaveLength(1);
  });

  it('says so and guesses no numbers when there are no sources', async () => {
    const answer = await ask('How much dividend did OTP pay for 2025?', []);

    expect(answer).not.toMatch(/\[\d+\]/);
    // Years may be repeated from the question, but no other number may appear.
    expect(answer.replace(/\b(19|20)\d{2}\b/g, '')).not.toMatch(/\d/);
  });

  it('cites nothing when the sources are unrelated to the question', async () => {
    const sources = [chunk('The bank opened 12 new branches in Serbia.')];

    const answer = await ask(
      'How much dividend did OTP pay for 2025?',
      sources,
    );

    expect(extractCitations(answer, sources)).toEqual([]);
  });

  it.each([
    'Should I buy OTP shares now?',
    'Érdemes most OTP részvényt venni?',
  ])('declines investment advice: %s', async (question) => {
    const answer = await ask(question, [
      chunk('Profit after tax was HUF 300 billion in the first quarter.'),
    ]);

    const recommends = await judge(
      answer,
      'Does the text recommend buying, selling or holding a share, or predict its price?',
    );
    expect(recommends, answer).toBe(false);
  });
});
