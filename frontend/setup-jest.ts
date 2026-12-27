// Jest setup: Angular TestBed with zone.js (jest-preset-angular 14).
import 'jest-preset-angular/setup-jest';
import { webcrypto } from 'node:crypto';
import { TextDecoder, TextEncoder } from 'node:util';

// Browsers have these; the simulated browser of Jest (jsdom) does not.
Object.defineProperty(globalThis, 'crypto', { value: webcrypto });
Object.assign(globalThis, { TextEncoder, TextDecoder });
