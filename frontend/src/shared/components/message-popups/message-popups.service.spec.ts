import { MessagePopupsService, toPopupText } from './message-popups.service';

describe('toPopupText', () => {
  it('uses the notification title and body', () => {
    expect(toPopupText({ notification: { title: 'Hi', body: 'Order shipped' } }))
      .toEqual({ title: 'Hi', body: 'Order shipped' });
  });

  it('falls back to data fields, then to a default title', () => {
    expect(toPopupText({ data: { title: 'From data', body: 'x' } })).toEqual({ title: 'From data', body: 'x' });
    expect(toPopupText({})).toEqual({ title: 'New message', body: '' });
  });
});

describe('MessagePopupsService', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('keeps a popup on screen until the user closes it', () => {
    const svc = new MessagePopupsService();
    svc.show({ title: 'Hello', body: '' });

    jest.advanceTimersByTime(60 * 60 * 1000); // an hour later
    expect(svc.popups().map(p => p.title)).toEqual(['Hello']);

    svc.dismiss(svc.popups()[0].id);
    expect(svc.popups()).toEqual([]);
  });

  it('closes one popup when asked and keeps the others', () => {
    const svc = new MessagePopupsService();
    svc.show({ title: 'A', body: '' });
    svc.show({ title: 'B', body: '' });
    svc.dismiss(svc.popups()[0].id);
    expect(svc.popups().map(p => p.title)).toEqual(['B']);
  });

  it('never drops a message the user has not closed', () => {
    const svc = new MessagePopupsService();
    for (const t of ['1', '2', '3', '4', '5']) svc.show({ title: t, body: '' });
    expect(svc.popups().map(p => p.title)).toEqual(['1', '2', '3', '4', '5']);
  });
});
