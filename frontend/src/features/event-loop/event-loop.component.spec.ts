import { format } from 'node:util';
import { EventLoopComponent } from './event-loop.component';

describe('EventLoopComponent', () => {
  const lab = new EventLoopComponent();

  for (const example of lab.examples) {
    it(`${example.title}: the page shows the same output as really running the code`, async () => {
      const output: string[] = [];
      const run = new Function('console', 'fakeApi', example.codeLines.join('\n'));

      run({ log: (...args: unknown[]) => output.push(format(...args)) }, async () => ({ id: 1 }));
      await new Promise(resolve => setTimeout(resolve, 20));

      expect(example.steps.at(-1)!.consoleLog).toEqual(output);
    });
  }

  it('steps forward and back, but never past the ends', () => {
    lab.selectExample(lab.examples[0].id);
    lab.prev();
    expect(lab.stepIndex).toBe(0);
    for (let i = 0; i < 50; i++) lab.next();
    expect(lab.stepIndex).toBe(lab.totalSteps - 1);
  });

  it('plays by itself and stops at the end', () => {
    jest.useFakeTimers();
    lab.reset();
    lab.togglePlay();
    jest.advanceTimersByTime(120_000);
    expect([lab.stepIndex, lab.isPlaying, jest.getTimerCount()]).toEqual([lab.totalSteps - 1, false, 0]);
    jest.useRealTimers();
  });
});
