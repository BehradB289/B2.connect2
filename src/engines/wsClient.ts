export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export class ClassroomSocket {
  private ws: WebSocket | null = null;
  private token = '';
  private fingerprint = '';
  private closedByUser = false;
  private retryCount = 0;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private queue: string[] = [];

  private onMessage: (msg: Record<string, unknown>) => void;
  private onStatus: (status: ConnectionStatus) => void;
  private onPing: (ms: number) => void;

  constructor(callbacks: {
    onMessage: (msg: Record<string, unknown>) => void;
    onStatus: (status: ConnectionStatus) => void;
    onPing: (ms: number) => void;
  }) {
    this.onMessage = callbacks.onMessage;
    this.onStatus = callbacks.onStatus;
    this.onPing = callbacks.onPing;
  }

  connect(token: string, fingerprint: string): void {
    this.token = token;
    this.fingerprint = fingerprint;
    this.closedByUser = false;
    this.openSocket();
  }

  private openSocket(): void {
    if (this.closedByUser) return;
    this.onStatus(this.retryCount > 0 ? 'reconnecting' : 'connecting');

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.retryCount = 0;
      this.onStatus('connected');
      ws.send(JSON.stringify({ type: 'auth', token: this.token, fingerprint: this.fingerprint }));
      ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));

      // Flush queued messages
      while (this.queue.length > 0 && ws.readyState === WebSocket.OPEN) {
        ws.send(this.queue.shift()!);
      }

      this.startPingLoop();
    };

    ws.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(String(evt.data)) as Record<string, unknown>;
        if (parsed.type === 'pong' && typeof parsed.ts === 'number') {
          this.onPing(Math.max(1, Date.now() - parsed.ts));
          return;
        }
        this.onMessage(parsed);
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onclose = () => {
      this.stopPingLoop();
      if (this.closedByUser) {
        this.onStatus('disconnected');
        return;
      }
      this.onStatus('reconnecting');
      const delay = Math.min(8000, 900 * Math.pow(1.6, this.retryCount));
      this.retryCount += 1;
      this.reconnectTimer = window.setTimeout(() => this.openSocket(), delay);
    };

    ws.onerror = () => {
      // onclose handles reconnect
    };
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.pingTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
      }
    }, 6000);
  }

  private stopPingLoop(): void {
    if (this.pingTimer) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  send(payload: Record<string, unknown>): void {
    const serialized = JSON.stringify(payload);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(serialized);
    } else if (!this.closedByUser && this.queue.length < 40) {
      this.queue.push(serialized);
    }
  }

  disconnect(): void {
    this.closedByUser = true;
    this.stopPingLoop();
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }
}
