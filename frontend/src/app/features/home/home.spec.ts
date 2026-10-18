import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Home } from './home';

describe('Home', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  it('shows the backend status', async () => {
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();

    httpTesting.expectOne('/api/health').flush({ status: 'ok' });
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('.health').textContent).toContain('ok');
  });

  it('shows an error with retry when the backend is unreachable', async () => {
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();

    httpTesting
      .expectOne('/api/health')
      .flush(null, { status: 504, statusText: 'Gateway Timeout' });
    await fixture.whenStable();

    const health: HTMLElement = fixture.nativeElement.querySelector('.health');
    expect(health.textContent).toContain('unreachable');
    expect(health.querySelector('button')?.textContent).toContain('Retry');
  });
});
