import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../../core/auth/auth.service';
import { AwsCredentialsService } from '../../../core/aws/aws-credentials.service';

type ResultState =
  | { status: 'idle' }
  | { status: 'loading'; method: string }
  | { status: 'success'; method: string; item: Record<string, unknown> }
  | { status: 'error'; method: string; message: string };

@Component({
  selector: 'app-dynamodb',
  standalone: true,
  imports: [FormsModule, CommonModule, PageHeaderComponent],
  templateUrl: './dynamodb.component.html',
  styleUrl: './dynamodb.component.scss',
})
export class DynamoDBComponent {
  form = { itemId: '', title: '', notes: '' };

  generateId(): void {
    this.form.itemId = crypto.randomUUID();
  }
  result: ResultState = { status: 'idle' };

  readonly region = environment.awsRegion;
  readonly tableName = environment.dynamoDbTableName;

  constructor(
    private http: HttpClient,
    private auth: AuthService,
    private awsCreds: AwsCredentialsService,
  ) {}

  get canSubmit(): boolean {
    return this.form.itemId.trim().length > 0 && this.form.title.trim().length > 0;
  }

  get isLoading(): boolean {
    return this.result.status === 'loading';
  }

  /**
   * Writes directly from the browser using STS-vended Cognito credentials
   * (frontend-only path) — demonstrates that the SDK can call DynamoDB with
   * no backend hop when IAM is scoped correctly.
   */
  async saveViaFrontend(): Promise<void> {
    if (!this.canSubmit) return;
    this.result = { status: 'loading', method: 'frontend' };

    try {
      const user = this.auth.getUser();
      const credentials = await this.awsCreds.getCredentials();
      const ddbClient = new DynamoDBClient({
        region: environment.awsRegion,
        credentials,
      });
      const docClient = DynamoDBDocumentClient.from(ddbClient);

      const item = {
        itemId: this.form.itemId.trim(),
        title: this.form.title.trim(),
        notes: this.form.notes.trim(),
        addedBy: user?.email ?? 'unknown',
        method: 'frontend-sdk',
        timestamp: new Date().toISOString(),
      };

      await docClient.send(
        new PutCommand({ TableName: environment.dynamoDbTableName, Item: item })
      );

      this.result = { status: 'success', method: 'frontend', item };
      this.resetForm();
    } catch (err) {
      this.result = {
        status: 'error',
        method: 'frontend',
        message: err instanceof Error ? err.message : 'Unknown error',
      };
    }
  }

  /** POSTs the item to the API; the server uses its own IAM role to perform the PutItem. */
  async saveViaBackend(): Promise<void> {
    if (!this.canSubmit) return;
    this.result = { status: 'loading', method: 'backend' };

    try {
      const body = {
        itemId: this.form.itemId.trim(),
        title: this.form.title.trim(),
        notes: this.form.notes.trim(),
      };

      const response = await firstValueFrom(
        this.http.post<{ success: boolean; item: Record<string, unknown> }>(
          `${environment.apiBaseUrl}/api/dynamodb/item`,
          body
        )
      );

      this.result = { status: 'success', method: 'backend', item: response.item };
      this.resetForm();
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : (err as { error?: { error?: string } })?.error?.error ?? 'Unknown error';
      this.result = { status: 'error', method: 'backend', message };
    }
  }

  private resetForm(): void {
    this.form = { itemId: '', title: '', notes: '' };
  }

  noop(): void {}
}
