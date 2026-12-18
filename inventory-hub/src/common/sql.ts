/** Turns what the user typed into a "contains" pattern; % and _ are treated as plain characters. */
export function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, c => `\\${c}`)}%`;
}
