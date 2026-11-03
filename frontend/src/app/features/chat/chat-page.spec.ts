import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { ConversationDto } from '../../core/api/conversations';
import { ChatPage } from './chat-page';

const conversations: ConversationDto[] = [
  { id: 'conv-2', title: 'Dividends', createdAt: '2026-11-02T10:00:00.000Z' },
  { id: 'conv-1', title: 'Net interest margin', createdAt: '2026-11-01T10:00:00.000Z' },
];

describe('ChatPage', () => {
  let httpTesting: HttpTestingController;
  let fixture: ComponentFixture<ChatPage>;
  let element: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [ChatPage],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ChatPage);
    element = fixture.nativeElement;
    fixture.detectChanges();
    httpTesting.expectOne('/api/conversations').flush(conversations);
    await fixture.whenStable();
  });

  function newConversationButton(): HTMLButtonElement {
    return element.querySelector('aside > button')!;
  }

  it('lists the conversations as links', () => {
    const links = [...element.querySelectorAll('li a')];

    expect(links.map((link) => link.querySelector('.title')!.textContent)).toEqual([
      'Dividends',
      'Net interest margin',
    ]);
    expect(links[0].getAttribute('href')).toBe('/conv-2');
  });

  it('starts a new conversation and opens it', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    newConversationButton().click();
    fixture.detectChanges();
    expect(newConversationButton().disabled).toBe(true);
    const request = httpTesting.expectOne('/api/conversations');
    expect(request.request.method).toBe('POST');
    request.flush({
      id: 'conv-3',
      title: 'New conversation',
      createdAt: '2026-11-03T10:00:00.000Z',
    });

    expect(navigate).toHaveBeenCalledWith(['/chat', 'conv-3']);
    // The list reloads, so the new conversation appears in it.
    TestBed.tick();
    httpTesting.expectOne({ method: 'GET', url: '/api/conversations' }).flush(conversations);
    await fixture.whenStable();
    expect(newConversationButton().disabled).toBe(false);
  });

  it('shows an error when a conversation cannot be started', async () => {
    newConversationButton().click();
    httpTesting
      .expectOne({ method: 'POST', url: '/api/conversations' })
      .flush(null, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();

    expect(element.querySelector('[role="alert"]')!.textContent).toContain(
      'Could not start a conversation',
    );
  });
});
