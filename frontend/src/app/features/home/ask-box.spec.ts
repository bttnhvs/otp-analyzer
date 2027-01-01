import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ChatStore } from '../chat/chat-store';
import { AskBox } from './ask-box';

const CREATE = { method: 'POST', url: '/api/conversations' };

describe('AskBox', () => {
  let httpTesting: HttpTestingController;
  let fixture: ComponentFixture<AskBox>;
  let element: HTMLElement;
  let navigate: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AskBox],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    httpTesting = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(AskBox);
    element = fixture.nativeElement;
    fixture.detectChanges();
  });

  function submit(question: string) {
    const input = element.querySelector('input')!;
    input.value = question;
    input.dispatchEvent(new Event('input'));
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  it('opens a new conversation and hands the question over to it', () => {
    submit('  How did ROE change? ');
    httpTesting.expectOne(CREATE).flush({ id: 'conv-1', title: 'New', createdAt: '' });

    expect(navigate).toHaveBeenCalledWith(['/chat', 'conv-1']);
    expect(TestBed.inject(ChatStore).takeQuestion('conv-1')).toBe('How did ROE change?');
  });

  it('does not start a conversation with a blank question', () => {
    submit('   ');
    httpTesting.expectNone(CREATE);
  });

  it('keeps the question and shows an error when the conversation cannot be created', () => {
    submit('How did ROE change?');
    httpTesting.expectOne(CREATE).flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(element.querySelector('[role=alert]')!.textContent).toContain('Try again');
    expect(element.querySelector('input')!.value).toBe('How did ROE change?');
    expect(element.querySelector('button')!.disabled).toBe(false);
  });
});
