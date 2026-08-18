import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { DfhApiService } from '../services/dfh-api.service';

@Component({
  selector: 'app-dfh-upload',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="upload-container">
      <h2>Upload CSV</h2>
      <p class="subtitle">Start a new async processing job.</p>

      <form (ngSubmit)="onSubmit()" class="upload-form">
        <div class="form-group">
          <label>Select CSV File</label>
          <div class="file-drop-area" 
               [class.active]="isDragging"
               (dragover)="onDragOver($event)"
               (dragleave)="onDragLeave($event)"
               (drop)="onDrop($event)">
            <input type="file" #fileInput (change)="onFileSelected($event)" accept=".csv" class="file-input">
            <div class="drop-message" (click)="fileInput.click()">
              <span class="icon">📁</span>
              <p *ngIf="!selectedFile">Drag and drop your file here or click to browse</p>
              <p *ngIf="selectedFile" class="selected-file">
                {{ selectedFile.name }} ({{ (selectedFile.size / 1024).toFixed(1) }} KB)
              </p>
            </div>
          </div>
        </div>

        <div class="form-group">
          <label>Processing Type</label>
          <select [(ngModel)]="processingType" name="processingType" class="form-control">
            <option value="validation">Validation Only</option>
            <option value="dedup">Deduplication</option>
            <option value="transform">Transform Data</option>
          </select>
        </div>

        <div class="form-group">
          <label>Validation Rules (JSON)</label>
          <textarea [(ngModel)]="validationRules" name="validationRules" rows="4" class="form-control font-mono"></textarea>
        </div>

        <button type="submit" [disabled]="!selectedFile || isUploading" class="btn btn-primary">
          {{ isUploading ? 'Uploading...' : 'Start Job' }}
        </button>

        <div *ngIf="errorMessage" class="error-message">
          {{ errorMessage }}
        </div>
      </form>
    </div>
  `,
  styles: [`
    .upload-container { max-width: 600px; padding: 1rem 0; }
    h2 { margin: 0 0 0.5rem; font-weight: 600; color: var(--text-heading); }
    .subtitle { color: var(--text-secondary); margin-bottom: 2rem; font-size: 0.95rem; }
    .form-group { margin-bottom: 1.5rem; }
    label { display: block; margin-bottom: 0.5rem; font-weight: 500; font-size: 0.875rem; color: var(--text-primary); }
    
    .file-drop-area {
      border: 2px dashed var(--border-strong);
      border-radius: var(--radius-md);
      padding: 2rem;
      text-align: center;
      transition: all 0.2s;
      background: var(--bg-subtle);
    }
    .file-drop-area.active, .file-drop-area:hover {
      border-color: var(--brand);
      background: var(--brand-light);
    }
    .file-input { display: none; }
    .drop-message { cursor: pointer; color: var(--text-muted); }
    .icon { font-size: 2rem; display: block; margin-bottom: 0.5rem; }
    .selected-file { color: var(--brand-text); font-weight: 500; }
    
    .form-control {
      width: 100%;
      padding: 0.75rem;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border);
      background: var(--bg-surface);
      color: var(--text-primary);
      font-size: 1rem;
    }
    .form-control:focus {
      outline: none;
      border-color: var(--brand);
      box-shadow: 0 0 0 3px var(--brand-light);
    }
    .font-mono { font-family: monospace; font-size: 0.875rem; background: var(--bg-code); }
    
    .btn {
      padding: 0.75rem 1.5rem;
      border-radius: var(--radius-sm);
      border: none;
      font-weight: 500;
      cursor: pointer;
      transition: all 0.2s;
    }
    .btn-primary {
      background: var(--brand);
      color: white;
    }
    .btn-primary:hover:not(:disabled) {
      background: var(--brand-dark);
    }
    .btn-primary:disabled {
      background: var(--text-muted);
      cursor: not-allowed;
      opacity: 0.7;
    }
    .error-message {
      margin-top: 1rem;
      padding: 0.75rem;
      background: var(--error-bg);
      color: var(--error-text);
      border-radius: var(--radius-sm);
      font-size: 0.875rem;
    }
  `]
})
export class DfhUploadComponent {
  selectedFile: File | null = null;
  processingType = 'validation';
  validationRules = '{}';
  isUploading = false;
  isDragging = false;
  errorMessage = '';

  constructor(private api: DfhApiService, private router: Router) {}

  onDragOver(event: DragEvent) {
    event.preventDefault();
    this.isDragging = true;
  }

  onDragLeave(event: DragEvent) {
    event.preventDefault();
    this.isDragging = false;
  }

  onDrop(event: DragEvent) {
    event.preventDefault();
    this.isDragging = false;
    if (event.dataTransfer?.files.length) {
      this.handleFile(event.dataTransfer.files[0]);
    }
  }

  onFileSelected(event: any) {
    if (event.target.files.length) {
      this.handleFile(event.target.files[0]);
    }
  }

  private handleFile(file: File) {
    if (file.name.endsWith('.csv') || file.type === 'text/csv' || file.type === 'application/vnd.ms-excel') {
      this.selectedFile = file;
      this.errorMessage = '';
    } else {
      this.errorMessage = 'Please select a valid CSV file.';
      this.selectedFile = null;
    }
  }

  async onSubmit() {
    if (!this.selectedFile) return;

    this.isUploading = true;
    this.errorMessage = '';

    try {
      const response = await this.api.uploadJob(this.selectedFile, this.processingType, this.validationRules);
      this.router.navigate(['/dataflow-hub/jobs', response.job.id]);
    } catch (err: any) {
      this.errorMessage = err.error?.error?.message || 'Failed to upload file.';
      this.isUploading = false;
    }
  }
}
