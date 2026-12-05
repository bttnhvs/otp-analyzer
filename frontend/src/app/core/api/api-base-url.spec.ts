import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE, apiBaseUrlInterceptor } from './api-base-url';

describe('apiBaseUrlInterceptor', () => {
  function setUp(base: string): { http: HttpClient; httpTesting: HttpTestingController } {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([apiBaseUrlInterceptor])),
        provideHttpClientTesting(),
        { provide: API_BASE, useValue: base },
      ],
    });
    return { http: TestBed.inject(HttpClient), httpTesting: TestBed.inject(HttpTestingController) };
  }

  it('sends API requests to the backend host', () => {
    const { http, httpTesting } = setUp('https://api.example.test');

    http.get('/api/health').subscribe();

    httpTesting.expectOne('https://api.example.test/api/health');
    httpTesting.verify();
  });

  it('leaves other requests alone', () => {
    const { http, httpTesting } = setUp('https://api.example.test');

    http.get('/favicon.ico').subscribe();

    httpTesting.expectOne('/favicon.ico');
    httpTesting.verify();
  });

  it('keeps API requests on the same host when the base is empty (development)', () => {
    const { http, httpTesting } = setUp('');

    http.get('/api/health').subscribe();

    httpTesting.expectOne('/api/health');
    httpTesting.verify();
  });
});
