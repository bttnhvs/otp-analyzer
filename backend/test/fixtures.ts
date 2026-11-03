import { randomUUID } from 'node:crypto';
import type { Prisma } from './../src/generated/prisma/client.js';
import type { EmbeddingProvider } from './../src/llm/embedding-provider.js';
import type { PrismaService } from './../src/prisma/prisma.service.js';
import { toVectorLiteral } from './../src/prisma/vector.js';

// Creates a READY document with one chunk per text, on pages 1, 2, 3 …, without uploading a PDF.
// The chunks get real vectors from the given provider (the fake one in tests).
export async function addDocument(
  prisma: PrismaService,
  embeddings: EmbeddingProvider,
  userId: string,
  texts: string[],
  data: Partial<Prisma.DocumentUncheckedCreateInput> = {},
): Promise<string> {
  const document = await prisma.document.create({
    data: {
      userId,
      title: 'Q1 2026 report',
      type: 'QUARTERLY_REPORT',
      periodYear: 2026,
      periodQuarter: 1,
      language: 'en',
      fileName: 'report.pdf',
      storagePath: 'not-used',
      status: 'READY',
      ...data,
    },
  });
  const vectors = await embeddings.embed(texts);
  for (const [i, text] of texts.entries()) {
    await prisma.$executeRaw`
      INSERT INTO "Chunk" ("id", "documentId", "pageNumber", "chunkIndex", "content", "embedding")
      VALUES (${randomUUID()}, ${document.id}, ${i + 1}, ${i}, ${text}, ${toVectorLiteral(vectors[i])}::vector)`;
  }
  return document.id;
}
