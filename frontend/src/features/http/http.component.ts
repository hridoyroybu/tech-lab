import { Component, signal } from '@angular/core';
import { PlainIntroComponent } from '../../shared/components/plain-intro/plain-intro.component';
import { CommonModule } from '@angular/common';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { HttpInspectorComponent } from '../http-inspector/http-inspector.component';
import { HttpCacheComponent } from '../http-cache/http-cache.component';
import { HttpVersionsComponent } from '../http-versions/http-versions.component';

type HttpTab = 'basics' | 'inspector' | 'cache' | 'versions';

@Component({
  selector: 'app-http',
  standalone: true,
  imports: [CommonModule,
    PageHeaderComponent,
    HttpInspectorComponent,
    HttpCacheComponent,
    HttpVersionsComponent, PlainIntroComponent],
  templateUrl: './http.component.html',
  styleUrl: './http.component.scss',
})
export class HttpComponent {
  activeTab = signal<HttpTab>('basics');

  readonly tabs: Array<{ id: HttpTab; label: string; sub: string }> = [
    { id: 'basics', label: 'Basics', sub: 'HTTP, HTTPS, anatomy' },
    { id: 'inspector', label: 'Inspector', sub: 'Real requests' },
    { id: 'cache', label: 'Caching', sub: 'Cache-Control, ETag, 304' },
    { id: 'versions', label: 'Versions', sub: 'HTTP/1.1, 2, 3 simulator' },
  ];

  readonly requestParts = [
    {
      title: 'Request line',
      code: 'GET /orders?status=open HTTP/2',
      text: 'Method, path, query string, and protocol version. The path names the resource; query params filter or modify the read.',
    },
    {
      title: 'Headers',
      code: 'Host, Accept, Cookie, Authorization, Content-Type',
      text: 'Metadata about the request: auth, preferred response type, cache validators, cookies, language, compression, and tracing.',
    },
    {
      title: 'Body',
      code: '{ "sku": "BK-101", "qty": 2 }',
      text: 'Optional payload for POST, PUT, and PATCH. GET normally has no body; query params usually carry read filters.',
    },
    {
      title: 'Response',
      code: 'HTTP/2 200 OK\nContent-Type: application/json',
      text: 'Status code says what happened. Headers describe handling. Body carries HTML, JSON, CSS, JS, image bytes, or nothing.',
    },
  ];

  readonly developerChecks = [
    'Use HTTPS everywhere outside throwaway local development.',
    'Know whether you are debugging the original response or the browser-followed final response.',
    'Choose methods by meaning, not convenience: GET reads, POST creates/actions, PUT replaces, PATCH partially changes, DELETE removes.',
    'Always set Content-Type for bodies and Accept for expected response formats.',
    'Use Cache-Control deliberately; wrong caching can be a security bug or a performance bug.',
    'Remember 401 means unauthenticated, 403 means authenticated but forbidden.',
  ];
}
