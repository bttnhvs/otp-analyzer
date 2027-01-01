import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { SwUpdate, type VersionEvent } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { AppStatus } from './app-status';

describe('AppStatus', () => {
  let fixture: ComponentFixture<AppStatus>;
  let element: HTMLElement;
  let versionUpdates: Subject<VersionEvent>;

  async function create() {
    versionUpdates = new Subject();
    TestBed.configureTestingModule({
      imports: [AppStatus],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SwUpdate, useValue: { versionUpdates } },
      ],
    });
    fixture = TestBed.createComponent(AppStatus);
    element = fixture.nativeElement;
    await fixture.whenStable();
  }

  async function dispatch(type: 'online' | 'offline') {
    window.dispatchEvent(new Event(type));
    await fixture.whenStable();
  }

  afterEach(() => localStorage.clear());

  it('says when the connection is lost, until it is back', async () => {
    await create();
    expect(element.textContent.trim()).toBe('');

    await dispatch('offline');
    expect(element.textContent).toContain('No internet connection.');

    await dispatch('online');
    expect(element.textContent.trim()).toBe('');
  });

  it('loads the user after reconnecting when the app was opened offline', async () => {
    localStorage.setItem('otp-analyzer.accessToken', 'token-1');
    await create();

    await dispatch('offline');
    await dispatch('online');

    TestBed.inject(HttpTestingController).expectOne('/api/auth/me');
  });

  it('offers a reload when a new version is ready, not while it is downloading', async () => {
    await create();

    versionUpdates.next({ type: 'VERSION_DETECTED', version: { hash: 'new' } });
    await fixture.whenStable();
    expect(element.querySelector('button')).toBeNull();

    versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'old' },
      latestVersion: { hash: 'new' },
    });
    await fixture.whenStable();
    expect(element.querySelector('button')!.textContent).toBe('Reload');
  });
});
