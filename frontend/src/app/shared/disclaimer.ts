import { ChangeDetectionStrategy, Component } from '@angular/core';

// The permanent notice of SPEC.md 7. Shown in the footer of every page, also before logging in.
@Component({
  selector: 'app-disclaimer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p>
      <strong>Not investment advice.</strong> This app presents information from OTP Bank's
      published documents. Extracted values may contain errors; check them against the source
      document.
    </p>
    <p>An independent portfolio project, not affiliated with or endorsed by OTP Bank.</p>
  `,
  styles: `
    :host {
      display: block;
      color: var(--color-muted);
      font-size: 0.8125rem;
    }

    p {
      margin: 0;
    }

    p + p {
      margin-top: 0.25rem;
    }
  `,
})
export class Disclaimer {}
