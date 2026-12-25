import { EXAMPLE_CODE } from './example-code.generated';
import type { LldExample } from './types';

export const ELEVATOR: LldExample = {
  id: 'elevator', icon: '🛗', title: 'Elevator', level: 'Harder',
  trains: 'Splitting "how it moves" from "who decides", and working in small time steps',
  problem: 'A building has several elevators. People press a button on a floor; one elevator comes. Inside, they choose a floor. Design it so that people do not wait too long.',
  questions: [
    { ask: 'How many elevators and floors?', answer: 'Two elevators, eight floors. It can be more later.', why: 'More than one elevator means that somebody has to **choose** one.' },
    { ask: 'In which order does it stop?', answer: 'It keeps its direction and stops on the way, then turns around.', why: 'Not "first come, first served". Otherwise it would drive up and down all the time.' },
    { ask: 'Should the choosing rule be changeable?', answer: 'Yes: in the morning everybody starts on the ground floor.', why: 'So the rule goes behind an interface.' },
    { ask: 'Do we control real motors?', answer: 'No, only the logic.', why: 'So one "tick" = one floor, or doors open. That is easy to test.' },
  ],
  rules: ['An elevator keeps its direction as long as there is a stop ahead.', 'Doors are never open while it moves.', 'Pressing a button twice does not send two elevators.'],
  notNow: ['Weight limit', 'Fire alarm', 'Separate buttons for up and down'],
  words: [
    { word: 'elevator', becomes: 'class Elevator', why: 'Knows its floor, its stops and its direction. Moves by itself.' },
    { word: 'one elevator comes', becomes: 'interface Dispatcher', why: 'A hidden decision: "which one?" Verbs like choose, decide, calculate often become an interface.' },
    { word: 'building', becomes: 'class Building', why: 'Connects the buttons with the elevators.' },
    { word: 'button', becomes: 'a method call', why: 'A button only starts something: `call(floor)` or `goTo(elevator, floor)`.' },
    { word: 'floor', becomes: 'a number', why: 'We only compare floors and count.' },
  ],
  diagram: {
    rows: [
      [
        { id: 'Building', fields: ['floors'], methods: ['call(floor): Elevator', 'goTo(elevator, floor)', 'tick()'], note: 'All buttons end here. It does not know how an elevator moves or how one is chosen.' },
        { id: 'Dispatcher', kind: 'interface', methods: ['choose(elevators, floor)'], note: 'A promise: "give me the elevators and a floor, I choose one".' },
      ],
      [
        { id: 'Elevator', fields: ['floor', 'stops', 'direction'], methods: ['addStop(floor)', 'step()', 'distanceTo(floor)'], note: 'Decides by itself where to go next. `distanceTo` is honest: driving away counts as a long way.' },
        { id: 'NearestElevator', note: 'Asks each elevator for its distance and takes the smallest one.' },
        { id: 'TakeTurns', note: 'A, B, A, B … Simple, but people wait longer.' },
      ],
    ],
    relations: [
      { from: 'Building', to: 'Dispatcher', kind: 'has' },
      { from: 'Building', to: 'Elevator', kind: 'owns', label: 'many' },
      { from: 'NearestElevator', to: 'Dispatcher', kind: 'implements' },
      { from: 'TakeTurns', to: 'Dispatcher', kind: 'implements' },
    ],
  },
  diagramTip: 'Two different questions, two different classes: "where do I go next?" is answered by `Elevator`, "who goes there?" by `Dispatcher`.',
  flow: {
    title: 'Somebody on floor 3 presses the button',
    data: {
      actors: [{ id: 'p', name: 'Person', person: true }, { id: 'b', name: 'Building' }, { id: 'd', name: 'Dispatcher' }, { id: 'a', name: 'Elevator A' }, { id: 'e', name: 'Elevator B' }],
      steps: [
        { from: 'p', to: 'b', text: 'call(3)', explain: 'A is on floor 5 and goes up to 9. B stands on floor 0.' },
        { from: 'b', to: 'd', text: 'choose(elevators, 3)', explain: 'The building does not decide by itself.' },
        { from: 'd', to: 'a', text: 'distanceTo(3)?', explain: 'A is only two floors away, but it is driving in the wrong direction.' },
        { from: 'a', to: 'd', text: '10 floors', kind: 'answer', explain: 'First up to 9 (4 floors), then down to 3 (6 floors).' },
        { from: 'd', to: 'e', text: 'distanceTo(3)?', explain: 'B is empty and waits.' },
        { from: 'e', to: 'd', text: '3 floors', kind: 'answer', explain: 'So B is faster, even though A looks closer.' },
        { from: 'd', to: 'b', text: 'B', kind: 'answer', explain: 'The rule can be swapped here without changing anything else.' },
        { from: 'b', to: 'e', text: 'addStop(3)', explain: 'From now on B drives by itself.' },
        { from: 'b', to: 'e', text: 'step(), step(), step()', explain: 'One floor per tick. At floor 3 the next tick opens the doors.' },
      ],
    },
  },
  states: {
    title: 'The life of one elevator',
    text: 'The box shows elevator A from the demo. Notice: there is no arrow from "moving up" to "moving down". It always stops first.',
    data: {
      colWidth: 200, rowHeight: 115,
      nodes: [
        { id: 'start', label: '', col: -0.7, row: 1, kind: 'start' },
        { id: 'idle', label: 'Idle', col: 0, row: 1, kind: 'state' },
        { id: 'moving-up', label: 'Moving up', col: 1.1, row: 0, kind: 'state' },
        { id: 'moving-down', label: 'Moving down', col: 1.1, row: 2, kind: 'state' },
        { id: 'doors-open', label: 'Doors open', col: 2.2, row: 1, kind: 'state' },
      ],
      edges: [
        { from: 'start', to: 'idle' },
        { from: 'idle', to: 'moving-up', label: 'stop above' },
        { from: 'idle', to: 'moving-down', label: 'stop below' },
        { from: 'moving-up', to: 'doors-open', label: 'arrived', bend: -14 },
        { from: 'doors-open', to: 'moving-up', label: 'stop above', bend: -14 },
        { from: 'moving-down', to: 'doors-open', label: 'arrived', bend: 14 },
        { from: 'doors-open', to: 'moving-down', label: 'stop below', bend: 14 },
        { from: 'doors-open', to: 'idle', label: 'no more stops' },
      ],
    },
  },
  code: [{ title: 'elevator.ts', text: EXAMPLE_CODE['elevator'] }],
  ideas: [
    { name: 'Strategy', where: '`Dispatcher`: change the rule while the building is running. Try it in the demo.', link: { path: '/design-patterns', id: 'strategy' } },
    { name: 'Single Responsibility', where: 'Moving, choosing and pressing buttons are three jobs.', link: { path: '/solid', id: 'S' } },
    { name: 'Tell, do not ask', where: 'The dispatcher asks `distanceTo()`. It does not read stops and direction to calculate it from outside.' },
    { name: 'State', where: 'The state is calculated from the facts (doors, direction), so it can never be wrong.', link: { path: '/design-patterns', id: 'state' } },
  ],
  decisions: [
    { question: 'In which order to stop?', chosen: 'Keep the direction', instead: 'First come, first served', why: 'With calls for 9, 1, 8, 2 the simple order drives 8 + 7 + 6 floors more than needed. Hard disks used the same trick.' },
    { question: 'Who calculates the distance?', chosen: '`Elevator`', instead: '`Dispatcher`', why: 'Only the elevator knows its plans. If these change later, the dispatcher does not notice.' },
    { question: 'How does time pass?', chosen: '`step()` from outside', instead: 'A timer in each elevator', why: 'A test calls `step()` 20 times in a moment. With timers it would have to wait.' },
  ],
  whatIf: [
    { change: 'Separate up and down buttons', answer: 'A call then has a direction, and an elevator should only stop on the way if it goes the same way. `distanceTo(floor, direction)` gets one more input.', touches: 'Elevator, Dispatcher, Building' },
    { change: 'In the morning, wait on the ground floor', answer: 'A new rule: idle elevators get a stop on floor 0.', touches: '1 new class' },
    { change: 'One elevator is broken', answer: 'Give the dispatcher only the working ones.', touches: 'Building, 1 line' },
    { change: 'Weight limit', answer: 'A full elevator does not accept new stops from outside. Add `canTakeMore` and ask it before choosing.', touches: 'Elevator, Dispatcher' },
  ],
  mistakes: [
    'One class `ElevatorSystem` with everything in it: moving, choosing, buttons.',
    'A simple queue of floors, so the elevator passes floor 5 although somebody wants to get out there.',
    'Choosing the closest elevator without looking at its direction.',
  ],
};
