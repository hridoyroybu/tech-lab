import { HashingComponent } from './hashing.component';

describe('HashingComponent', () => {
  let lab: HashingComponent;
  beforeEach(async () => { lab = new HashingComponent(); await lab.ngOnInit(); });

  it('gives the official answers for "abc"', async () => {
    lab.inputText = 'abc';
    await lab.onTextInput();

    const value = (algo: string) => lab.algorithms.find(a => a.algo === algo)!.value;
    expect(value('SHA-1')).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
    expect(value('SHA-256')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    for (const a of lab.algorithms) expect([a.algo, a.value.length]).toEqual([a.algo, a.hexLen]);
  });

  it('one changed letter changes about half of the bits', () => {
    expect(lab.avBitPercent).toBeGreaterThan(35);
    expect(lab.avBitPercent).toBeLessThan(65);
    expect(lab.avTotalBits).toBe(256);
  });

  it('the same text gives no difference at all', async () => {
    lab.avalanche2 = lab.avalanche1;
    await lab.onAvalancheInput();
    expect([lab.avBitDiffCount, lab.avDiff.some(c => c.different)]).toEqual([0, false]);
  });

  it('a signature changes with the secret and with every part of the request', async () => {
    const signatures = new Set([lab.hmacSignature]);
    for (const change of [{ hmacSecret: 'other' }, { hmacMethod: 'GET' }, { hmacPath: '/prod/other' }]) {
      Object.assign(lab, change);
      await lab.onHmacInput();
      signatures.add(lab.hmacSignature);
    }
    expect(signatures.size).toBe(4);
  });
});
