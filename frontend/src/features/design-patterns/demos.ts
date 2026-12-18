import type { PatternId } from './content/types';
import { OldBankAdapter, OldBankLibrary, type PaymentGateway } from './examples/adapter';
import { SelectBuilder } from './examples/builder';
import { History, Page, Shout, Write } from './examples/command';
import { WeatherServer, WithCache, WithRetry, type Weather } from './examples/decorator';
import { Converter, Library, VideoUpload, VirusScanner } from './examples/facade';
import { notifierFor, welcome, type User } from './examples/factory';
import { Shop } from './examples/observer';
import { badCopy, Invitation } from './examples/prototype';
import { VideoProxy } from './examples/proxy';
import { PrinterQueue } from './examples/singleton';
import { Article } from './examples/state';
import { bestRated, bestSeller, cheapestFirst, type Order, ProductList } from './examples/strategy';

export interface Tile { name: string; value: string; tone?: 'on' | 'good' | 'bad' }

export interface DemoButton {
  label: string;
  run(): void;
  /** Set for switches: shows whether it is switched on. */
  on?(): boolean;
  off?(): boolean;
}

/** A live demo: buttons that call the real example classes, and tiles that show the result. */
export interface Demo {
  try: string;
  buttons: DemoButton[];
  tiles(): Tile[];
  /** Box to highlight in the state diagram. */
  active?(): string;
}

type Log = (line: string) => void;

export const DEMOS: Record<PatternId, (log: Log) => Demo> = {
  singleton: log => {
    let count = 0;
    const add = (who: string) => () => {
      PrinterQueue.get().add(`${who} ${++count}`);
      log(`${who}: PrinterQueue.get().add("${who} ${count}")   same object: ${PrinterQueue.get() === PrinterQueue.get()}`);
    };
    return {
      try: 'Print from both pages. Then open another pattern and come back: the jobs are still here. That is the strength and the danger of a singleton.',
      buttons: [
        { label: 'Report page prints', run: add('report') }, { label: 'Invoice page prints', run: add('invoice') },
        { label: 'Printer takes the next job', run: () => log(`printNext() → ${PrinterQueue.get().printNext() ?? 'nothing to do'}`), off: () => !PrinterQueue.get().waiting.length },
      ],
      tiles: () => PrinterQueue.get().waiting.map((name, i) => ({ name: `Place ${i + 1}`, value: name, tone: i ? undefined : 'on' })),
    };
  },

  factory: log => {
    const user: User = { name: 'Ana', wants: 'email', email: 'ana@example.com', phone: '+31 6 1234' };
    let result = '–';
    const want = (wants: User['wants'], label: string): DemoButton => ({ label, on: () => user.wants === wants, run: () => { user.wants = wants; result = '–'; } });
    return {
      try: 'Change what Ana wants, then send. The sending code is always the same line.',
      buttons: [
        want('email', 'Ana wants e-mail'), want('sms', 'Ana wants SMS'), want('nothing', 'Ana wants nothing'),
        { label: 'welcome(ana)', run: () => { result = welcome(user); log(`notifierFor(ana) → ${notifierFor(user).constructor.name.replace(/^_/, '')}`); log(`.send("Welcome, Ana!") → ${result}`); } },
      ],
      tiles: () => [{ name: 'Result', value: result, tone: result === '–' ? undefined : 'good' }],
    };
  },

  builder: log => {
    const on = { paid: true, big: false, newest: false, tooMany: false };
    const toggle = (key: keyof typeof on, label: string): DemoButton => ({ label, on: () => on[key], run: () => { on[key] = !on[key]; } });
    const make = () => {
      const query = new SelectBuilder('orders');
      if (on.paid) query.where('status', '=', 'paid');
      if (on.big) query.where('total', '>', 100);
      if (on.newest) query.newestFirst();
      if (on.tooMany) query.limit(100_000);
      return query.build();
    };
    return {
      try: 'Switch the steps on and off. The builder puts WHERE and AND in the right place, and keeps the values apart from the text.',
      buttons: [
        toggle('paid', '.where(status = paid)'), toggle('big', '.where(total > 100)'), toggle('newest', '.newestFirst()'), toggle('tooMany', '.limit(100000)'),
        { label: '.build()', run: () => { try { log(`build() → ${JSON.stringify(make())}`); } catch (e) { log(`build() → Error: ${(e as Error).message}`); } } },
      ],
      tiles: () => {
        try { const q = make(); return [{ name: 'sql', value: q.sql, tone: 'good' }, { name: 'values', value: JSON.stringify(q.values) }]; }
        catch (e) { return [{ name: 'build() refuses', value: (e as Error).message, tone: 'bad' }]; }
      },
    };
  },

  prototype: log => {
    let original!: Invitation;
    let copy: Invitation | null = null;
    const start = () => { original = new Invitation(); original.title = 'My birthday'; original.guests = ['Ana', 'Ben']; copy = null; };
    start();
    const show = (name: string, i: Invitation, tone?: Tile['tone']): Tile => ({ name, value: `${i.title} · ${i.guests.join(', ')} · ${i.style.color}`, tone });
    return {
      try: 'Make the bad copy, invite the boss, and look at the original. Then start again with clone().',
      buttons: [
        { label: 'badCopy(original)', run: () => { copy = badCopy(original); log('badCopy(original)   the list is shared'); }, off: () => !!copy },
        { label: 'original.clone()', run: () => { copy = original.clone(); log('original.clone()   own list, own style'); }, off: () => !!copy },
        {
          label: 'Change the copy: invite the boss, paint it red', off: () => !copy,
          run: () => { if (!copy) return; copy.title = 'Office party'; copy.guests.push('The boss'); copy.style.color = 'red'; log(`copy.guests === original.guests → ${copy.guests === original.guests}`); },
        },
        { label: 'Start again', run: start },
      ],
      tiles: () => [
        show('Original', original, original.guests.includes('The boss') ? 'bad' : 'good'),
        ...(copy ? [show('Copy', copy)] : []),
      ],
    };
  },

  adapter: log => {
    const bank = new OldBankLibrary();
    const gateway: PaymentGateway = new OldBankAdapter({
      SEND_MONEY: (amount: string, currency: string) => { const code = bank.SEND_MONEY(amount, currency); log(`  SEND_MONEY("${amount}", "${currency}") → ${code}`); return code; },
    });
    let last: ReturnType<PaymentGateway['pay']> | null = null;
    const pay = (cents: number): DemoButton => ({ label: `pay(${cents})`, run: () => { log(`shop: pay(${cents})`); last = gateway.pay(cents); } });
    return {
      try: 'Pay a small and a big amount. The black box shows both languages, the tile shows what the shop gets.',
      buttons: [pay(1250), pay(15000)],
      tiles: () => [{ name: 'The shop sees', value: last ? `ok: ${last.ok}, "${last.message}"` : 'nothing yet', tone: last ? (last.ok ? 'good' : 'bad') : undefined }],
    };
  },

  decorator: log => {
    const on = { retry: false, cache: false };
    let weather!: Weather;
    let result: Tile = { name: 'Answer', value: 'not asked yet' };
    const rebuild = () => {
      weather = new WeatherServer(log);
      if (on.retry) weather = new WithRetry(weather, log);
      if (on.cache) weather = new WithCache(weather, log);
    };
    rebuild();
    const toggle = (key: keyof typeof on, label: string): DemoButton => ({ label, on: () => on[key], run: () => { on[key] = !on[key]; rebuild(); result = { name: 'Answer', value: 'not asked yet' }; } });
    return {
      try: 'Ask without layers first: every second call fails. Then put on retry, then cache, and ask twice each time.',
      buttons: [
        toggle('retry', 'WithRetry'), toggle('cache', 'WithCache'),
        {
          label: 'today("Rome")', run: () => {
            log('today("Rome")');
            try { result = { name: 'Answer', value: weather.today('Rome'), tone: 'good' }; } catch (e) { result = { name: 'Answer', value: (e as Error).message, tone: 'bad' }; }
          },
        },
      ],
      tiles: () => [{ name: 'Layers', value: `${on.cache ? 'cache( ' : ''}${on.retry ? 'retry( ' : ''}server${on.retry ? ' )' : ''}${on.cache ? ' )' : ''}` }, result],
    };
  },

  facade: log => {
    let result: Tile = { name: 'Result', value: 'nothing uploaded yet' };
    const publish = (file: string): DemoButton => ({
      label: `publish("${file}")`, run: () => {
        log(`page: publish("${file}")`);
        try { result = { name: 'Result', value: new VideoUpload(line => log(`  ${line}`)).publish(file), tone: 'good' }; }
        catch (e) { log(`  stopped: ${(e as Error).message}`); result = { name: 'Result', value: `${(e as Error).message}. Nothing was converted or saved.`, tone: 'bad' }; }
      },
    });
    return {
      try: 'Publish both files with one call. Then do it by hand in the wrong order.',
      buttons: [
        publish('holiday.avi'), publish('virus.avi'),
        {
          label: 'By hand, without the facade', run: () => {
            const video = new Converter().toMp4('virus.avi'); log(`by hand: converted ${video}`);
            const online = new Library().add(video, 'none.jpg'); log(`by hand: ${online}`);
            try { new VirusScanner().scan('virus.avi'); } catch (e) { log(`by hand: ${(e as Error).message}. Too late.`); }
            result = { name: 'Result', value: 'The virus is online', tone: 'bad' };
          },
        },
      ],
      tiles: () => [result],
    };
  },

  proxy: log => {
    const age = { now: 12 };
    let shelf: VideoProxy[] = [];
    let result: Tile = { name: 'Screen', value: 'dark' };
    const fill = () => { shelf = [new VideoProxy('Cooking with Ben', 0, age.now, log), new VideoProxy('Zombie Night', 18, age.now, log)]; result = { name: 'Screen', value: 'dark' }; };
    fill();
    const viewer = (n: number): DemoButton => ({ label: `Viewer is ${n}`, on: () => age.now === n, run: () => { age.now = n; fill(); } });
    const play = (i: number): DemoButton => ({
      label: `Play "${shelf[i].title}"`, run: () => {
        log(`"${shelf[i].title}".play()`);
        const value = shelf[i].play();
        result = { name: 'Screen', value, tone: value.startsWith('▶') ? 'good' : 'bad' };
      },
    });
    return {
      try: 'The titles are here, but nothing is loaded. Play a video twice: it loads only once. Try the zombies as a child.',
      buttons: [viewer(12), viewer(30), play(0), play(1)],
      tiles: () => [{ name: 'On the shelf', value: shelf.map(v => v.title).join(', ') }, result],
    };
  },

  observer: log => {
    const shop = new Shop();
    const heard: Record<string, number> = { Mail: 0, Screen: 0, Statistics: 0 };
    const ends = new Map<string, () => void>();
    const toggle = (name: string): DemoButton => ({
      label: `${name} listens`, on: () => ends.has(name), run: () => {
        const end = ends.get(name);
        if (end) { end(); ends.delete(name); log(`${name} unsubscribes`); return; }
        ends.set(name, shop.backInStock.subscribe(product => { heard[name]++; log(`  ${name} hears: "${product}"`); }));
        log(`${name} subscribes`);
      },
    });
    const buttons = Object.keys(heard).map(toggle);
    buttons[0].run();
    return {
      try: 'Refill, then let more parts listen and refill again. The shop always does the same.',
      buttons: [...buttons, { label: 'shop.refill("Lamp")', run: () => { log('shop.refill("Lamp")'); shop.refill('Lamp'); } }],
      tiles: () => Object.entries(heard).map(([name, n]) => ({ name, value: `heard ${n} ×`, tone: ends.has(name) ? 'on' : undefined })),
    };
  },

  strategy: log => {
    const list = new ProductList([
      { name: 'Lamp', cents: 3900, stars: 4.1, sold: 310 }, { name: 'Desk', cents: 24900, stars: 4.9, sold: 80 },
      { name: 'Mug', cents: 900, stars: 3.8, sold: 950 }, { name: 'Chair', cents: 12900, stars: 4.6, sold: 420 },
    ]);
    const info: Record<string, string> = { Lamp: '39 € · 4.1 ★ · 310 sold', Desk: '249 € · 4.9 ★ · 80 sold', Mug: '9 € · 3.8 ★ · 950 sold', Chair: '129 € · 4.6 ★ · 420 sold' };
    let current: Order = cheapestFirst;
    const use = (order: Order, name: string): DemoButton => ({ label: name, on: () => current === order, run: () => { current = order; list.use(order); log(`list.use(${name})`); log(`list.show() → ${list.show().join(', ')}`); } });
    return {
      try: 'Swap the rule and watch the order. The list itself never changes.',
      buttons: [use(cheapestFirst, 'cheapestFirst'), use(bestRated, 'bestRated'), use(bestSeller, 'bestSeller')],
      tiles: () => list.show().map((name, i) => ({ name: `${i + 1}. ${name}`, value: info[name], tone: i ? undefined : 'on' })),
    };
  },

  command: log => {
    const page = new Page();
    const history = new History();
    const words = ['Hello ', 'dear ', 'reader ', 'and ', 'friend '];
    let next = 0;
    let undone = 0;
    return {
      try: 'Write two words, press "capital letters", write one more. Then undo everything and redo it.',
      buttons: [
        { label: 'Write a word', run: () => { const c = new Write(page, words[next++ % words.length]); history.run(c); undone = 0; log(`history.run(${c.name})`); } },
        { label: 'Capital letters', run: () => { history.run(new Shout(page)); undone = 0; log('history.run(capital letters)'); }, off: () => !page.text },
        { label: 'Undo', run: () => { const c = history.undo(); if (c) undone++; log(`undo() → ${c?.name}`); }, off: () => !history.names.length },
        { label: 'Redo', run: () => { const c = history.redo(); if (c) undone--; log(`redo() → ${c?.name}`); }, off: () => !undone },
      ],
      tiles: () => [{ name: 'Page', value: page.text || '(empty)', tone: 'on' }, { name: 'Stack "done"', value: history.names.join(' → ') || '(empty)' }, { name: 'Stack "undone"', value: `${undone}` }],
    };
  },

  state: log => {
    const article = new Article();
    let version = 0;
    let said = 'Press a button';
    const act = (label: string, run: () => string): DemoButton => ({ label, run: () => { const before = article.state.name; said = run(); log(`${before}: ${label} → ${said}${before === article.state.name ? '' : `   now: ${article.state.name}`}`); } });
    return {
      try: 'Press "next" with an empty article. Then edit it, send it, and try to edit it during the review.',
      buttons: [act('edit()', () => article.edit(`Version ${++version}`)), act('next()', () => article.next())],
      tiles: () => [{ name: 'State', value: article.state.name, tone: 'on' }, { name: 'Text', value: article.text || '(empty)' }, { name: 'Answer', value: said }],
      active: () => article.state.name,
    };
  },
};
