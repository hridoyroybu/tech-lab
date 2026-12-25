import { Elevator, Building, NearestElevator, TakeTurns } from './elevator';
import { LruCache } from './lru-cache';
import { FreeMinutes, HourlyPrice, NearestFirst, ParkingLot, SmallestFit, Spot } from './parking-lot';
import { BookingService, Seat, SeatMap } from './seat-booking';
import { EqualSplit, ExactSplit, Expense, Group, PercentSplit } from './split-expenses';
import { CoinBox, VendingMachine } from './vending-machine';

describe('Parking lot', () => {
  const at = (minutes: number) => new Date(minutes * 60_000);
  const spots = () => [new Spot('T1', 0, 'truck'), new Spot('C1', 0, 'car'), new Spot('M1', 1, 'motorcycle')];
  const prices = new HourlyPrice({ motorcycle: 100, car: 200, truck: 500 });

  it('counts every started hour and frees the spot', () => {
    const lot = new ParkingLot(spots(), new NearestFirst(), prices);
    const ticket = lot.enter({ plate: 'A', size: 'car' }, at(0))!;
    expect(ticket.spot.id).toBe('T1');
    expect(lot.leave(ticket.id, at(61))).toBe(400);
    expect(ticket.spot.parked).toBeNull();
    expect(() => lot.leave(ticket.id, at(62))).toThrow('already used');
  });

  it('can keep big spots for big vehicles, only by using another picker', () => {
    const lot = new ParkingLot(spots(), new SmallestFit(), prices);
    expect(lot.enter({ plate: 'A', size: 'car' }, at(0))!.spot.id).toBe('C1');
    expect(lot.enter({ plate: 'B', size: 'truck' }, at(0))!.spot.id).toBe('T1');
    expect(lot.enter({ plate: 'C', size: 'truck' }, at(0))).toBeNull();
    expect(() => lot.enter({ plate: 'A', size: 'car' }, at(1))).toThrow('already inside');
  });

  it('gives free minutes on top of any plan', () => {
    const plan = new FreeMinutes(30, prices);
    expect(plan.price('car', 30)).toBe(0);
    expect(plan.price('car', 31)).toBe(200);
  });
});

describe('Vending machine', () => {
  const machine = (coins: number[] = [], stock = 2) =>
    new VendingMachine([{ code: 'A1', name: 'Water', cents: 140, stock }], new CoinBox(coins));

  it('goes waiting → has-money → waiting and gives change', () => {
    const m = machine([50, 20, 20, 20]);
    expect(m.choose('A1').message).toContain('insert');
    m.insert(200);
    expect(m.stateName).toBe('has-money');
    const result = m.choose('A1');
    expect(result.product?.name).toBe('Water');
    expect(result.coins).toEqual([20, 20, 20]); // 50 + 10 is not possible
    expect(m.stateName).toBe('waiting');
    expect(m.products[0].stock).toBe(1);
  });

  it('keeps the money safe when it cannot give change', () => {
    const m = machine();
    m.insert(200);
    expect(m.choose('A1').message).toContain('No change');
    expect(m.products[0].stock).toBe(2);
    expect(m.cancel().coins).toEqual([200]);
    expect(m.paid).toBe(0);
  });

  it('says what is missing, and refuses coins when out of service', () => {
    const m = machine();
    m.insert(100);
    expect(m.choose('A1').message).toContain('add 40');
    expect(m.setOutOfService(true).coins).toEqual([100]);
    expect(m.insert(50)).toEqual({ message: 'Out of service', coins: [50] });
    m.setOutOfService(false);
    expect(m.stateName).toBe('waiting');
  });
});

describe('LRU cache', () => {
  it('throws out what was not used for the longest time', () => {
    const evicted: string[] = [];
    const cache = new LruCache<string, number>(2, key => evicted.push(key));
    cache.set('a', 1);
    cache.set('b', 2);
    cache.get('a');
    cache.set('c', 3);
    expect(evicted).toEqual(['b']);
    expect(cache.entries()).toEqual([['c', 3], ['a', 1]]);
    cache.set('a', 9);
    expect(cache.entries()).toEqual([['a', 9], ['c', 3]]);
  });

  it('behaves like a simple, slow version during 5,000 random actions', () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const cache = new LruCache<number, number>(5);
    let simple: [number, number][] = [];
    for (let i = 0; i < 5000; i++) {
      const key = random(9);
      const found = simple.find(([k]) => k === key);
      if (random(2)) {
        cache.set(key, i);
        simple = [[key, i] as [number, number], ...simple.filter(([k]) => k !== key)].slice(0, 5);
      } else {
        expect(cache.get(key)).toBe(found?.[1]);
        if (found) simple = [found, ...simple.filter(e => e !== found)];
      }
      expect(cache.entries()).toEqual(simple);
    }
  });
});

describe('Seat booking', () => {
  const setup = (accept = true) => {
    const clock = { time: 0, now() { return this.time; } };
    const gateway = { charge: jest.fn(async () => ({ ok: accept })) };
    const map = new SeatMap(['A1', 'A2', 'A3'].map(id => new Seat(id, 1200)));
    return { clock, gateway, map, service: new BookingService(map, gateway, clock) };
  };
  const statuses = (map: SeatMap, now = 0) => map.seats.map(s => s.status(now));

  it('holds all seats or none', () => {
    const { service, map } = setup();
    expect(service.hold('ana', ['A1', 'A2'])).not.toBeNull();
    expect(service.hold('ben', ['A2', 'A3'])).toBeNull();
    expect(statuses(map)).toEqual(['held', 'held', 'free']);
  });

  it('gives the seats back by itself after five minutes', async () => {
    const { service, clock, gateway } = setup();
    const ana = service.hold('ana', ['A1'])!;
    clock.time = 5 * 60_000;
    const ben = service.hold('ben', ['A1'])!;
    expect(await service.confirm(ana.id)).toEqual({ ok: false, reason: 'hold-expired' });
    expect(gateway.charge).not.toHaveBeenCalled();
    service.cancel(ana.id); // an old hold must not free somebody else's seat
    expect((await service.confirm(ben.id)).ok).toBe(true);
  });

  it('charges once for a double click, and frees the seats when the card is declined', async () => {
    const good = setup();
    const hold = good.service.hold('ana', ['A1', 'A2'])!;
    const results = await Promise.all([good.service.confirm(hold.id), good.service.confirm(hold.id)]);
    expect(results.map(r => r.ok)).toEqual([true, false]);
    expect(good.gateway.charge).toHaveBeenCalledTimes(1);
    expect(good.gateway.charge).toHaveBeenCalledWith('ana', 2400);

    const bad = setup(false);
    expect(await bad.service.confirm(bad.service.hold('ana', ['A1'])!.id)).toEqual({ ok: false, reason: 'card-declined' });
    expect(statuses(bad.map)).toEqual(['free', 'free', 'free']);
  });

  it('nobody can take the seats while the payment is running', async () => {
    const { service, clock, map } = setup();
    const hold = service.hold('ana', ['A1'])!;
    clock.time = 5 * 60_000 - 1;
    const paying = service.confirm(hold.id);
    clock.time = 5 * 60_000 + 1000;
    expect(map.seats[0].status(clock.time)).toBe('held');
    expect((await paying).ok).toBe(true);
  });
});

describe('Split expenses', () => {
  const people = ['Ana', 'Ben', 'Cem'];

  it('never loses a cent', () => {
    expect([...new EqualSplit(people).split(100).values()]).toEqual([34, 33, 33]);
    for (let cents = 1; cents < 400; cents++) {
      const shares = new PercentSplit(new Map([['Ana', 50], ['Ben', 17], ['Cem', 33], ['Dia', 0]])).split(cents);
      expect([...shares.values()].reduce((a, b) => a + b, 0)).toBe(cents);
      expect(shares.get('Dia')).toBe(0);
    }
  });

  it('checks the input of each rule', () => {
    expect(() => new PercentSplit(new Map([['Ana', 90]]))).toThrow('100');
    expect(() => new Expense('x', 'Ana', 500, new ExactSplit(new Map([['Ana', 400]])))).toThrow('500');
    expect(() => new Group(['Ana']).add(new Expense('x', 'Ana', 500, new EqualSplit(people)))).toThrow('Ben is not');
  });

  it('settles everything with few payments', () => {
    const group = new Group(people);
    group.add(new Expense('Hotel', 'Ana', 30000, new EqualSplit(people)));
    group.add(new Expense('Dinner', 'Ben', 6000, new EqualSplit(people)));
    expect([...group.balances().values()]).toEqual([18000, -6000, -12000]);
    expect(group.settleUp()).toEqual([
      { from: 'Cem', to: 'Ana', cents: 12000 },
      { from: 'Ben', to: 'Ana', cents: 6000 },
    ]);
  });
});

describe('Elevator', () => {
  const run = (building: Building, ticks: number) => { for (let i = 0; i < ticks; i++) building.tick(); };

  it('collects stops on its way before it turns around', () => {
    const car = new Elevator('A', 3);
    const building = new Building(10, [car], new NearestElevator());
    building.goTo(car, 6);
    building.tick();
    building.goTo(car, 1);
    building.goTo(car, 5);
    const doors: number[] = [];
    for (let i = 0; i < 20; i++) {
      building.tick();
      if (car.state === 'doors-open') doors.push(car.floor);
    }
    expect(doors).toEqual([5, 6, 1]);
    expect(car.state).toBe('idle');
  });

  it('knows that an elevator driving away is further than it looks', () => {
    const away = new Elevator('A', 4);
    const far = new Elevator('B', 0);
    const building = new Building(10, [away, far], new NearestElevator());
    building.goTo(away, 9);
    building.tick(); // A: floor 5, going up
    expect(away.distanceTo(3)).toBe(4 + 6);
    expect(building.call(3)).toBe(far);
    expect(building.call(3)).toBe(far); // pressing twice changes nothing
  });

  it('takes turns when told to, and always arrives', () => {
    const cars = [new Elevator('A'), new Elevator('B')];
    const building = new Building(6, cars, new TakeTurns());
    expect([1, 2, 3].map(f => building.call(f).name)).toEqual(['A', 'B', 'A']);
    run(building, 12);
    expect(cars.every(c => c.plannedStops.length === 0 && c.state === 'idle')).toBe(true);
    expect(() => building.call(6)).toThrow('no floor');
  });
});
