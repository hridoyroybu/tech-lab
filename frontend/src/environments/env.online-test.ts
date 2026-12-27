// The template, switched to the online version (browser-only). Used by the
// online browser tests and by a trial build on your machine. No real values.
import { environment as template } from './env.example';

export * from './env.example';
export const environment = { ...template, production: true, hasBackend: false };
