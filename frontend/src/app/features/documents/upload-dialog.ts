import { HttpErrorResponse, HttpEventType } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
  type AbstractControl,
  type ValidationErrors,
} from '@angular/forms';
import { DocumentsApi, type DocumentDto, type DocumentType } from '../../core/api/documents';
import { DOCUMENT_TYPE_LABELS } from './document-labels';
import { t, translateServerText } from '../../core/i18n/language';
import { type Text } from '../../core/i18n/hu';

// Same limit as MAX_UPLOAD_MB on the backend; checked here too so the user does not wait for a big upload to fail.
const MAX_FILE_MB = 50;

function pdfFile(control: AbstractControl<File | null>): ValidationErrors | null {
  const file = control.value;
  if (!file) {
    return null;
  }
  if (!file.name.toLowerCase().endsWith('.pdf')) {
    return { notPdf: true };
  }
  return file.size > MAX_FILE_MB * 1024 * 1024 ? { tooLarge: true } : null;
}

// Mirrors the backend rule: a quarterly report needs its quarter.
function quarterRequiredForQuarterly(group: AbstractControl): ValidationErrors | null {
  const type = group.get('type')?.value as DocumentType;
  const quarter = group.get('periodQuarter')?.value as number | null;
  return type === 'QUARTERLY_REPORT' && quarter === null ? { quarterRequired: true } : null;
}

@Component({
  selector: 'app-upload-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule],
  templateUrl: './upload-dialog.html',
  styleUrl: './upload-dialog.scss',
})
export class UploadDialog {
  protected readonly t = t;

  private readonly api = inject(DocumentsApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  readonly uploaded = output<DocumentDto>();
  readonly closed = output<void>();

  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly form = this.fb.group(
    {
      file: this.fb.control<File | null>(null, [Validators.required, pdfFile]),
      title: ['', [Validators.required, Validators.maxLength(200)]],
      type: this.fb.control<DocumentType>('QUARTERLY_REPORT'),
      periodYear: [
        new Date().getFullYear(),
        [Validators.required, Validators.min(1990), Validators.max(2100)],
      ],
      periodQuarter: this.fb.control<number | null>(null),
      language: this.fb.control<'hu' | 'en'>('en'),
    },
    { validators: quarterRequiredForQuarterly },
  );

  protected readonly typeOptions = Object.entries(DOCUMENT_TYPE_LABELS) as [DocumentType, Text][];
  protected readonly maxFileMb = MAX_FILE_MB;
  protected readonly uploading = signal(false);
  protected readonly progress = signal(0);
  protected readonly error = signal<string | null>(null);

  constructor() {
    // showModal() needs the element in the DOM, so wait for the first render.
    afterNextRender(() => this.dialog().nativeElement.showModal());
  }

  // File inputs have no built-in reactive forms binding, so the value is set by hand.
  protected onFileChange(input: HTMLInputElement): void {
    this.form.controls.file.setValue(input.files?.[0] ?? null);
    this.form.controls.file.markAsTouched();
  }

  protected submit(): void {
    const { file, ...fields } = this.form.getRawValue();
    if (this.form.invalid || !file) {
      this.form.markAllAsTouched();
      return;
    }
    this.uploading.set(true);
    this.progress.set(0);
    this.error.set(null);
    this.form.disable();

    this.api
      .upload({ file, ...fields })
      // Closing the dialog destroys this component; that cancels a running upload.
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (event) => {
          if (event.type === HttpEventType.UploadProgress && event.total) {
            this.progress.set(Math.round((100 * event.loaded) / event.total));
          } else if (event.type === HttpEventType.Response && event.body) {
            this.uploaded.emit(event.body);
            this.close();
          }
        },
        error: (err: HttpErrorResponse) => {
          this.uploading.set(false);
          this.form.enable();
          this.error.set(errorMessage(err));
        },
      });
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }
}

function errorMessage(err: HttpErrorResponse): string {
  if (err.status === 413) {
    return t('The file is larger than {size} MB.', { size: MAX_FILE_MB });
  }
  // 400 (validation), 403 (demo account) and 429 (daily limit) carry a message written for the user.
  const message: unknown = err.error?.message;
  if (err.status === 400 || err.status === 403 || err.status === 429) {
    if (typeof message === 'string') {
      return translateServerText(message);
    }
    if (Array.isArray(message)) {
      return message.map(translateServerText).join('. ');
    }
  }
  return t('Upload failed. Please try again.');
}
