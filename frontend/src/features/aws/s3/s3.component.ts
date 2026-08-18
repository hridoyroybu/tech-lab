import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../../core/auth/auth.service';
import { AwsCredentialsService } from '../../../core/aws/aws-credentials.service';

interface UploadResult {
  bucket: string;
  key: string;
  region: string;
  size: number;
  contentType: string;
  url: string;
}

type PanelState =
  | { status: 'idle' }
  | { status: 'uploading' }
  | { status: 'success'; result: UploadResult; method: string }
  | { status: 'error'; message: string; method: string };

@Component({
  selector: 'app-s3',
  standalone: true,
  imports: [CommonModule, PageHeaderComponent],
  templateUrl: './s3.component.html',
  styleUrl: './s3.component.scss',
})
export class S3Component {
  selectedFile: File | null = null;
  imagePreviewUrl: string | null = null;
  dragging = false;
  state: PanelState = { status: 'idle' };
  activeMethod: 'frontend' | 'backend' | null = null;

  readonly bucket = environment.s3BucketName;
  readonly region = environment.awsRegion;

  readonly corsPolicyJson = JSON.stringify(
    [
      {
        AllowedHeaders: ['*'],
        AllowedMethods: ['PUT'],
        AllowedOrigins: ['http://localhost:4200'],
        ExposeHeaders: ['ETag'],
      },
    ],
    null,
    2
  );

  constructor(
    private http: HttpClient,
    private auth: AuthService,
    private awsCreds: AwsCredentialsService,
  ) {}

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragging = true;
  }

  onDragLeave(): void {
    this.dragging = false;
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging = false;
    const file = event.dataTransfer?.files[0];
    if (file) this.setFile(file);
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) this.setFile(file);
  }

  clearFile(): void {
    this.selectedFile = null;
    this.imagePreviewUrl = null;
    this.state = { status: 'idle' };
  }

  /**
   * Uploads directly to S3 from the browser using Cognito-vended STS credentials.
   * Requires the bucket to allow the page origin via the CORS policy shown in
   * the UI. File is read into a Uint8Array because the JS SDK's stream support
   * is Node-only.
   */
  async uploadViaFrontend(): Promise<void> {
    if (!this.selectedFile) return;
    this.state = { status: 'uploading' };
    this.activeMethod = 'frontend';

    try {
      const credentials = await this.awsCreds.getCredentials();
      const s3 = new S3Client({
        region: environment.awsRegion,
        credentials,
      });

      const key = `uploads/${Date.now()}-${this.selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;

      // Convert File → Uint8Array so the AWS SDK doesn't try to use Node.js streams in the browser
      const arrayBuffer = await this.selectedFile.arrayBuffer();
      const body = new Uint8Array(arrayBuffer);

      await s3.send(
        new PutObjectCommand({
          Bucket: environment.s3BucketName,
          Key: key,
          Body: body,
          ContentType: this.selectedFile.type || 'application/octet-stream',
          ContentLength: this.selectedFile.size,
          Metadata: {
            uploadedBy: this.auth.getUser()?.email ?? 'unknown',
            method: 'frontend-sdk',
          },
        })
      );

      this.state = {
        status: 'success',
        method: 'frontend',
        result: {
          bucket: environment.s3BucketName,
          key,
          region: environment.awsRegion,
          size: this.selectedFile.size,
          contentType: this.selectedFile.type || 'application/octet-stream',
          url: `https://${environment.s3BucketName}.s3.${environment.awsRegion}.amazonaws.com/${key}`,
        },
      };
    } catch (err) {
      this.state = {
        status: 'error',
        method: 'frontend',
        message: err instanceof Error ? err.message : 'Unknown error',
      };
    }
  }

  /** Posts the file as multipart/form-data to the API; the server proxies it to S3 with its own IAM role. */
  async uploadViaBackend(): Promise<void> {
    if (!this.selectedFile) return;
    this.state = { status: 'uploading' };
    this.activeMethod = 'backend';

    try {
      const formData = new FormData();
      formData.append('file', this.selectedFile, this.selectedFile.name);

      const response = await firstValueFrom(
        this.http.post<UploadResult>(`${environment.apiBaseUrl}/api/s3/upload`, formData)
      );

      this.state = { status: 'success', method: 'backend', result: response };
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : (err as { error?: { error?: string } })?.error?.error ?? 'Unknown error';
      this.state = { status: 'error', method: 'backend', message };
    }
  }

  /** Validates size (10 MB cap) and, for images, kicks off a FileReader-based preview. */
  private setFile(file: File): void {
    if (file.size > 10 * 1024 * 1024) {
      this.state = { status: 'error', method: '', message: 'File exceeds the 10 MB limit.' };
      return;
    }
    this.selectedFile = file;
    this.state = { status: 'idle' };
    this.imagePreviewUrl = null;

    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (e) => (this.imagePreviewUrl = e.target?.result as string);
      reader.readAsDataURL(file);
    }
  }

  get fileIcon(): string {
    if (!this.selectedFile) return '📄';
    const type = this.selectedFile.type;
    if (type.startsWith('image/')) return '🖼️';
    if (type.startsWith('video/')) return '🎬';
    if (type.startsWith('audio/')) return '🎵';
    if (type.includes('pdf')) return '📕';
    if (type.includes('zip') || type.includes('compressed')) return '📦';
    if (type.includes('text') || type.includes('json') || type.includes('xml')) return '📝';
    return '📄';
  }

  formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
}
