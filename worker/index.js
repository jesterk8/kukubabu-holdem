// Kukubabu Hold'em relay. The game itself runs in the host's browser.
// This only passes messages between the host and the other players at one table.
export class Room {
  constructor(state) { this.state = state; }

  async fetch(req) {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected a websocket', { status: 426 });
    const url = new URL(req.url);
    const role = url.searchParams.get('role') === 'host' ? 'host' : 'client';
    const cid = (url.searchParams.get('cid') || '').replace(/[^\w-]/g, '').slice(0, 40);
    const key = (url.searchParams.get('key') || '').slice(0, 64);
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    if (role === 'host') {
      const owner = await this.state.storage.get('key');
      if (!owner) await this.state.storage.put('key', key);
      else if (owner !== key) {
        this.state.acceptWebSocket(server, ['reject']);
        server.close(4003, 'This table belongs to someone else');
        return new Response(null, { status: 101, webSocket: client });
      }
      this.state.acceptWebSocket(server, ['host']);
      for (const ws of this.state.getWebSockets('host')) if (ws !== server) try { ws.close(4000, 'Replaced'); } catch (e) {}
      server.send(JSON.stringify({ t: '_hostok' }));
      for (const ws of this.state.getWebSockets()) {
        const tags = this.state.getTags(ws);
        if (ws !== server && tags[0] && tags[0].startsWith('c:')) try { ws.send(JSON.stringify({ t: '_hostup' })); } catch (e) {}
      }
    } else {
      if (!cid) return new Response('Missing player id', { status: 400 });
      this.state.acceptWebSocket(server, ['c:' + cid]);
      server.send(JSON.stringify({ t: '_hello', host: this.state.getWebSockets('host').length > 0 }));
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, data) {
    if (typeof data !== 'string' || data.length > 200000) return;
    const tag = this.state.getTags(ws)[0];
    let m; try { m = JSON.parse(data); } catch (e) { return; }
    if (tag === 'host') {
      if (!m || typeof m.to !== 'string') return;
      const out = JSON.stringify(m.msg);
      for (const t of this.state.getWebSockets('c:' + m.to)) try { t.send(out); } catch (e) {}
    } else if (tag && tag.startsWith('c:')) {
      if (m && m.t === 'ping') return;
      const out = JSON.stringify({ from: tag.slice(2), msg: m });
      for (const h of this.state.getWebSockets('host')) try { h.send(out); } catch (e) {}
    }
  }

  webSocketClose(ws) { this.gone(ws); }
  webSocketError(ws) { this.gone(ws); }

  gone(ws) {
    const tag = this.state.getTags(ws)[0];
    if (tag === 'host') {
      if (this.state.getWebSockets('host').some(h => h !== ws)) return;
      for (const c of this.state.getWebSockets()) if (c !== ws) try { c.send(JSON.stringify({ t: '_hostgone' })); } catch (e) {}
    } else if (tag && tag.startsWith('c:')) {
      if (this.state.getWebSockets(tag).some(x => x !== ws)) return;
      const out = JSON.stringify({ from: tag.slice(2), leave: true });
      for (const h of this.state.getWebSockets('host')) try { h.send(out); } catch (e) {}
    }
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/api/ping') return new Response('ok', { headers: { 'cache-control': 'no-store' } });
    if (url.pathname === '/api/ws') {
      const room = (url.searchParams.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
      if (!room) return new Response('Missing table code', { status: 400 });
      return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(req);
    }
    return env.ASSETS.fetch(req);
  },
};
