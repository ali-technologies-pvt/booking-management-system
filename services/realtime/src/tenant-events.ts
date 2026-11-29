import { DurableObject } from 'cloudflare:workers';
import type { LiveEvent, RealtimeEnv } from './types';

/**
 * One TenantEventsDO per tenant. Dashboards and booking pages keep a WebSocket open to it
 * and receive live calendar changes. Uses WebSocket hibernation, so idle connections cost
 * nothing.
 *
 * The API worker checks who is connecting before forwarding the upgrade request here.
 */
export class TenantEventsDO extends DurableObject<RealtimeEnv> {
  constructor(ctx: DurableObjectState, env: RealtimeEnv) {
    super(ctx, env);
    // Answers keep-alive pings without waking the object, so idle screens stay cheap.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected a WebSocket upgrade', { status: 426 });
    }
    const audience =
      new URL(request.url).searchParams.get('audience') === 'staff' ? 'staff' : 'public';
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server, [audience]);
    return new Response(null, { status: 101, webSocket: client });
  }

  /**
   * Sends an event to every connected screen. Staff screens get the full event. Public booking
   * pages only learn that a person's free times changed, never which booking or client.
   */
  async broadcast(event: LiveEvent): Promise<number> {
    const message = JSON.stringify(event);
    const publicMessage = JSON.stringify(
      event.type === 'slot.held' || event.type === 'slot.released'
        ? event
        : event.type === 'appointment.created'
          ? { type: 'slot.held', staffId: event.staffId, startsAt: event.startsAt }
          : // A cancelled, moved or finished booking, or new hours: times may have opened up.
            { type: 'slots.changed', staffId: event.staffId },
    );

    let delivered = 0;
    for (const socket of this.ctx.getWebSockets()) {
      const isStaff = this.ctx.getTags(socket).includes('staff');
      try {
        socket.send(isStaff ? message : publicMessage);
        delivered += 1;
      } catch {
        // The socket closed between listing and sending; the runtime cleans it up.
      }
    }
    return delivered;
  }

  override async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (message === 'ping') socket.send('pong');
  }

  override async webSocketClose(socket: WebSocket, code: number): Promise<void> {
    socket.close(code, 'closing');
  }
}
