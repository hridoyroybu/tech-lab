import { Component } from '@angular/core';
import { PlainIntroComponent } from '../../shared/components/plain-intro/plain-intro.component';
import { BadExamplesComponent } from './bad/bad-examples.component';
import { GoodExamplesComponent } from './good/good-examples.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';

@Component({
  selector: 'app-a11y-shell',
  standalone: true,
  imports: [BadExamplesComponent, GoodExamplesComponent, PageHeaderComponent, PlainIntroComponent],
  templateUrl: './a11y-shell.component.html',
  styleUrl: './a11y-shell.component.scss',
})
export class A11yShellComponent {}
