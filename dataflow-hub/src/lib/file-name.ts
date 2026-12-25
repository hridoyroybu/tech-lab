/**
 * Browsers send the file name as UTF-8 bytes, but multer reads them as Latin-1,
 * so "গ্রাহক.csv" arrives as "à¦—...". Turn the bytes back into UTF-8. Names that
 * already contain characters above U+00FF were decoded correctly (e.g. sent
 * as `filename*=UTF-8''…`) and are left alone, as are names that are not
 * valid UTF-8 (a real Latin-1 name like "café.csv").
 */
export function utf8FileName(name: string): string {
  if (/[^\u0000-\u00ff]/.test(name)) return name;
  const decoded = Buffer.from(name, 'latin1').toString('utf8');
  return decoded.includes('\uFFFD') ? name : decoded;
}
