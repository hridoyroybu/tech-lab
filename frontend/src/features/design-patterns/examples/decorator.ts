export interface Weather { today(city: string): string }

export type Log = (line: string) => void;

/** The real thing. Its network is bad: every second call fails. */
export class WeatherServer implements Weather {
  private calls = 0;
  constructor(private log: Log) {}
  today(city: string): string {
    this.calls++;
    if (this.calls % 2 === 1) {
      this.log('  server: network error');
      throw new Error('Network error');
    }
    this.log('  server: answered');
    return `${city}: sunny, 21 °C`;
  }
}

// Each layer has the same method, holds another Weather,
// and adds one thing.
export class WithRetry implements Weather {
  constructor(private inner: Weather, private log: Log) {}
  today(city: string): string {
    try { return this.inner.today(city); }
    catch {
      this.log('  retry: once more');
      return this.inner.today(city);
    }
  }
}

export class WithCache implements Weather {
  private known = new Map<string, string>();
  constructor(private inner: Weather, private log: Log) {}
  today(city: string): string {
    const before = this.known.get(city);
    if (before) {
      this.log('  cache: I know this already');
      return before;
    }
    const answer = this.inner.today(city);
    this.known.set(city, answer);
    return answer;
  }
}

// const weather = new WithCache(new WithRetry(new WeatherServer()));
