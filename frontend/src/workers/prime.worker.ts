/// <reference lib="webworker" />

function countPrimes(limit: number): number {
  const composite = new Uint8Array(limit + 1);
  for (let i = 2; i * i <= limit; i++) {
    if (!composite[i]) {
      for (let j = i * i; j <= limit; j += i) composite[j] = 1;
    }
  }
  let count = 0;
  for (let i = 2; i <= limit; i++) { if (!composite[i]) count++; }
  return count;
}

addEventListener('message', ({ data }: MessageEvent<{ limit: number }>) => {
  const start = performance.now();
  const count = countPrimes(data.limit);
  const durationMs = performance.now() - start;
  postMessage({ count, durationMs, limit: data.limit });
});
