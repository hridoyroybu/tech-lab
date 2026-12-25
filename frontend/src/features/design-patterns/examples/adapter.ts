// What our shop wants to say.
export interface PaymentGateway {
  pay(cents: number): { ok: boolean; message: string };
}

// A library we bought. We cannot change it, and it speaks another language:
// euros as text, and a number as the answer.
export class OldBankLibrary {
  SEND_MONEY(amount: string, currency: string): number {
    if (currency !== 'EUR') return 12;
    return Number(amount) > 100 ? 51 : 0;
  }
}

// The translator between both.
export class OldBankAdapter implements PaymentGateway {
  private static readonly MEANING: Record<number, string> = { 0: 'Paid', 12: 'Wrong currency', 51: 'Not enough money' };

  constructor(private readonly bank: OldBankLibrary) {}

  pay(cents: number) {
    const code = this.bank.SEND_MONEY((cents / 100).toFixed(2), 'EUR');
    return { ok: code === 0, message: OldBankAdapter.MEANING[code] ?? `Unknown answer ${code}` };
  }
}
