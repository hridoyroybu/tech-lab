export class Invitation {
  title = '';
  guests: string[] = [];
  style = { color: 'blue', font: 'Arial' };

  // The object knows itself best, so it makes the copy.
  clone(): Invitation {
    const copy = new Invitation();
    copy.title = this.title;
    copy.guests = [...this.guests];        // a new list, not the same one
    copy.style = { ...this.style };        // a new style, not the same one
    return copy;
  }
}

// Looks like a copy, but the list and the style are still shared.
export function badCopy(original: Invitation): Invitation {
  return Object.assign(new Invitation(), original);
}
