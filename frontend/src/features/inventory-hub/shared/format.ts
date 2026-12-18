const whole = new Intl.NumberFormat('en-US');
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** Number and date texts used by all tabs. */
export const format = {
  num: (n: number): string => whole.format(n),
  /** Short for big amounts: $1.2M, $45.3K, $980. */
  money: (n: number): string =>
    Math.abs(n) >= 1_000_000 ? `$${(n / 1_000_000).toFixed(1)}M` : Math.abs(n) >= 10_000 ? `$${(n / 1000).toFixed(1)}K` : dollars.format(n),
  exact: (n: number): string => cents.format(n),
  day: (iso: string): string => new Date(`${iso}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
  time: (iso: string): string => new Date(iso).toLocaleTimeString(),
  when: (iso: string): string => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
};
