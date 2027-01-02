-- CreateTable
CREATE TABLE "CountryProfit" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "value" DECIMAL(12,4) NOT NULL,
    "sourcePage" INTEGER NOT NULL,
    "sourceSnippet" TEXT NOT NULL,

    CONSTRAINT "CountryProfit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CountryProfit_documentId_country_key" ON "CountryProfit"("documentId", "country");

-- AddForeignKey
ALTER TABLE "CountryProfit" ADD CONSTRAINT "CountryProfit_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document"("id") ON DELETE CASCADE ON UPDATE CASCADE;
