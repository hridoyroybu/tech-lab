/** Small Socket.IO client on Node's built-in WebSocket, so no extra package is needed. */
export class SocketClient {
  private readonly received: { event: string; data: any }[] = [];
  private constructor(private readonly ws: WebSocket) {}

  static open(port: number, auth: Record<string, string>): Promise<SocketClient> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
      const client = new SocketClient(ws);
      ws.onmessage = ({ data }) => {
        const msg = String(data);
        if (msg.startsWith('0')) ws.send('40' + JSON.stringify(auth));
        else if (msg.startsWith('40')) resolve(client);
        else if (msg.startsWith('44')) { ws.close(); reject(new Error(msg.slice(2))); }
        else if (msg === '2') ws.send('3');
        else if (msg.startsWith('42')) {
          const [event, payload] = JSON.parse(msg.slice(2));
          client.received.push({ event, data: payload });
        }
      };
      ws.onerror = () => reject(new Error('socket error'));
    });
  }

  emit(event: string, data: unknown): void { this.ws.send('42' + JSON.stringify([event, data])); }
  close(): void { this.ws.close(); }
  all<T>(event: string): T[] { return this.received.filter(r => r.event === event).map(r => r.data as T); }

  /** Waits for a message that matches; ignores the first `skip` ones. */
  async waitFor<T>(event: string, match: (data: T) => boolean = () => true, skip = 0): Promise<T> {
    for (let i = 0; i < 200; i += 1) {
      const hit = this.all<T>(event).slice(skip).find(match);
      if (hit) return hit;
      await new Promise(r => setTimeout(r, 10));
    }
    throw new Error(`timed out waiting for ${event}`);
  }
}
