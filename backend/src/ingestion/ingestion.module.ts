import { Module } from '@nestjs/common';
import { PdfTextExtractor } from './pdf-text-extractor.js';

// Turns uploaded documents into searchable chunks (extraction, chunking, embedding).
// For now it only provides the PDF text extraction step.
@Module({
  providers: [PdfTextExtractor],
  exports: [PdfTextExtractor],
})
export class IngestionModule {}
