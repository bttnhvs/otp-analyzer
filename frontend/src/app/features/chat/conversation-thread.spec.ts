import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { ChatStreamApi, ChatStreamError, type ChatStreamEvent } from '../../core/api/chat-stream';
import type { CitationDto, ConversationDetailDto } from '../../core/api/conversations';
import { ChatStore } from './chat-store';
import { ConversationThread, EXAMPLE_QUESTIONS } from './conversation-thread';

const conversation: ConversationDetailDto = {
  id: 'conv-1',
  title: 'Net interest margin',
  createdAt: '2026-11-01T10:00:00.000Z',
  messages: [
    {
      id: 'msg-1',
      role: 'USER',
      content: 'What was the margin?',
      citations: null,
      createdAt: '2026-11-01T10:00:00.000Z',
    },
    {
      id: 'msg-2',
      role: 'ASSISTANT',
      content: 'It was 4.1% in 2026 Q1 [1].',
      citations: [],
      createdAt: '2026-11-01T10:00:05.000Z',
    },
  ],
};

describe('ConversationThread', () => {
  let httpTesting: HttpTestingController;
  let fixture: ComponentFixture<ConversationThread>;
  let element: HTMLElement;
  // Each send() gets a fresh stream that the test pushes events into.
  let stream: Subject<ChatStreamEvent>;
  let send: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    send = vi.fn(() => {
      stream = new Subject<ChatStreamEvent>();
      return stream;
    });
    TestBed.configureTestingModule({
      imports: [ConversationThread],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ChatStreamApi, useValue: { send } },
      ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ConversationThread);
    element = fixture.nativeElement;
  });

  // The thread uses the chat store (to refresh the list after a delete), and creating it loads the list once.
  function flushListRequest() {
    httpTesting.expectOne({ method: 'GET', url: '/api/conversations' }).flush([]);
  }

  async function open(detail: ConversationDetailDto = conversation) {
    fixture.componentRef.setInput('id', detail.id);
    fixture.detectChanges();
    httpTesting.expectOne(`/api/conversations/${detail.id}`).flush(detail);
    flushListRequest();
    await fixture.whenStable();
  }

  it('shows the title and the messages in order', async () => {
    await open();

    expect(element.querySelector('h1')!.textContent).toContain('Net interest margin');
    const items = [...element.querySelectorAll('.messages li')];
    expect(items.map((item) => item.className)).toEqual(['question', 'answer']);
    expect(items[0].textContent).toContain('What was the margin?');
    expect(items[1].textContent).toContain('It was 4.1% in 2026 Q1 [1].');
  });

  it('sends an example question, then loads the title the backend gave', async () => {
    await open({ ...conversation, title: 'New conversation', messages: [] });

    element.querySelector<HTMLButtonElement>('.examples button')!.click();
    expect(send).toHaveBeenCalledWith('conv-1', EXAMPLE_QUESTIONS.en[0]);

    stream.next({ type: 'token', text: 'It rose.' });
    stream.next({ type: 'done', messageId: 'msg-2' });
    stream.complete();
    fixture.detectChanges();
    httpTesting
      .expectOne('/api/conversations/conv-1')
      .flush({ ...conversation, title: EXAMPLE_QUESTIONS.en[0] });
    flushListRequest();
    await fixture.whenStable();

    expect(element.querySelector('h1')!.textContent).toContain(EXAMPLE_QUESTIONS.en[0]);
    expect(element.querySelector('.examples')).toBeNull();
  });

  it('sends the question typed on the home page, once', async () => {
    const store = TestBed.inject(ChatStore);
    store.handOver('conv-1', 'How did ROE change?');
    await open({ ...conversation, messages: [] });

    expect(send).toHaveBeenCalledExactlyOnceWith('conv-1', 'How did ROE change?');
    expect(store.takeQuestion('conv-1')).toBeNull();
  });

  it('does not send a question that waits for another conversation', async () => {
    TestBed.inject(ChatStore).handOver('conv-2', 'How did ROE change?');
    await open();

    expect(send).not.toHaveBeenCalled();
  });

  it('shows the sources under an answer that has citations', async () => {
    const citation: CitationDto = {
      marker: 1,
      documentId: 'doc-1',
      title: 'Q1 2026 report',
      periodYear: 2026,
      periodQuarter: 1,
      pageNumber: 4,
      snippet: 'Net interest margin was 4.1%',
    };
    const [question, answer] = conversation.messages;
    await open({ ...conversation, messages: [question, { ...answer, citations: [citation] }] });

    const lists = element.querySelectorAll('app-citation-list');
    expect(lists).toHaveLength(1);
    expect(lists[0].closest('li')!.className).toBe('answer');
  });

  it('opens the source of a marker, and closes it when leaving the conversation', async () => {
    const citation: CitationDto = {
      marker: 1,
      documentId: 'doc-1',
      title: 'Q1 2026 report',
      periodYear: 2026,
      periodQuarter: 1,
      pageNumber: 4,
      snippet: '',
    };
    const [question, answer] = conversation.messages;
    await open({ ...conversation, messages: [question, { ...answer, citations: [citation] }] });
    const store = TestBed.inject(ChatStore);

    element.querySelector<HTMLButtonElement>('app-answer-text button')!.click();
    expect(store.source()).toEqual(citation);

    fixture.destroy();
    expect(store.source()).toBeNull();
  });

  it('invites a first question in an empty conversation', async () => {
    await open({ ...conversation, messages: [] });

    expect(element.textContent).toContain('Ask something about your documents');
    expect(element.querySelectorAll('.examples button')).toHaveLength(EXAMPLE_QUESTIONS.en.length);
  });

  it('says so when the conversation does not exist', async () => {
    fixture.componentRef.setInput('id', 'missing');
    fixture.detectChanges();
    httpTesting
      .expectOne('/api/conversations/missing')
      .flush({ message: 'Conversation not found' }, { status: 404, statusText: 'Not Found' });
    flushListRequest();
    await fixture.whenStable();

    expect(element.querySelector('[role="alert"]')!.textContent).toContain('does not exist');
  });

  describe('deleting', () => {
    function clickDelete() {
      element.querySelector<HTMLButtonElement>('button.danger')!.click();
      fixture.detectChanges();
    }

    it('does nothing when the user cancels', async () => {
      await open();
      vi.spyOn(window, 'confirm').mockReturnValue(false);

      clickDelete();

      httpTesting.expectNone({ method: 'DELETE' });
    });

    it('deletes after confirmation and goes back to the chat page', async () => {
      await open();
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      clickDelete();
      const request = httpTesting.expectOne('/api/conversations/conv-1');
      expect(request.request.method).toBe('DELETE');
      request.flush(null, { status: 204, statusText: 'No Content' });

      expect(navigate).toHaveBeenCalledWith(['/chat']);
      TestBed.tick();
      flushListRequest();
    });

    it('shows an error and stays when the delete fails', async () => {
      await open();
      vi.spyOn(window, 'confirm').mockReturnValue(true);

      clickDelete();
      httpTesting
        .expectOne('/api/conversations/conv-1')
        .flush(null, { status: 500, statusText: 'Server Error' });
      await fixture.whenStable();

      expect(element.querySelector('[role="alert"]')!.textContent).toContain('Could not delete');
    });
  });

  describe('asking a question', () => {
    const citation: CitationDto = {
      marker: 1,
      documentId: 'doc-1',
      title: 'Q1 2026 report',
      periodYear: 2026,
      periodQuarter: 1,
      pageNumber: 4,
      snippet: 'Net interest margin was 4.1%',
    };

    function textarea() {
      return element.querySelector('textarea')!;
    }

    function type(text: string) {
      textarea().value = text;
      textarea().dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    function pressEnter(shiftKey = false) {
      textarea().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey }));
      fixture.detectChanges();
    }

    function emit(event: ChatStreamEvent) {
      stream.next(event);
      fixture.detectChanges();
    }

    function items() {
      return [...element.querySelectorAll('.messages li')].map((item) => item.textContent!.trim());
    }

    it('shows the answer as it streams, then keeps it in the thread', async () => {
      await open({ ...conversation, messages: [] });

      type('  What was the profit?  ');
      // jsdom cannot submit a form from a button click, so submit the form directly.
      element.querySelector('form')!.dispatchEvent(new Event('submit'));
      fixture.detectChanges();

      expect(send).toHaveBeenCalledWith('conv-1', 'What was the profit?');
      expect(textarea().value).toBe('');
      expect(element.querySelector<HTMLButtonElement>('form button')!.disabled).toBe(true);
      expect(items().map(squash)).toEqual(['You:What was the profit?', 'Assistant:Thinking…']);

      emit({ type: 'token', text: 'Profit was ' });
      emit({ type: 'token', text: 'HUF 300 billion [1].' });
      expect(element.querySelector('[aria-busy="true"]')!.textContent).toContain(
        'Profit was HUF 300 billion.',
      );

      emit({ type: 'citations', citations: [citation] });
      emit({ type: 'done', messageId: 'msg-9' });
      stream.complete();
      fixture.detectChanges();

      expect(element.querySelector('[aria-busy]')).toBeNull();
      const [question, answer] = element.querySelectorAll('.messages li');
      expect(squash(question.textContent!).trim()).toBe('You:What was the profit?');
      expect(answer.textContent).toContain('Profit was HUF 300 billion [1].');
      // The sources stay under the saved answer.
      expect(answer.querySelector('app-citation-list')!.textContent).toContain('page 4');
      expect(element.querySelector<HTMLButtonElement>('form button')!.textContent).toContain(
        'Send',
      );
    });

    it('sends with Enter but not with Shift+Enter', async () => {
      await open();
      type('What was the margin?');

      pressEnter(true);
      expect(send).not.toHaveBeenCalled();

      pressEnter();
      expect(send).toHaveBeenCalledWith('conv-1', 'What was the margin?');
    });

    it('does not send an empty question', async () => {
      await open();
      type('   ');

      pressEnter();

      expect(send).not.toHaveBeenCalled();
    });

    it('shows the error and gives the question back when the answer fails', async () => {
      await open({ ...conversation, messages: [] });
      type('What was the profit?');
      pressEnter();
      emit({ type: 'token', text: 'Profit' });

      stream.error(new ChatStreamError('The answer could not be generated. Please try again.'));
      fixture.detectChanges();

      expect(element.querySelector('[role="alert"]')!.textContent).toContain(
        'could not be generated',
      );
      expect(element.querySelector('.messages')).toBeNull();
      expect(textarea().value).toBe('What was the profit?');
    });

    it('sends the failed question again with "Try again"', async () => {
      await open();
      type('What was the profit?');
      pressEnter();
      stream.error(new ChatStreamError('The connection was interrupted.'));
      fixture.detectChanges();
      type('something else');

      element.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
      fixture.detectChanges();

      expect(send).toHaveBeenLastCalledWith('conv-1', 'What was the profit?');
      expect(element.querySelector('[role="alert"]')).toBeNull();
      expect(element.querySelector('[aria-busy="true"]')).not.toBeNull();
    });

    it('stops the answer when another conversation is opened', async () => {
      await open();
      type('What was the margin?');
      pressEnter();
      expect(stream.observed).toBe(true);

      fixture.componentRef.setInput('id', 'conv-2');
      fixture.detectChanges();

      // Unsubscribing aborts the request (see ChatStreamApi).
      expect(stream.observed).toBe(false);
      httpTesting.expectOne('/api/conversations/conv-2');
    });
  });
});

// Collapses the whitespace that the template's line breaks leave in textContent.
function squash(text: string): string {
  return text.replace(/\s+/g, ' ');
}
