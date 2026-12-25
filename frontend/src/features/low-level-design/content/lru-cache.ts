import { EXAMPLE_CODE } from './example-code.generated';
import type { LldExample } from './types';

const SHORT_VERSION = `class ShortLru<K, V> {
  private readonly map = new Map<K, V>(); // oldest first

  constructor(private readonly capacity: number) {}

  get(key: K): V | undefined {
    if (!this.map.has(key)) return undefined;
    const value = this.map.get(key) as V;
    this.map.delete(key);
    this.map.set(key, value); // now it is the newest
    return value;
  }

  set(key: K, value: V): void {
    this.map.delete(key);
    this.map.set(key, value);
    if (this.map.size > this.capacity) {
      this.map.delete(this.map.keys().next().value as K); // the oldest
    }
  }
}`;

export const LRU_CACHE: LldExample = {
  id: 'lru-cache', icon: '🗃️', title: 'LRU cache', level: 'Medium',
  trains: 'Choosing data structures, and hiding them behind a simple door',
  problem: 'Keep the last used items in memory for quick access. There is room for only N items. When it is full, throw out the one that was **not used for the longest time** (LRU = Least Recently Used). Reading and writing must be fast, no matter how many items there are.',
  questions: [
    { ask: 'Does reading count as "used"?', answer: 'Yes.', why: 'So even `get()` changes the order. Many people miss this.' },
    { ask: 'How fast must it be?', answer: 'The same speed for 10 or 10 million items, written as O(1).', why: 'This rules out searching through a list.' },
    { ask: 'What if the same key is written again?', answer: 'Replace the value; it counts as used.', why: 'Two cases in `set()`: the key is new, or it is there already.' },
    { ask: 'Does anybody need to know what was thrown out?', answer: 'Sometimes, for example to save it first.', why: 'An optional function `onEvict`.' },
  ],
  rules: ['Never more than N items.', 'Reading or writing an item makes it the newest.', 'When full, the oldest one leaves.', '`get` and `set` are O(1).'],
  notNow: ['Items that expire after some time', 'Sharing the cache between computers (that is Redis)'],
  words: [
    { word: 'find by key, fast', becomes: 'Map', why: 'A Map jumps straight to the item, but it has no quick way to say which one is the oldest.' },
    { word: 'oldest / newest', becomes: 'class RecencyList', why: 'A list keeps the order, but finding an item in it is slow.' },
    { word: 'both at once', becomes: 'Map → Entry in the list', why: '**The trick:** the Map points directly at the place in the list. Each covers the weakness of the other.' },
    { word: 'item', becomes: 'class Entry', why: 'Knows its neighbours (newer and older), so it can be taken out without searching.' },
  ],
  diagram: {
    rows: [
      [{ id: 'LruCache', name: 'LruCache<K, V>', fields: ['capacity', 'byKey: Map'], methods: ['get(key): V', 'set(key, value)'], note: 'The simple door: two methods. Nobody outside sees the list or the Map.' }],
      [
        { id: 'Map', name: 'Map<K, Entry>', kind: 'outside', methods: ['get(key)', 'set(key, entry)'], note: 'Built into JavaScript. Answers "where is the item?" in one step.' },
        { id: 'RecencyList', fields: ['newest', 'oldest'], methods: ['addNewest(entry)', 'remove(entry)', 'last'], note: 'Answers "who is the oldest?" in one step.' },
      ],
      [{ id: 'Entry', fields: ['key, value', 'newer', 'older'], note: 'One item. Because it knows both neighbours, removing it means changing a few links.' }],
    ],
    relations: [
      { from: 'LruCache', to: 'Map', kind: 'owns' },
      { from: 'LruCache', to: 'RecencyList', kind: 'owns' },
      { from: 'Map', to: 'Entry', kind: 'has', label: 'many' },
      { from: 'RecencyList', to: 'Entry', kind: 'has', label: 'many' },
    ],
  },
  diagramTip: 'Both the Map and the list point to the **same** Entry objects. That shared box at the bottom is the whole idea.',
  flow: {
    title: 'set("D") when the cache is full',
    data: {
      actors: [{ id: 'u', name: 'Your code', person: true }, { id: 'c', name: 'LruCache' }, { id: 'm', name: 'Map' }, { id: 'l', name: 'RecencyList' }],
      steps: [
        { from: 'u', to: 'c', text: 'set("D", 4)', explain: 'The cache holds A, B, C and has room for three.' },
        { from: 'c', to: 'm', text: 'get("D")', explain: 'Is it already there? Then only the value and the order would change.' },
        { from: 'm', to: 'c', text: 'not found', kind: 'answer', explain: 'It is new, and the cache is full. Somebody has to go.' },
        { from: 'c', to: 'l', text: 'last', explain: 'Who was not used for the longest time? The list knows it without searching.' },
        { from: 'l', to: 'c', text: 'entry A', kind: 'answer', explain: 'A is at the end.' },
        { from: 'c', to: 'l', text: 'remove(A)', explain: 'Only a few links change. The size of the list does not matter.' },
        { from: 'c', to: 'm', text: 'delete("A")', explain: 'The entry stores its own **key**, so we know what to delete here. A classic forgotten detail.' },
        { from: 'c', to: 'm', text: 'set("D", entry)', explain: 'Now D goes into both: the Map …' },
        { from: 'c', to: 'l', text: 'addNewest(D)', explain: '… and the front of the list. Every step takes the same time, for 3 or 3 million items.' },
      ],
    },
  },
  code: [
    { title: 'lru-cache.ts', text: EXAMPLE_CODE['lru-cache'] },
    { title: 'The short version (JavaScript only)', text: SHORT_VERSION, note: 'A JavaScript `Map` remembers the order in which keys were added. Deleting and adding again moves a key to the end. Good for real work; in an interview, show that you know the long version too.' },
  ],
  ideas: [
    { name: 'Encapsulation', where: 'Two public methods. The list could be replaced and nobody would notice.' },
    { name: 'Single Responsibility', where: '`RecencyList` knows the order, `LruCache` knows the limit.', link: { path: '/solid', id: 'S' } },
    { name: 'KISS', where: 'The short version does the same in about 20 lines. Use it when the language helps you.', link: { path: '/solid', id: 'KISS' } },
    { name: 'Proxy', where: 'A cache in front of a slow thing is the most common use of this class.', link: { path: '/design-patterns', id: 'proxy' } },
  ],
  decisions: [
    { question: 'Why a list with links in both directions?', chosen: 'newer + older', instead: 'Only older', why: 'To take an entry out, you must connect both of its neighbours. With one direction you would have to search for the other one.' },
    { question: 'Why not save "last used at" and sort?', chosen: 'A list', instead: 'A time on each item', why: 'Finding the oldest time means looking at every item. That is O(n).' },
    { question: 'Why does Entry know its key?', chosen: 'key + value', instead: 'Only the value', why: 'When the oldest leaves, you must also delete it from the Map, and for that you need its key.' },
  ],
  whatIf: [
    { change: 'Items expire after 60 seconds', answer: 'Save `expiresAt` in the entry and check it in `get()`. Expired = not found. No timer needed.', touches: 'Entry, LruCache' },
    { change: 'Throw out the least **often** used (LFU)', answer: 'Put the order behind an interface `EvictionRule`. Do it now, because now there really are two rules; not before.', touches: '1 interface, 1 new class' },
    { change: 'Several servers must share it', answer: 'Each server has its own memory, so the copies differ. Use Redis. It has a setting for this: `maxmemory-policy allkeys-lru`.', touches: 'Another tool' },
  ],
  mistakes: [
    'Using an array and `indexOf`: works with 10 items, slow with 100,000.',
    'Forgetting that `get()` also changes the order.',
    'Removing the oldest from the list but not from the Map. The memory then grows forever.',
  ],
};
