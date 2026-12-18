/** Numbers (from 1) of the lines that contain one of the texts. */
export function linesWith(code: string, texts: string[]): number[] {
  return code.split('\n').flatMap((line, i) => (texts.some(t => line.includes(t)) ? [i + 1] : []));
}
