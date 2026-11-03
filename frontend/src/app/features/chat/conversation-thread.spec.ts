import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { ConversationDetailDto } from '../../core/api/conversations';
import { ConversationThread } from './conversation-thread';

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

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ConversationThread],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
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

  it('invites a first question in an empty conversation', async () => {
    await open({ ...conversation, messages: [] });

    expect(element.textContent).toContain('No questions yet');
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
});
