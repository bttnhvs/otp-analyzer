import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

// Mirror backend/prisma/schema.prisma and DocumentResponse in backend/src/documents.
export type DocumentType =
  'QUARTERLY_REPORT' | 'ANNUAL_REPORT' | 'INVESTOR_PRESENTATION' | 'ANNOUNCEMENT' | 'OTHER';

export type DocumentStatus = 'UPLOADED' | 'PROCESSING' | 'READY' | 'FAILED';

export interface DocumentDto {
  id: string;
  title: string;
  type: DocumentType;
  periodYear: number;
  periodQuarter: number | null;
  language: 'hu' | 'en';
  fileName: string;
  pageCount: number | null;
  status: DocumentStatus;
  errorMessage: string | null;
  createdAt: string; // ISO date; JSON has no Date type
}

export interface DocumentFilters {
  type?: DocumentType;
  year?: number;
  quarter?: number;
}

@Injectable({ providedIn: 'root' })
export class DocumentsApi {
  private readonly http = inject(HttpClient);

  list(filters: DocumentFilters): Observable<DocumentDto[]> {
    // Only send the filters that are set: ?type=&year= would be invalid for the backend.
    const params: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined) {
        params[key] = value;
      }
    }
    return this.http.get<DocumentDto[]>('/api/documents', { params });
  }
}
