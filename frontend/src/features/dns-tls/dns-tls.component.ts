import { Component } from '@angular/core';
import { PlainIntroComponent } from '../../shared/components/plain-intro/plain-intro.component';
import { CommonModule } from '@angular/common';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';

type ActiveTab = 'dns' | 'tls';

interface DnsStep {
  index: number;
  actor: string;
  icon: string;
  action: string;
  detail: string;
  cached?: boolean;
}

interface TlsStep {
  index: number;
  direction: 'client' | 'server' | 'both';
  label: string;
  detail: string;
  highlight?: boolean;
}

@Component({
  selector: 'app-dns-tls',
  standalone: true,
  imports: [CommonModule, PageHeaderComponent, PlainIntroComponent],
  templateUrl: './dns-tls.component.html',
  styleUrl: './dns-tls.component.scss',
})
export class DnsTlsComponent {
  activeTab: ActiveTab = 'dns';

  // ── DNS steps ─────────────────────────────────────────────────
  readonly dnsSteps: DnsStep[] = [
    {
      index: 1,
      actor: 'Browser',
      icon: '🌐',
      action: 'Check local cache',
      detail: 'The browser first checks whether it already knows the answer. It may have a DNS cache entry from a recent visit, a prefetch started by the page, or a service worker route. If a valid cached IP exists, DNS resolution stops here and the browser can immediately open the connection.',
      cached: true,
    },
    {
      index: 2,
      actor: 'OS Resolver',
      icon: '💻',
      action: 'Check OS DNS cache',
      detail: 'If the browser does not know the answer, it asks the operating system resolver. The OS checks the hosts file, local cache, VPN rules, and configured DNS servers. These answers are TTL-bounded, which means the OS must forget them after the domain owner\'s configured time limit.',
      cached: true,
    },
    {
      index: 3,
      actor: 'Recursive Resolver',
      icon: '🔁',
      action: 'Query recursive resolver',
      detail: 'The recursive resolver is usually run by your ISP, company network, VPN, or a public provider such as 1.1.1.1 or 8.8.8.8. It performs the full lookup on your behalf and caches popular answers, so most real-world lookups finish here without touching root or TLD servers.',
    },
    {
      index: 4,
      actor: 'Root Nameserver',
      icon: '🌍',
      action: 'Root server returns TLD server',
      detail: 'Root servers do not know the IP for example.com. Their job is to point the resolver to the correct top-level domain server, such as .com, .org, .io, or .dev. The famous 13 root servers are really 13 named clusters spread around the world using anycast.',
    },
    {
      index: 5,
      actor: 'TLD Nameserver',
      icon: '📂',
      action: 'TLD server returns authoritative NS',
      detail: 'The TLD server knows which authoritative nameservers control the specific domain. For example, the .com server can say "ask these Cloudflare or Route 53 nameservers for example.com." These nameservers are configured through the domain registrar.',
    },
    {
      index: 6,
      actor: 'Authoritative NS',
      icon: '📋',
      action: 'Authoritative server returns A record',
      detail: 'The authoritative nameserver is the source of truth for the zone. It returns the actual A record for IPv4, AAAA record for IPv6, or another record such as CNAME. The answer includes a TTL so every cache in the chain knows how long the response may be reused.',
    },
    {
      index: 7,
      actor: 'Browser',
      icon: '✅',
      action: 'IP cached, TCP connection opened',
      detail: 'The resolver, OS, and browser cache the answer until the TTL expires. The browser can now open a connection to the returned IP, usually TCP port 443 for HTTPS, and then start the TLS handshake before sending HTTP.',
    },
  ];

  // ── TLS steps ─────────────────────────────────────────────────
  readonly tlsSteps: TlsStep[] = [
    {
      index: 1,
      direction: 'client',
      label: 'ClientHello',
      detail: 'The browser announces what it supports: TLS version, cipher suites, key-share data, random nonce, ALPN protocols such as h2 or http/1.1, and SNI so the server knows which certificate to present when many domains share one IP.',
    },
    {
      index: 2,
      direction: 'server',
      label: 'ServerHello',
      detail: 'The server chooses compatible settings, returns its key-share data, and confirms the TLS version and cipher suite. In TLS 1.3, key exchange happens early, so the handshake can complete with fewer round trips than older TLS versions.',
    },
    {
      index: 3,
      direction: 'server',
      label: 'Certificate',
      detail: 'The server sends its X.509 certificate chain. The leaf certificate contains the domain names it is valid for, the server public key, validity dates, and a CA signature. Intermediate certificates connect that leaf certificate back to a trusted root in the browser or OS trust store.',
      highlight: true,
    },
    {
      index: 4,
      direction: 'client',
      label: 'Certificate verification',
      detail: 'The browser checks that the signature chain is valid, the certificate is not expired, the hostname matches the certificate SAN list, the key usage is appropriate, and revocation information is acceptable. If any critical check fails, the browser stops before HTTP data is sent.',
      highlight: true,
    },
    {
      index: 5,
      direction: 'both',
      label: 'Key exchange (ECDHE)',
      detail: 'Both sides use ephemeral Diffie-Hellman key exchange to independently calculate the same shared secret without sending that secret across the network. Because the keys are ephemeral, stealing the server private key later does not decrypt old captured sessions.',
    },
    {
      index: 6,
      direction: 'client',
      label: 'Finished (client)',
      detail: 'The client sends an encrypted Finished message based on the full handshake transcript. This proves the client calculated the same keys and that no attacker changed the earlier handshake messages.',
    },
    {
      index: 7,
      direction: 'server',
      label: 'Finished (server)',
      detail: 'The server sends its own encrypted Finished message. Once both sides verify the transcript, the handshake is complete and application data can move through the protected channel.',
    },
    {
      index: 8,
      direction: 'both',
      label: 'Application data (encrypted)',
      detail: 'HTTP/2 frames, HTTP/1.1 messages, or other negotiated application data now travel inside TLS records. Each record is encrypted and authenticated, so passive observers cannot read it and active attackers cannot silently alter it.',
    },
  ];

  // ── DNS record types ─────────────────────────────────────────
  readonly dnsRecords = [
    { type: 'A',     desc: 'Maps a domain to an IPv4 address.',                  example: 'example.com → 93.184.216.34' },
    { type: 'AAAA',  desc: 'Maps a domain to an IPv6 address.',                  example: 'example.com → 2606:2800:…' },
    { type: 'CNAME', desc: 'Alias — points to another domain name, not an IP.',  example: 'www → example.com' },
    { type: 'MX',    desc: 'Mail exchange — which server handles email.',         example: 'Priority 10, mail.example.com' },
    { type: 'TXT',   desc: 'Arbitrary text — used for SPF, DKIM, site verification.', example: '"v=spf1 include:…"' },
    { type: 'NS',    desc: 'Nameserver — which DNS server is authoritative.',     example: 'ns1.cloudflare.com' },
    { type: 'CAA',   desc: 'CA Authorization — which CAs may issue certs.',      example: '0 issue "letsencrypt.org"' },
    { type: 'SOA',   desc: 'Start of Authority — zone metadata and serial.',      example: 'Serial, refresh, retry, expire' },
  ];

  // ── Certificate chain ─────────────────────────────────────────
  readonly certChain = [
    { level: 'Root CA',         color: '#7c3aed', icon: '🏛️', desc: 'Self-signed. Pre-installed in your browser/OS trust store. Never issues leaf certs directly.' },
    { level: 'Intermediate CA', color: '#2563eb', icon: '🔗', desc: 'Signed by the root. Issues end-entity certificates. Root CA kept offline — only intermediate is exposed.' },
    { level: 'Leaf Certificate',color: '#16a34a', icon: '📄', desc: 'Issued for your domain. Contains your public key. Valid 90 days (Let\'s Encrypt) or up to 1 year.' },
  ];
}
