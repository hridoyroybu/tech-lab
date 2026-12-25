export class Page { text = '' }

// An action as an object: it can be kept, repeated and taken back.
export interface Command { readonly name: string; run(): void; undo(): void }

export class Write implements Command {
  readonly name: string;
  constructor(private page: Page, private words: string) { this.name = `write "${words.trim()}"`; }
  run() { this.page.text += this.words; }
  undo() { this.page.text = this.page.text.slice(0, -this.words.length); }
}

export class Shout implements Command {
  readonly name = 'capital letters';
  private before = '';
  constructor(private page: Page) {}
  run() { this.before = this.page.text; this.page.text = this.before.toUpperCase(); }
  undo() { this.page.text = this.before; }            // remembers, because it cannot calculate back
}

export class History {
  private done: Command[] = [];
  private undone: Command[] = [];

  run(command: Command) { command.run(); this.done.push(command); this.undone = []; }
  undo() { const c = this.done.pop(); if (c) { c.undo(); this.undone.push(c); } return c; }
  redo() { const c = this.undone.pop(); if (c) { c.run(); this.done.push(c); } return c; }
  get names() { return this.done.map(c => c.name); }
}
