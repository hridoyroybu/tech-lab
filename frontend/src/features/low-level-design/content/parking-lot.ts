import { EXAMPLE_CODE } from './example-code.generated';
import type { LldExample } from './types';

export const PARKING_LOT: LldExample = {
  id: 'parking-lot', icon: '🅿️', title: 'Parking lot', level: 'Warm-up',
  trains: 'Finding the classes, and giving each rule one home',
  problem: 'A parking garage has several floors. Motorcycles, cars and trucks drive in, get a ticket and a spot, and pay when they leave. Design the classes.',
  questions: [
    { ask: 'Can a small vehicle use a big spot?', answer: 'Yes, but not the other way around.', why: 'This becomes the rule inside `Spot.fits()`.' },
    { ask: 'How is the price calculated?', answer: 'Per started hour, different for each size. It will change often.', why: '"Will change often" is a hint: put it behind an interface.' },
    { ask: 'What happens when it is full?', answer: 'The driver is turned away.', why: 'Full is normal, so `enter()` returns null instead of throwing an error.' },
    { ask: 'How many gates?', answer: 'One for now.', why: 'One gate means no two cars at the same moment. You will come back to this in "What if".' },
  ],
  rules: ['A vehicle gets one spot that is big enough.', 'A spot holds one vehicle at a time.', 'A ticket works once.', 'The price depends on size and time.'],
  notNow: ['Payment by card', 'Reserving a spot in advance', 'Electric charging'],
  words: [
    { word: 'spot', becomes: 'class Spot', why: 'It has something to remember (who is parked) and a rule (does it fit?).' },
    { word: 'vehicle', becomes: 'interface Vehicle', why: 'Only data: a plate and a size. No own behaviour, so no class `Car extends Vehicle`.' },
    { word: 'ticket', becomes: 'interface Ticket', why: 'A note: who, where, since when.' },
    { word: 'floor', becomes: 'a number on Spot', why: 'A floor does nothing by itself. It can become a class later, when it has a job.' },
    { word: 'price', becomes: 'interface PricePlan', why: 'There will be many versions of it: weekend, free first minutes, members.' },
    { word: 'garage', becomes: 'class ParkingLot', why: 'The front desk: drivers talk only to this one.' },
  ],
  diagram: {
    rows: [
      [
        { id: 'SpotPicker', kind: 'interface', methods: ['pick(spots, vehicle): Spot'], note: 'A promise: "give me a list and a vehicle, I choose a spot". `ParkingLot` does not know how.' },
        { id: 'ParkingLot', fields: ['tickets'], methods: ['enter(vehicle, now): Ticket', 'leave(ticketId, now): cents'], note: 'The front desk. It puts the steps in order but holds no pricing rule and no choosing rule.' },
        { id: 'PricePlan', kind: 'interface', methods: ['price(size, minutes): cents'], note: 'A promise: "tell me size and time, I tell you the price".' },
      ],
      [
        { id: 'NearestFirst', note: 'Takes the first free spot in the list.' },
        { id: 'SmallestFit', note: 'Keeps big spots free for trucks.' },
        { id: 'Ticket', kind: 'interface', fields: ['id', 'enteredAt'], note: 'Connects a vehicle with a spot and a start time.' },
        { id: 'HourlyPrice', note: 'Every started hour counts.' },
        { id: 'FreeMinutes', note: 'Wraps another plan: first X minutes free, then it asks the plan inside.' },
      ],
      [
        { id: 'Vehicle', kind: 'interface', fields: ['plate', 'size'], note: 'Just data.' },
        { id: 'Spot', fields: ['id, floor, size', 'parked'], methods: ['fits(vehicle): boolean', 'park(vehicle)', 'release()'], note: 'Guards its own rule: nobody can park a truck on a motorcycle spot, because `park()` checks it.' },
      ],
    ],
    relations: [
      { from: 'ParkingLot', to: 'SpotPicker', kind: 'has' },
      { from: 'ParkingLot', to: 'PricePlan', kind: 'has' },
      { from: 'NearestFirst', to: 'SpotPicker', kind: 'implements' },
      { from: 'SmallestFit', to: 'SpotPicker', kind: 'implements' },
      { from: 'HourlyPrice', to: 'PricePlan', kind: 'implements' },
      { from: 'FreeMinutes', to: 'PricePlan', kind: 'implements' },
      { from: 'FreeMinutes', to: 'PricePlan', kind: 'has', label: 'plan inside' },
      { from: 'ParkingLot', to: 'Ticket', kind: 'owns', label: 'many' },
      { from: 'Ticket', to: 'Vehicle', kind: 'has', label: '1' },
      { from: 'Ticket', to: 'Spot', kind: 'has', label: '1' },
    ],
  },
  diagramTip: 'Look at the two interfaces at the top. Everything that will change often hangs below them, outside of `ParkingLot`.',
  flow: {
    title: 'A car drives in and out',
    data: {
      actors: [{ id: 'd', name: 'Driver', person: true }, { id: 'lot', name: 'ParkingLot' }, { id: 'p', name: 'SpotPicker' }, { id: 's', name: 'Spot' }, { id: 'price', name: 'PricePlan' }],
      steps: [
        { from: 'd', to: 'lot', text: 'enter(car, 10:00)', explain: 'The driver talks only to the front desk.' },
        { from: 'lot', to: 'p', text: 'pick(spots, car)', explain: 'The lot does not choose. It asks whoever was plugged in as `SpotPicker`.' },
        { from: 'p', to: 's', text: 'fits(car)?', explain: 'The picker asks each spot. Only the spot knows its size and if it is empty.' },
        { from: 'p', to: 'lot', text: 'spot C1', kind: 'answer', explain: 'The picker answers with one spot, or with nothing when the garage is full.' },
        { from: 'lot', to: 's', text: 'park(car)', explain: 'The spot checks again before it accepts the car. The rule cannot be skipped.' },
        { from: 'lot', to: 'd', text: 'ticket T1', kind: 'answer', explain: 'The ticket remembers the start time, 10:00.' },
        { from: 'd', to: 'lot', text: 'leave(T1, 11:05)', explain: 'Later, the driver comes back with the ticket.' },
        { from: 'lot', to: 's', text: 'release()', explain: 'The spot is free for the next one.' },
        { from: 'lot', to: 'price', text: 'price(car, 65 min)', explain: 'The lot does not know any price. It asks the plan.' },
        { from: 'price', to: 'lot', text: '400 cents', kind: 'answer', explain: '65 minutes = 2 started hours × 200 cents.' },
        { from: 'lot', to: 'd', text: 'please pay 4.00', kind: 'answer', explain: 'Done. The ticket is deleted, so it cannot be used twice.' },
      ],
    },
  },
  code: [{ title: 'parking-lot.ts', text: EXAMPLE_CODE['parking-lot'] }],
  ideas: [
    { name: 'Strategy', where: '`SpotPicker` and `PricePlan`: swap the rule without touching the lot.', link: { path: '/design-patterns', id: 'strategy' } },
    { name: 'Decorator', where: '`FreeMinutes` wraps any other plan and adds one rule.', link: { path: '/design-patterns', id: 'decorator' } },
    { name: 'Single Responsibility', where: 'Fitting, choosing, pricing and ticketing live in four places.', link: { path: '/solid', id: 'S' } },
    { name: 'YAGNI', where: 'No `Floor` class and no `Car extends Vehicle`: nothing needs them yet.', link: { path: '/solid', id: 'YAGNI' } },
  ],
  decisions: [
    { question: 'Where does "does it fit?" live?', chosen: 'In `Spot`', instead: 'In `ParkingLot`', why: 'The spot has the data for the answer. Then every caller gets the same check.' },
    { question: 'How to describe car, truck, motorcycle?', chosen: 'One `size` field', instead: 'Three subclasses', why: 'The three behave the same; only the size differs. Subclasses are for different behaviour.' },
    { question: 'Where does the time come from?', chosen: 'Passed in as `now`', instead: '`new Date()` inside', why: 'A test can jump two hours ahead without waiting.' },
  ],
  whatIf: [
    { change: 'Weekends get a flat price', answer: 'Write `WeekendPrice implements PricePlan` and plug it in.', touches: '1 new class, 0 edits' },
    { change: 'Trucks may use two car spots', answer: 'A ticket then needs a list of spots, and the picker returns a list. This is a real change of a rule, so edits are expected.', touches: 'Ticket, SpotPicker, ParkingLot' },
    { change: 'There are three gates', answer: 'Two gates could pick the same spot at once. With a database: `UPDATE spots SET plate = $1 WHERE id = $2 AND plate IS NULL`. If 0 rows changed, somebody was faster: pick again.', touches: 'Only how a spot is saved' },
    { change: 'Show free spots on a board', answer: 'Count spots where `parked` is null. When drivers should see changes live, let the lot announce "spot changed" (Observer).', touches: '1 new class' },
  ],
  mistakes: [
    'Starting with `abstract class Vehicle` and five subclasses that all do the same.',
    'One big `ParkingLot` with `if (type === "truck")` everywhere.',
    'Drawing payment, reservation and number-plate cameras before the basic case works.',
  ],
};
