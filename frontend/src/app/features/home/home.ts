import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>OTP Analyzer</h1>
    <p>Ask questions about OTP Bank's public reports and follow key metrics.</p>
  `,
})
export class Home {}
