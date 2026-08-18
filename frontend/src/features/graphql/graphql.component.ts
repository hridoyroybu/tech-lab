import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from '../../core/auth/auth.service';

type TabId = 'query' | 'mutation' | 'update' | 'delete';
type Datasource = 'memory' | 'dynamo';

interface Panel {
  id: TabId;
  label: string;
  description: string;
  query: string;
  variables: Record<string, unknown>;
  result: unknown;
  loading: boolean;
  error: string;
}

@Component({
  selector: 'app-graphql',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent],
  templateUrl: './graphql.component.html',
  styleUrl: './graphql.component.scss',
})
export class GraphqlComponent {
  activeTab: TabId = 'query';
  datasource: Datasource = 'memory';

  // ── In-memory form state ──
  newAuthor    = '';
  newContent   = '';
  updateId     = '';
  updateAuthor = '';
  updateContent = '';
  deleteId     = '';

  // ── DynamoDB form state ──
  dynamoTitle       = '';
  dynamoNotes       = '';
  dynamoUpdateId    = '';
  dynamoUpdateTitle = '';
  dynamoUpdateNotes = '';
  dynamoDeleteId    = '';

  // ── In-memory panels ──
  readonly memoryPanels: Panel[] = [
    {
      id: 'query',
      label: 'Query',
      description: 'Read data — fetches all in-memory posts from the server.',
      query: `query {\n  posts {\n    id\n    author\n    content\n    timestamp\n  }\n}`,
      variables: {},
      result: null,
      loading: false,
      error: '',
    },
    {
      id: 'mutation',
      label: 'Mutation',
      description: 'Write data — creates a new in-memory post.',
      query: `mutation CreatePost($author: String!, $content: String!) {\n  createPost(author: $author, content: $content) {\n    id\n    author\n    content\n    timestamp\n  }\n}`,
      variables: {},
      result: null,
      loading: false,
      error: '',
    },
    {
      id: 'update',
      label: 'Update',
      description: 'Update an existing in-memory post by ID.',
      query: `mutation UpdatePost($id: ID!, $author: String, $content: String) {\n  updatePost(id: $id, author: $author, content: $content) {\n    id\n    author\n    content\n    timestamp\n  }\n}`,
      variables: {},
      result: null,
      loading: false,
      error: '',
    },
    {
      id: 'delete',
      label: 'Delete',
      description: 'Delete an in-memory post by ID.',
      query: `mutation DeletePost($id: ID!) {\n  deletePost(id: $id)\n}`,
      variables: {},
      result: null,
      loading: false,
      error: '',
    },
  ];

  // ── DynamoDB panels ──
  readonly dynamoPanels: Panel[] = [
    {
      id: 'query',
      label: 'Query',
      description: 'Read data — fetches all items persisted in DynamoDB.',
      query: `query {\n  dynamoItems {\n    itemId\n    title\n    notes\n    addedBy\n    method\n    timestamp\n  }\n}`,
      variables: {},
      result: null,
      loading: false,
      error: '',
    },
    {
      id: 'mutation',
      label: 'Mutation',
      description: 'Write data — creates a new item in DynamoDB.',
      query: `mutation CreateDynamoItem($title: String!, $notes: String) {\n  createDynamoItem(title: $title, notes: $notes) {\n    itemId\n    title\n    notes\n    addedBy\n    timestamp\n  }\n}`,
      variables: {},
      result: null,
      loading: false,
      error: '',
    },
    {
      id: 'update',
      label: 'Update',
      description: 'Update an existing DynamoDB item by itemId. Only provided fields are changed.',
      query: `mutation UpdateDynamoItem($itemId: ID!, $title: String, $notes: String) {\n  updateDynamoItem(itemId: $itemId, title: $title, notes: $notes) {\n    itemId\n    title\n    notes\n    addedBy\n    timestamp\n  }\n}`,
      variables: {},
      result: null,
      loading: false,
      error: '',
    },
    {
      id: 'delete',
      label: 'Delete',
      description: 'Delete a DynamoDB item by itemId.',
      query: `mutation DeleteDynamoItem($itemId: ID!) {\n  deleteDynamoItem(itemId: $itemId)\n}`,
      variables: {},
      result: null,
      loading: false,
      error: '',
    },
  ];

  // Snapshot of original queries — captured once before any user edits
  private readonly defaultQueries: Record<string, string> = (() => {
    const map: Record<string, string> = {};
    [...this.memoryPanels].forEach(p => { map[`memory:${p.id}`] = p.query; });
    [...this.dynamoPanels].forEach(p => { map[`dynamo:${p.id}`]  = p.query; });
    return map;
  })();

  constructor(private http: HttpClient, private auth: AuthService) {}

  get panels(): Panel[] {
    return this.datasource === 'memory' ? this.memoryPanels : this.dynamoPanels;
  }

  get activePanel(): Panel {
    return this.panels.find(p => p.id === this.activeTab)!;
  }

  get isDynamo(): boolean {
    return this.datasource === 'dynamo';
  }

  switchDatasource(ds: Datasource): void {
    this.datasource = ds;
    this.activeTab  = 'query';
  }

  /** Restores the active panel's query string to the snapshot taken before any edits. */
  resetQuery(): void {
    this.activePanel.query = this.defaultQueries[`${this.datasource}:${this.activeTab}`] ?? '';
  }

  /**
   * Assembles GraphQL variables from the active form, POSTs to /graphql with
   * the bearer token, and stores the raw JSON response on the panel. Clears
   * the corresponding input fields after a successful mutation/update/delete.
   */
  async run(): Promise<void> {
    const panel = this.activePanel;
    if (!panel.query.trim()) return;
    panel.error  = '';
    panel.result = null;
    panel.loading = true;

    if (this.datasource === 'memory') {
      if (panel.id === 'mutation') {
        panel.variables = { author: this.newAuthor.trim(), content: this.newContent.trim() };
      } else if (panel.id === 'update') {
        panel.variables = {
          id:      this.updateId.trim(),
          ...(this.updateAuthor.trim()  && { author:  this.updateAuthor.trim() }),
          ...(this.updateContent.trim() && { content: this.updateContent.trim() }),
        };
      } else if (panel.id === 'delete') {
        panel.variables = { id: this.deleteId.trim() };
      }
    } else {
      if (panel.id === 'mutation') {
        panel.variables = { title: this.dynamoTitle.trim(), notes: this.dynamoNotes.trim() || undefined };
      } else if (panel.id === 'update') {
        panel.variables = {
          itemId: this.dynamoUpdateId.trim(),
          ...(this.dynamoUpdateTitle.trim() && { title: this.dynamoUpdateTitle.trim() }),
          ...(this.dynamoUpdateNotes.trim() && { notes: this.dynamoUpdateNotes.trim() }),
        };
      } else if (panel.id === 'delete') {
        panel.variables = { itemId: this.dynamoDeleteId.trim() };
      }
    }

    try {
      const token   = this.auth.getAccessToken();
      const headers = new HttpHeaders({ Authorization: `Bearer ${token}` });
      const body    = {
        query:     panel.query,
        variables: Object.keys(panel.variables).length ? panel.variables : undefined,
      };

      const response = await firstValueFrom(
        this.http.post(`${environment.apiBaseUrl}/graphql`, body, { headers })
      );

      panel.result = response;

      if (this.datasource === 'memory' && panel.id === 'mutation') { this.newAuthor = ''; this.newContent = ''; }
      if (this.datasource === 'memory' && panel.id === 'update')   { this.updateId = ''; this.updateAuthor = ''; this.updateContent = ''; }
      if (this.datasource === 'memory' && panel.id === 'delete')   { this.deleteId = ''; }
      if (this.datasource === 'dynamo'  && panel.id === 'mutation') { this.dynamoTitle = ''; this.dynamoNotes = ''; }
      if (this.datasource === 'dynamo'  && panel.id === 'update')   { this.dynamoUpdateId = ''; this.dynamoUpdateTitle = ''; this.dynamoUpdateNotes = ''; }
      if (this.datasource === 'dynamo'  && panel.id === 'delete')   { this.dynamoDeleteId = ''; }
    } catch (err: unknown) {
      panel.error = err instanceof Error ? err.message : 'Request failed';
    } finally {
      panel.loading = false;
    }
  }

  formatJson(value: unknown): string {
    return JSON.stringify(value, null, 2);
  }

  /** Live, pretty-printed JSON preview of what would be sent as `variables` for the active panel. */
  get variablesPreview(): string {
    let vars: Record<string, unknown> = {};

    if (this.datasource === 'memory') {
      if (this.activeTab === 'mutation') vars = { author: this.newAuthor || '…', content: this.newContent || '…' };
      else if (this.activeTab === 'update') vars = { id: this.updateId || '…', author: this.updateAuthor || '(unchanged)', content: this.updateContent || '(unchanged)' };
      else if (this.activeTab === 'delete') vars = { id: this.deleteId || '…' };
    } else {
      if (this.activeTab === 'mutation') vars = { title: this.dynamoTitle || '…', notes: this.dynamoNotes || '(optional)' };
      else if (this.activeTab === 'update') vars = { itemId: this.dynamoUpdateId || '…', title: this.dynamoUpdateTitle || '(unchanged)', notes: this.dynamoUpdateNotes || '(unchanged)' };
      else if (this.activeTab === 'delete') vars = { itemId: this.dynamoDeleteId || '…' };
    }

    return JSON.stringify(vars, null, 2);
  }
}
