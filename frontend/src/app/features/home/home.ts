import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { HealthApi } from '../../core/api/health';

@Component({
  selector: 'app-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>OTP Analyzer</h1>
    <p>Ask questions about OTP Bank's public reports and follow key metrics.</p>

    <p class="health">
      Backend:
      @if (health.isLoading()) {
        <span>checking…</span>
      } @else if (health.error()) {
        <span class="error">unreachable</span>
        <button type="button" (click)="health.reload()">Retry</button>
      } @else {
        <span class="ok">{{ health.value()?.status }}</span>
      }
    </p>
  `,
  styles: `
    .ok {
      color: #1a7f37;
    }
    .error {
      color: #cf222e;
      margin-right: 0.5rem;
    }
  `,
})
export class Home {
  private readonly healthApi = inject(HealthApi);

  protected readonly health = rxResource({ stream: () => this.healthApi.check() });
}
