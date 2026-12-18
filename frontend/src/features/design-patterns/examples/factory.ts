export interface Notifier { send(text: string): string }

class EmailNotifier implements Notifier {
  constructor(private address: string) {}
  send(text: string) { return `E-mail to ${this.address}: ${text}`; }
}
class SmsNotifier implements Notifier {
  constructor(private phone: string) {}
  send(text: string) { return `SMS to ${this.phone}: ${text.slice(0, 160)}`; }
}
class NoNotifier implements Notifier {
  send() { return 'Nothing sent: the user switched messages off'; }
}

export interface User { name: string; wants: 'email' | 'sms' | 'nothing'; email: string; phone: string }

// The only place that knows the classes and the rule.
export function notifierFor(user: User): Notifier {
  switch (user.wants) {
    case 'email': return new EmailNotifier(user.email);
    case 'sms': return new SmsNotifier(user.phone);
    case 'nothing': return new NoNotifier();
  }
}

// Everybody else:
export const welcome = (user: User) => notifierFor(user).send(`Welcome, ${user.name}!`);
