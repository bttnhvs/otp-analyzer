import { HttpClient, type HttpEvent } from '@angular/common/http';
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

// Fields of the multipart upload (backend CreateDocumentDto plus the file).
export interface UploadDocumentForm {
  file: File;
  title: string;
  type: DocumentType;
  periodYear: number;
  periodQuarter: number | null;
  language: 'hu' | 'en';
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

  get(id: string): Observable<DocumentDto> {
    return this.http.get<DocumentDto>(`/api/documents/${id}`);
  }

  // The PDF as a Blob. Loaded through HttpClient so the auth interceptor adds the token,
  // which a plain <iframe src> could not do.
  file(id: string): Observable<Blob> {
    return this.http.get(`/api/documents/${id}/file`, { responseType: 'blob' });
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`/api/documents/${id}`);
  }

  // Emits progress events while the file is sent, then the response with the created document.
  upload(form: UploadDocumentForm): Observable<HttpEvent<DocumentDto>> {
    const body = new FormData();
    body.append('file', form.file);
    body.append('title', form.title);
    body.append('type', form.type);
    body.append('periodYear', String(form.periodYear));
    if (form.periodQuarter !== null) {
      body.append('periodQuarter', String(form.periodQuarter));
    }
    body.append('language', form.language);

    return this.http.post<DocumentDto>('/api/documents', body, {
      reportProgress: true,
      observe: 'events',
    });
  }
}
