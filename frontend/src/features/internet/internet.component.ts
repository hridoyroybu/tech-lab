import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PlainIntroComponent } from '../../shared/components/plain-intro/plain-intro.component';

interface NetStep {
  num: number;
  title: string;
  emoji: string;
  layer: string;
  what: string;
  detail: string;
  activeNodes: string[];
  packet: string;
}

@Component({
  selector: 'app-internet',
  standalone: true,
  imports: [CommonModule, PlainIntroComponent],
  templateUrl: './internet.component.html',
  styleUrl: './internet.component.scss',
})
export class InternetComponent {
  currentStep = signal(0);

  readonly nodes = ['browser', 'dns', 'router', 'server'];

  readonly nodeLabels: Record<string, string> = {
    browser: '🖥️ Browser',
    dns: '📖 DNS',
    router: '🔀 Router/ISP',
    server: '🖧 Server',
  };

  readonly steps: NetStep[] = [
    {
      num: 1,
      title: 'URL Entered',
      emoji: '⌨️',
      layer: 'Application Layer',
      what: 'The address bar is not just a text box. When a user types a URL, the browser separates it into scheme, hostname, optional port, path, query string, and fragment, then decides what kind of network work is needed.',
      detail: 'For https://example.com/path?q=1, "https" means use HTTP over TLS, "example.com" is the hostname to resolve, the default port is 443, "/path" is the resource, and "q=1" is extra data for the server. Before going to the network, the browser checks navigation history, service workers, the HTTP cache, its DNS cache, and sometimes the OS hosts file. If a cached response is still fresh, the page may load without a full trip to the server.',
      activeNodes: ['browser'],
      packet: 'URL: https://example.com/page',
    },
    {
      num: 2,
      title: 'DNS Lookup',
      emoji: '📖',
      layer: 'Application Layer (DNS)',
      what: 'DNS turns a human-friendly name into an IP address that computers can route to. The browser usually asks a recursive resolver, and that resolver walks the DNS hierarchy if it does not already have the answer cached.',
      detail: 'The chain is: browser or OS cache, recursive resolver, root nameserver, TLD nameserver such as .com, then the authoritative nameserver for the domain. The authoritative server returns A records for IPv4 or AAAA records for IPv6. Every answer includes a TTL, so caches know how long they may reuse it. This is why DNS changes can appear instantly for one user and much later for another.',
      activeNodes: ['browser', 'dns'],
      packet: 'DNS Query: example.com → 93.184.216.34',
    },
    {
      num: 3,
      title: 'TCP Handshake',
      emoji: '🤝',
      layer: 'Transport Layer (TCP)',
      what: 'TCP creates a reliable conversation between the browser and server. It confirms both sides are reachable and agrees on sequence numbers so bytes can be delivered in order.',
      detail: 'The client sends SYN, the server replies SYN-ACK, and the client finishes with ACK. After that, TCP handles retransmission, ordering, congestion control, and flow control. If a packet is lost, TCP resends it. That reliability is useful, but it also means lost packets can delay later data because the byte stream must stay ordered.',
      activeNodes: ['browser', 'server'],
      packet: 'SYN → SYN-ACK → ACK (port 443)',
    },
    {
      num: 4,
      title: 'TLS Handshake',
      emoji: '🔒',
      layer: 'Security Layer (TLS 1.3)',
      what: 'TLS sits between TCP and HTTP. It proves the server is really allowed to serve the domain, then creates shared encryption keys so attackers on the network cannot read or modify the HTTP data.',
      detail: 'The browser sends a ClientHello with supported TLS versions, cipher suites, and the hostname through SNI. The server responds with its certificate and key-exchange data. The browser verifies the certificate chain, checks the domain and expiry, then both sides derive the same session keys without sending those keys over the wire. After the handshake, HTTP headers, cookies, request bodies, and responses are encrypted and authenticated.',
      activeNodes: ['browser', 'server'],
      packet: 'ClientHello → Certificate → ECDHE Key Exchange → Encrypted',
    },
    {
      num: 5,
      title: 'HTTP Request',
      emoji: '📤',
      layer: 'Application Layer (HTTP/2)',
      what: 'HTTP is the application-level language of the web. The browser sends a method, path, headers, and sometimes a body to explain what it wants from the server.',
      detail: 'A simple page navigation usually sends GET /page plus headers such as Host, Accept, Accept-Language, Cookie, User-Agent, and Cache-Control. Authorization may carry a bearer token for APIs. In HTTP/2 and HTTP/3, the message is split into frames and many requests can share one connection, so the HTML, CSS, JavaScript, images, and API calls can be in flight together.',
      activeNodes: ['browser', 'server'],
      packet: 'GET /page HTTP/2\nHost: example.com\nAccept: text/html',
    },
    {
      num: 6,
      title: 'Server Processing',
      emoji: '⚙️',
      layer: 'Application / Business Logic',
      what: 'The server receives the HTTP request and turns it into a business action: read a page, fetch data, create an order, upload a file, or reject the request.',
      detail: 'In a Node.js/Express stack, middleware typically runs first: request logging, CORS, body parsing, authentication, authorization, rate limiting, and validation. Then a route handler calls service code, which may read from Redis, query a database, call another API, or render HTML. Good servers also add trace IDs, handle errors consistently, and avoid exposing internal details in the response.',
      activeNodes: ['server'],
      packet: 'Middleware → Route → DB Query → Response assembled',
    },
    {
      num: 7,
      title: 'HTTP Response',
      emoji: '📥',
      layer: 'Application Layer (HTTP/2)',
      what: 'The server answers with a status code, response headers, and usually a body. The status says what happened; the headers tell the browser how to handle the body.',
      detail: '200 means success, 301/302 mean redirect, 401 means unauthenticated, 403 means not allowed, 404 means missing, and 500 means the server failed. Content-Type tells the browser whether the body is HTML, JSON, CSS, JavaScript, or an image. Cache-Control and ETag control reuse. Content-Encoding such as gzip or br can shrink the transfer. CORS headers decide whether frontend JavaScript from another origin may read the response.',
      activeNodes: ['server', 'browser'],
      packet: 'HTTP/2 200 OK\nContent-Type: text/html\n[gzip body]',
    },
    {
      num: 8,
      title: 'Browser Renders',
      emoji: '🎨',
      layer: 'Rendering Engine',
      what: 'The browser turns bytes into pixels. It parses HTML into the DOM, CSS into the CSSOM, runs JavaScript, builds a render tree, lays out boxes, paints layers, and composites them on screen.',
      detail: 'This work starts before the full page is downloaded. HTML can stream in and create nodes incrementally, but CSS can block first paint because styles affect every element. JavaScript can pause parsing if it needs to run immediately. Layout calculates exact sizes and positions. Paint fills text, borders, backgrounds, and images. Compositing combines layers, often on the GPU, so transforms and opacity animations stay smooth.',
      activeNodes: ['browser'],
      packet: 'HTML → DOM → Render Tree → Pixels on screen',
    },
  ];

  get step(): NetStep {
    return this.steps[this.currentStep()];
  }

  isNodeActive(node: string): boolean {
    return this.step.activeNodes.includes(node);
  }

  next(): void {
    if (this.currentStep() < this.steps.length - 1) {
      this.currentStep.update(s => s + 1);
    }
  }

  prev(): void {
    if (this.currentStep() > 0) {
      this.currentStep.update(s => s - 1);
    }
  }

  goTo(i: number): void {
    this.currentStep.set(i);
  }
}
