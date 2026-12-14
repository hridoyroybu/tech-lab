import { Component, OnInit } from '@angular/core';
import { PlainIntroComponent } from '../../shared/components/plain-intro/plain-intro.component';
import { FormsModule } from '@angular/forms';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';

export interface HashResult {
  algo:     string;   // Web Crypto name  e.g. 'SHA-256'
  label:    string;   // display name
  value:    string;   // computed hex string
  bits:     number;
  hexLen:   number;
  status:   'deprecated' | 'secure';
  usedFor:  string;
  note:     string;
}

export interface DiffChar {
  char:      string;
  different: boolean;
}

export interface DiffBit {
  bit:       string;
  different: boolean;
}

@Component({
  selector: 'app-hashing',
  standalone: true,
  imports: [FormsModule, PageHeaderComponent, PlainIntroComponent],
  templateUrl: './hashing.component.html',
  styleUrl: './hashing.component.scss',
})
export class HashingComponent implements OnInit {

  // ── Live hasher ────────────────────────────────────────────
  inputText = '';

  readonly algorithms: HashResult[] = [
    {
      algo: 'SHA-1', label: 'SHA-1', value: '', bits: 160, hexLen: 40,
      status: 'deprecated',
      usedFor: 'Legacy TLS certificates, old Git commit IDs',
      note: 'Collision attack demonstrated in 2017 (SHAttered). Do not use for security.',
    },
    {
      algo: 'SHA-256', label: 'SHA-256', value: '', bits: 256, hexLen: 64,
      status: 'secure',
      usedFor: 'TLS/HTTPS, Bitcoin, AWS request signing, JWT (HS256), file integrity',
      note: 'Part of the SHA-2 family. The current industry standard for general hashing.',
    },
    {
      algo: 'SHA-384', label: 'SHA-384', value: '', bits: 384, hexLen: 96,
      status: 'secure',
      usedFor: 'TLS 1.3 cipher suites, JWT (RS384 / ES384)',
      note: 'Truncated variant of SHA-512. Preferred in high-security TLS configurations.',
    },
    {
      algo: 'SHA-512', label: 'SHA-512', value: '', bits: 512, hexLen: 128,
      status: 'secure',
      usedFor: 'Password hashing pipelines, high-security digital signatures',
      note: 'Largest output in the SHA-2 family. Faster than SHA-256 on 64-bit CPUs.',
    },
  ];

  // ── Avalanche effect ───────────────────────────────────────
  avalanche1 = 'Hello, World!';
  avalanche2 = 'Hello, World.';  // one char different
  avHash1    = '';
  avHash2    = '';
  avDiff:    DiffChar[] = [];
  avBitDiff: DiffBit[] = [];
  avCharPercent = 0;
  avBitPercent  = 0;
  avBitDiffCount = 0;
  avTotalBits = 0;

  // File integrity
  fileName = '';
  fileSizeLabel = '';
  fileHash = '';
  fileHashing = false;
  fileError = '';

  // HMAC request signing
  hmacSecret = 'gateway-demo-secret';
  hmacMethod = 'POST';
  hmacPath = '/prod/jobs';
  hmacTimestamp = '2026-06-06T10:00:00.000Z';
  hmacRequestId = 'req_demo_7f3a21';
  hmacPayload = '';
  hmacSignature = '';

  // ── Copy feedback ──────────────────────────────────────────
  copied: string | null = null;

  // ── Lifecycle ──────────────────────────────────────────────
  async ngOnInit(): Promise<void> {
    await this.refreshAvalanche();
    await this.refreshHmac();
  }

  // ── Live hasher ────────────────────────────────────────────
  async onTextInput(): Promise<void> {
    for (const h of this.algorithms) {
      h.value = await this.computeHash(h.algo, this.inputText);
    }
  }

  // ── Avalanche ──────────────────────────────────────────────
  async onAvalancheInput(): Promise<void> {
    await this.refreshAvalanche();
  }

  private async refreshAvalanche(): Promise<void> {
    this.avHash1 = await this.computeHash('SHA-256', this.avalanche1);
    this.avHash2 = await this.computeHash('SHA-256', this.avalanche2);
    this.buildDiff();
  }

  private buildDiff(): void {
    const len = Math.max(this.avHash1.length, this.avHash2.length);
    let diffCount = 0;
    this.avDiff = [];
    for (let i = 0; i < len; i++) {
      const c = (this.avHash2[i] ?? '');
      const different = this.avHash1[i] !== this.avHash2[i];
      if (different) diffCount++;
      this.avDiff.push({ char: c, different });
    }
    this.avCharPercent = len ? Math.round((diffCount / len) * 100) : 0;
    this.buildBitDiff();
  }

  private buildBitDiff(): void {
    const a = this.hexToBytes(this.avHash1);
    const b = this.hexToBytes(this.avHash2);
    const max = Math.max(a.length, b.length);
    let bitDiffCount = 0;
    const bitDiff: DiffBit[] = [];

    for (let i = 0; i < max; i++) {
      const byteA = a[i] ?? 0;
      const byteB = b[i] ?? 0;
      const byteBits = byteB.toString(2).padStart(8, '0');
      for (let bit = 0; bit < 8; bit++) {
        const mask = 1 << (7 - bit);
        const different = (byteA & mask) !== (byteB & mask);
        if (different) bitDiffCount++;
        bitDiff.push({ bit: byteBits[bit], different });
      }
    }

    this.avBitDiff = bitDiff.slice(0, 128);
    this.avBitDiffCount = bitDiffCount;
    this.avTotalBits = max * 8;
    this.avBitPercent = this.avTotalBits ? Math.round((bitDiffCount / this.avTotalBits) * 100) : 0;
  }

  // File integrity
  async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    this.fileHash = '';
    this.fileError = '';

    if (!file) {
      this.fileName = '';
      this.fileSizeLabel = '';
      return;
    }

    this.fileName = file.name;
    this.fileSizeLabel = this.formatBytes(file.size);
    this.fileHashing = true;

    try {
      const buffer = await file.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', buffer);
      this.fileHash = this.bufferToHex(digest);
    } catch {
      this.fileError = 'Could not hash this file in the browser.';
    } finally {
      this.fileHashing = false;
    }
  }

  // HMAC request signing
  async onHmacInput(): Promise<void> {
    await this.refreshHmac();
  }

  private async refreshHmac(): Promise<void> {
    this.hmacPayload = `${this.hmacTimestamp}:${this.hmacRequestId}:${this.hmacMethod}:${this.hmacPath}`;
    this.hmacSignature = await this.computeHmacSha256(this.hmacSecret, this.hmacPayload);
  }

  // ── Copy ───────────────────────────────────────────────────
  async copy(text: string, key: string): Promise<void> {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    this.copied = key;
    setTimeout(() => (this.copied = null), 1500);
  }

  // ── Helpers ────────────────────────────────────────────────
  private async computeHash(algo: string, text: string): Promise<string> {
    if (!text) return '';
    const data   = new TextEncoder().encode(text);
    const buffer = await crypto.subtle.digest(algo, data);
    return this.bufferToHex(buffer);
  }

  private async computeHmacSha256(secret: string, payload: string): Promise<string> {
    if (!secret || !payload) return '';
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
    return this.bufferToHex(signature);
  }

  private bufferToHex(buffer: ArrayBuffer): string {
    return Array.from(new Uint8Array(buffer))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  }

  private hexToBytes(hex: string): Uint8Array {
    const bytes = new Uint8Array(Math.floor(hex.length / 2));
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    }
    return bytes;
  }

  private formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const unitIndex = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    const value = bytes / 1024 ** unitIndex;
    return `${value.toFixed(value >= 10 || unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
  }

  trackByIndex(index: number): number { return index; }
}
