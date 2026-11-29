-- CreateTable
CREATE TABLE "MetricValue" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" DECIMAL(12,4),
    "unit" TEXT NOT NULL,
    "sourcePage" INTEGER,
    "sourceSnippet" TEXT,
    "manuallyEdited" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "MetricValue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MetricValue_documentId_key_key" ON "MetricValue"("documentId", "key");

-- AddForeignKey
ALTER TABLE "MetricValue" ADD CONSTRAINT "MetricValue_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document"("id") ON DELETE CASCADE ON UPDATE CASCADE;
