import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PlainIntroComponent } from '../../shared/components/plain-intro/plain-intro.component';

interface RenderStage {
  id: number;
  title: string;
  emoji: string;
  input: string;
  output: string;
  description: string;
  keyFact: string;
  warning?: string;
}

@Component({
  selector: 'app-browser-engine',
  standalone: true,
  imports: [CommonModule, PlainIntroComponent],
  templateUrl: './browser-engine.component.html',
  styleUrl: './browser-engine.component.scss',
})
export class BrowserEngineComponent {
  activeStage = signal(0);

  readonly lifecycle = [
    'User opens a URL',
    'Browser checks cache or network',
    'HTML becomes the DOM',
    'CSS becomes the CSSOM',
    'JavaScript can change the page',
    'DOM + CSSOM become visible boxes',
    'Browser calculates layout',
    'Browser paints pixels',
    'Compositor shows the final frame',
  ];

  readonly stages: RenderStage[] = [
    {
      id: 1,
      title: 'Navigation',
      emoji: '🌐',
      input: 'URL typed in address bar',
      output: 'HTTP response stream begins',
      description: 'First, the browser receives a URL from the address bar or a clicked link. It checks whether the page can be restored from browser cache, service worker, or back-forward cache. If not, it goes to the network: DNS finds the IP, TCP opens the connection, TLS secures HTTPS, HTTP sends the request, and the browser waits for the first response bytes.',
      keyFact: 'TTFB means Time To First Byte. It is the time from starting the request until the first byte of the response arrives. A slow TTFB can come from DNS, TLS, network distance, redirects, or backend work.',
    },
    {
      id: 2,
      title: 'HTML Parsing',
      emoji: '📄',
      input: 'Raw byte stream (HTML)',
      output: 'DOM Tree',
      description: 'Next, the browser reads the HTML bytes and turns them into a DOM tree. The DOM is a structured in-memory version of the page: html, head, body, div, button, form, and so on. While parsing, the browser also discovers extra files such as CSS, JavaScript, images, fonts, and preload hints.',
      keyFact: 'JavaScript does not edit the original HTML file. It reads and changes the DOM tree that the browser built in memory.',
      warning: 'A normal <script> tag can pause HTML parsing. Use defer for most page scripts, and use async only for scripts that do not depend on page order.',
    },
    {
      id: 3,
      title: 'CSS Parsing',
      emoji: '🎨',
      input: 'CSS text (stylesheets, <style> tags)',
      output: 'CSSOM Tree',
      description: 'Then the browser parses CSS into the CSSOM. The CSSOM contains the final style rules after cascade, inheritance, specificity, media queries, and browser default styles are applied. Later, the browser combines the DOM and CSSOM to know what each visible element should look like.',
      keyFact: 'CSS can block rendering because the browser should not paint the page before it understands the styles.',
      warning: 'Large CSS files, late fonts, and heavy selectors can delay the first visible paint. Keep critical CSS small and load non-critical styles later.',
    },
    {
      id: 4,
      title: 'JavaScript',
      emoji: '⚡',
      input: 'JS source code',
      output: 'Executed side-effects (DOM mutations, event listeners)',
      description: 'After JavaScript is downloaded, the browser parses, compiles, and runs it. JavaScript can change the DOM, read styles, attach event listeners, call APIs, and start more network requests. Because it can change the page, it can also delay parsing, layout, painting, and user interaction.',
      keyFact: 'JavaScript cost is not only download size. Parse time, compile time, and main-thread execution time also affect how fast the page feels.',
      warning: 'Heavy JavaScript can make a page visible but not clickable yet. The user sees the UI, but the main thread is still busy.',
    },
    {
      id: 5,
      title: 'Render Tree',
      emoji: '🌲',
      input: 'DOM Tree + CSSOM Tree',
      output: 'Render Tree (visible nodes only)',
      description: 'Now the browser combines the DOM and CSSOM into a render tree. This tree contains only things that need visible boxes on the page. Elements like head, script, style, and display:none nodes are skipped because they do not need to be drawn.',
      keyFact: 'display:none removes an element from layout. visibility:hidden keeps the space but hides the pixels. opacity:0 still keeps the box and may still receive events.',
    },
    {
      id: 6,
      title: 'Layout (Reflow)',
      emoji: '📐',
      input: 'Render Tree + viewport dimensions',
      output: 'Box model: exact position + size of every element',
      description: 'Next, layout calculates the exact size and position of every visible box. The browser decides width, height, x/y position, line breaks, scroll areas, flex/grid placement, and how elements fit inside the viewport.',
      keyFact: 'Layout can affect many elements at once. Changing one box may force the browser to recalculate parents, children, and siblings.',
      warning: 'Reading layout values like offsetWidth or getBoundingClientRect right after changing the DOM can force the browser to stop and recalculate layout immediately.',
    },
    {
      id: 7,
      title: 'Paint & Composite',
      emoji: '🖌️',
      input: 'Layout tree + styles',
      output: 'Pixels displayed on screen',
      description: 'Finally, paint turns layout boxes and styles into drawing commands: text, backgrounds, borders, images, shadows, and effects. The compositor then combines layers, applies transforms and opacity, and sends the final frame to the screen.',
      keyFact: 'Animations using transform and opacity are usually cheaper because the compositor can often handle them without recalculating layout.',
    },
  ];

  get stage(): RenderStage {
    return this.stages[this.activeStage()];
  }

  selectStage(index: number): void {
    this.activeStage.set(index);
  }
}
