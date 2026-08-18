import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-page-header',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './page-header.component.html',
  styleUrl: './page-header.component.scss',
})
export class PageHeaderComponent {
  /** Navigation crumbs, e.g. ['Cloud', 'Lambda'] */
  @Input() breadcrumbs: string[] = [];
  /** The page h1 */
  @Input() title = '';
}
