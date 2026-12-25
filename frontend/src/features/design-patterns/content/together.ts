import type { PatternId } from './types';

/** "Which pattern do I need?": start with the pain, not with the name. */
export const FINDER: { group: string; pains: { pain: string; id: PatternId; how: string }[] }[] = [
  {
    group: 'Creating things is the problem',
    pains: [
      { pain: 'Everybody must use the same one', id: 'singleton', how: 'one object for all' },
      { pain: 'Which class I need depends on a setting or a user', id: 'factory', how: 'one place decides' },
      { pain: 'The constructor has nine parameters', id: 'builder', how: 'step by step' },
      { pain: 'I need twenty that are almost the same', id: 'prototype', how: 'copy a finished one' },
    ],
  },
  {
    group: 'Connecting things is the problem',
    pains: [
      { pain: 'A library does not fit my code', id: 'adapter', how: 'a translator' },
      { pain: 'I want to add extras and combine them', id: 'decorator', how: 'layers' },
      { pain: 'You must call five classes in the right order', id: 'facade', how: 'one door' },
      { pain: 'The real thing is slow, far away or protected', id: 'proxy', how: 'a stand-in' },
    ],
  },
  {
    group: 'Behaviour is the problem',
    pains: [
      { pain: 'When this happens, many others must know', id: 'observer', how: 'sign up and get the news' },
      { pain: 'There are several ways to do it', id: 'strategy', how: 'swap the way' },
      { pain: 'I need undo, a queue or a history', id: 'command', how: 'the action as an object' },
      { pain: 'The same button does something else each time', id: 'state', how: 'the situation answers' },
    ],
  },
];

export interface Comparison { title: string; intro: string; rows: { id: PatternId; purpose: string; sign: string }[] }

export const COMPARISONS: Comparison[] = [
  {
    title: 'The four wrappers', intro: 'All four put a class around another one. The code looks similar; the **purpose** is different.',
    rows: [
      { id: 'adapter', purpose: 'Make it fit', sign: 'Different methods outside and inside' },
      { id: 'decorator', purpose: 'Add something', sign: 'Same methods. You can put several into each other' },
      { id: 'proxy', purpose: 'Control the access', sign: 'Same methods. May refuse, or answer by itself' },
      { id: 'facade', purpose: 'Make it easy', sign: 'New, fewer methods in front of several classes' },
    ],
  },
  {
    title: 'The same picture, another story', intro: 'Strategy and State have the same class diagram. Ask: **who switches?**',
    rows: [
      { id: 'strategy', purpose: 'Choose how to do it', sign: 'Somebody outside chooses. The ways do not know each other' },
      { id: 'state', purpose: 'React to the situation', sign: 'It switches by itself. One state leads to the next' },
      { id: 'command', purpose: 'Keep the action', sign: 'Also a class with one method, but you store it and run it later' },
    ],
  },
  {
    title: 'Three ways to get an object', intro: 'All of them replace a simple `new`. Take one only if `new` hurts.',
    rows: [
      { id: 'factory', purpose: 'Which class?', sign: 'One call, the result is ready' },
      { id: 'builder', purpose: 'Which parts?', sign: 'Many steps, then `build()`' },
      { id: 'prototype', purpose: 'Like that one!', sign: 'A copy of an object that exists already' },
    ],
  },
];
