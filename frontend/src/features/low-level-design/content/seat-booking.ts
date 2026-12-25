import { EXAMPLE_CODE } from './example-code.generated';
import type { LldExample } from './types';

const SQL_VERSION = `-- The same rule, but for many servers and one database.
-- $1 = hold id, $2 = show id, $3 = the wanted seats, e.g. {A1,A2}
BEGIN;

UPDATE seats
SET    held_by = $1, held_until = now() + interval '5 minutes'
WHERE  show_id = $2
AND    seat_no = ANY($3)
AND    booking_id IS NULL
AND    (held_by IS NULL OR held_until < now())
RETURNING seat_no;

-- Wanted 2 seats, got 2 rows?  COMMIT;
-- Got fewer rows?              ROLLBACK;   (all or nothing)`;

export const SEAT_BOOKING: LldExample = {
  id: 'seat-booking', icon: '🎬', title: 'Cinema seat booking', level: 'Harder',
  trains: 'Two people wanting the same thing at the same moment',
  problem: 'People choose seats for a movie and pay online. While somebody is paying, nobody else may take these seats. If they walk away, the seats must become free again.',
  questions: [
    { ask: 'What if two people want the same seat?', answer: 'The first one gets it, the other sees "already taken".', why: 'The most important question here. A booking system that sells a seat twice is worthless.' },
    { ask: 'How long may somebody think about it?', answer: 'Five minutes.', why: 'So there is a third status between free and booked: **held**, with an end time.' },
    { ask: 'Four friends, but only three seats are left?', answer: 'Then they get none.', why: 'All or nothing. Nobody wants to sit alone.' },
    { ask: 'What if the card is declined?', answer: 'The seats become free at once.', why: 'Every step that can fail needs a way back.' },
  ],
  rules: ['A seat is never sold twice.', 'A hold ends by itself after five minutes.', 'All chosen seats, or none.', 'A double click never pays twice.'],
  notNow: ['Prices for children and students', 'Returning tickets', 'Suggesting the best seats'],
  words: [
    { word: 'seat', becomes: 'class Seat', why: 'It decides by itself if it can be taken: free, held or booked.' },
    { word: 'seats of a show', becomes: 'class SeatMap', why: 'The rule "all or nothing" is about several seats, so no single seat can guard it.' },
    { word: 'choosing, not paid yet', becomes: 'interface Hold', why: 'Who, which seats, until when.' },
    { word: 'paid ticket', becomes: 'interface Booking', why: 'The final result. Never changes again.' },
    { word: 'pay', becomes: 'interface PaymentGateway', why: 'The bank is outside of our system. In a test, a fake one answers.' },
    { word: 'five minutes', becomes: 'interface Clock', why: 'Time is also something from outside. The demo below jumps forward with it.' },
  ],
  diagram: {
    rows: [
      [
        { id: 'PaymentGateway', kind: 'interface', methods: ['charge(user, cents)'], note: 'The bank. Slow and sometimes says no.' },
        { id: 'BookingService', fields: ['holds'], methods: ['hold(user, seats): Hold', 'confirm(holdId): Booking', 'cancel(holdId)'], note: 'Knows the order of the steps: hold, pay, book. And the way back if a step fails.' },
        { id: 'Clock', kind: 'interface', methods: ['now(): number'], note: 'Gives the time. A test can set it to any moment.' },
      ],
      [
        { id: 'Hold', kind: 'interface', fields: ['userId, seatIds', 'until'], note: 'A promise with an end: "these seats are yours until 20:05".' },
        { id: 'SeatMap', methods: ['tryHold(seats): boolean'], note: 'Guards the rule "all or nothing".' },
        { id: 'Booking', kind: 'interface', fields: ['userId, seatIds', 'cents'], note: 'Paid and final.' },
      ],
      [{ id: 'Seat', fields: ['heldBy, heldUntil', 'bookingId'], methods: ['status(now)', 'hold(id, until)', 'book(id)', 'release()'], note: 'An old hold simply stops counting, because `status()` compares the time. No cleaning job is needed.' }],
    ],
    relations: [
      { from: 'BookingService', to: 'PaymentGateway', kind: 'has' },
      { from: 'BookingService', to: 'Clock', kind: 'has' },
      { from: 'BookingService', to: 'SeatMap', kind: 'has' },
      { from: 'BookingService', to: 'Hold', kind: 'owns', label: 'many' },
      { from: 'BookingService', to: 'Booking', kind: 'uses', label: 'creates' },
      { from: 'SeatMap', to: 'Seat', kind: 'owns', label: 'many' },
    ],
  },
  diagramTip: 'The two interfaces at the top are the outside world: the bank and the clock. Everything else runs without internet and without waiting.',
  flow: {
    title: 'Ana and Ben both want seat A1',
    data: {
      actors: [{ id: 'a', name: 'Ana', person: true }, { id: 'b', name: 'Ben', person: true }, { id: 's', name: 'BookingService' }, { id: 'm', name: 'SeatMap' }, { id: 'p', name: 'PaymentGateway' }],
      steps: [
        { from: 'a', to: 's', text: 'hold(A1, A2)', explain: 'Ana is a moment faster than Ben.' },
        { from: 's', to: 'm', text: 'tryHold(A1, A2)', explain: 'Check **and** hold happen together, in one step. Nobody can get in between.' },
        { from: 's', to: 'a', text: 'yours until 20:05', kind: 'answer', explain: 'Ana now has five minutes to pay.' },
        { from: 'b', to: 's', text: 'hold(A1)', explain: 'Ben still sees A1 as free on his screen, because his page is a few seconds old.' },
        { from: 's', to: 'm', text: 'tryHold(A1)', explain: 'What Ben sees does not count. The server checks again.' },
        { from: 's', to: 'b', text: 'already taken', kind: 'answer', explain: 'Ben gets a clear answer **before** he types his card number.' },
        { from: 'a', to: 's', text: 'confirm(hold)', explain: 'Ana pays. The service first checks that the hold is still hers.' },
        { from: 's', to: 's', text: 'remove the hold, extend the seats', explain: 'Now a double click finds no hold. And the seats stay safe while the bank needs time.' },
        { from: 's', to: 'p', text: 'charge(ana, 24.00)', explain: 'Only now does money move.' },
        { from: 'p', to: 's', text: 'ok', kind: 'answer', explain: 'If the bank says no, the seats are released and Ben can try again.' },
        { from: 's', to: 'a', text: 'booked', kind: 'answer', explain: 'Both seats change from "held" to "booked". This is final.' },
      ],
      frames: [{ label: 'race: who is first?', first: 1, last: 6 }, { label: 'payment', first: 7, last: 11 }],
    },
  },
  states: {
    title: 'The life of one seat',
    text: 'The arrow "time is over" needs nobody to press anything. The seat compares the time whenever somebody asks.',
    data: {
      colWidth: 300, rowHeight: 110,
      nodes: [
        { id: 'start', label: '', col: -0.4, row: 0, kind: 'start' },
        { id: 'free', label: 'Free', col: 0, row: 0, kind: 'state' },
        { id: 'held', label: 'Held', col: 1, row: 0, kind: 'state' },
        { id: 'booked', label: 'Booked', col: 1.65, row: 0, kind: 'end' },
      ],
      edges: [
        { from: 'start', to: 'free' },
        { from: 'free', to: 'held', label: 'hold', bend: -20 },
        { from: 'held', to: 'free', label: 'time over, cancelled, declined', bend: -20 },
        { from: 'held', to: 'booked', label: 'paid' },
      ],
    },
  },
  code: [
    { title: 'seat-booking.ts', text: EXAMPLE_CODE['seat-booking'] },
    { title: 'The same rule in PostgreSQL', text: SQL_VERSION, note: 'In one program, one step at a time is enough. With several servers, the **database** must be the referee. The check and the change are one single `UPDATE`, so two people can never both pass the check.' },
  ],
  ideas: [
    { name: 'Dependency Inversion', where: 'The service knows `PaymentGateway` and `Clock`, not a real bank.', link: { path: '/solid', id: 'D' } },
    { name: 'State', where: 'Three statuses in one small method. Classes per state would be too much here.', link: { path: '/design-patterns', id: 'state' } },
    { name: 'Facade', where: '`BookingService` is the one door in front of seats, holds and the bank.', link: { path: '/design-patterns', id: 'facade' } },
    { name: 'KISS', where: 'No timer that cleans up old holds. The time is compared when somebody asks.', link: { path: '/solid', id: 'KISS' } },
  ],
  decisions: [
    { question: 'How do held seats become free again?', chosen: 'Compare the time when asked', instead: 'A job that runs every minute', why: 'A job can crash or run late. A comparison is always right.' },
    { question: 'Book first or pay first?', chosen: 'Hold → pay → book', instead: 'Pay → book', why: 'Paying first can end with money taken and no seat. A hold avoids that.' },
    { question: 'Who checks "all or nothing"?', chosen: '`SeatMap`', instead: 'Each `Seat`', why: 'A seat knows only itself. A rule about a group belongs to the class that owns the group.' },
  ],
  whatIf: [
    { change: 'Ten servers instead of one', answer: 'Move `tryHold` into the database (second code tab). The rest of the design stays the same.', touches: 'SeatMap' },
    { change: 'The bank does not answer', answer: 'Then nobody knows if the money was taken. Do **not** release the seats and do not charge again. Save "payment unknown" and ask the bank later. Scale Hub does exactly this.', touches: 'BookingService, 1 new status' },
    { change: 'Show other people\'s choices live', answer: 'Announce "seat changed" and send it over a WebSocket (Observer).', touches: '1 new class' },
    { change: 'Ana buys a third seat later', answer: 'That is simply a second booking. Do not make the first one changeable.', touches: 'Nothing' },
  ],
  mistakes: [
    'Reading the status, showing it, and later writing without checking again. This is called **check-then-act** and sells seats twice.',
    'Trusting the status on the customer\'s screen.',
    'Calling the bank while the database rows are locked. If the bank needs 10 seconds, everybody waits 10 seconds.',
  ],
};
