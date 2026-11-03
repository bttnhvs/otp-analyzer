import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import type { DocumentType } from './documents';

// Mirror the responses of backend/src/chat (ConversationsService, citations.ts, SendMessageDto).
export interface ConversationDto {
  id: string;
  title: string;
  createdAt: string; // ISO date
}

export interface CitationDto {
  marker: number; // the n of "[n]" in the answer text
  documentId: string;
  title: string;
  periodYear: number;
  periodQuarter: number | null;
  pageNumber: number;
  snippet: string;
}

export interface MessageDto {
  id: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  citations: CitationDto[] | null; // only on ASSISTANT messages
  createdAt: string;
}

export interface ConversationDetailDto extends ConversationDto {
  messages: MessageDto[]; // oldest first
}

// Optional filters sent with a question. The year range is inclusive.
export interface MessageFilters {
  type?: DocumentType;
  fromYear?: number;
  toYear?: number;
}

@Injectable({ providedIn: 'root' })
export class ConversationsApi {
  private readonly http = inject(HttpClient);

  list(): Observable<ConversationDto[]> {
    return this.http.get<ConversationDto[]>('/api/conversations');
  }

  get(id: string): Observable<ConversationDetailDto> {
    return this.http.get<ConversationDetailDto>(`/api/conversations/${id}`);
  }

  create(title?: string): Observable<ConversationDto> {
    return this.http.post<ConversationDto>('/api/conversations', title ? { title } : {});
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`/api/conversations/${id}`);
  }
}
