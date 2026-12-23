// Passes each player's state to everyone else in the same room.
// The game itself runs in the room host's browser; this file knows nothing about tanks.
//
// Hosted servers may run as several copies ("instances"), and friends can land on different ones.
// With REDIS_URL set, the copies share rooms through Redis. Without it, a room lives in one copy only.
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const MAX_PER_ROOM = 24;
const BEAT = 3000;    // how often a copy tells the others who is connected to it
const LOST = 10000;   // forget another copy's players after this much silence
const GRACE = 6000;   // time a player has to reconnect before the room sees them leave
const LEAVE = 4000;   // close code the game uses when a player leaves on purpose

function redisBus(url) {
  const Redis = require('ioredis'), opt = { maxRetriesPerRequest: 2 }, pub = new Redis(url, opt), sub = new Redis(url, opt), on = new Map();
  for (const c of [pub, sub]) c.on('error', e => console.error('Redis:', e.message));
  sub.on('message', (ch, text) => on.get(ch)?.(text));
  return {
    sub: (ch, fn) => { on.set(ch, fn); return sub.subscribe(ch); },
    unsub: ch => { on.delete(ch); sub.unsubscribe(ch).catch(() => {}); },
    pub: (ch, text) => { pub.publish(ch, text).catch(() => {}); },
  };
}

module.exports = function relay(server, url = process.env.REDIS_URL || process.env.KV_URL) {
  const me = crypto.randomBytes(6).toString('hex'), rooms = new Map(), bus = url ? redisBus(url) : null;
  const wss = new WebSocketServer({ server, maxPayload: 16 * 1024 });

  function openRoom(code) {
    // peers: id -> { n: connection number, state, here: connected to this copy, seen }
    const room = { code, ch: 'tankwar:' + code, peers: new Map(), socks: new Set(), far: 0, empty: 0 };
    room.tell = (msg, not) => { const text = JSON.stringify(msg); for (const s of room.socks) if (s.id !== not && s.ready && s.ws.readyState === 1) s.ws.send(text); };
    room.shout = msg => bus && bus.pub(room.ch, JSON.stringify({ from: me, ...msg }));
    room.beat = ask => room.shout({ ask, all: [...room.peers].filter(([, p]) => p.here).map(([id, p]) => [id, p.n, p.state]) });
    room.put = (id, n, state, here) => {
      const p = room.peers.get(id); if (p && p.n > n) return;
      room.peers.set(id, { n, state, here, seen: Date.now() });
      if (!p || JSON.stringify(p.state) !== JSON.stringify(state)) room.tell({ p: id, s: state }, id);
    };
    room.drop = (id, n) => { const p = room.peers.get(id); if (!p || p.n !== n) return false; room.peers.delete(id); room.tell({ l: id }, id); return true; };
    room.heard = text => {
      let m; try { m = JSON.parse(text); } catch { return; }
      if (m.from === me) return;
      room.far = Date.now();
      if (m.all) for (const [id, n, state] of m.all) room.put(id, n, state, false);
      if (m.s) room.put(m.p, m.n, m.s, false);
      if (m.l) room.drop(m.l, m.n);
      if (m.ask) room.beat();
    };
    room.ready = !bus ? Promise.resolve() : (async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      await Promise.race([bus.sub(room.ch, room.heard).catch(() => {}), wait(2000)]);
      room.beat(true); await wait(300); // the other copies answer with their players
    })();
    rooms.set(code, room); return room;
  }

  wss.on('connection', async (ws, req) => {
    ws.on('error', () => {});
    const q = new URL(req.url, 'http://x').searchParams, code = (q.get('room') || '').toLowerCase(), key = q.get('key') || '', n = Number(q.get('n')) || 0;
    if (!/^[a-z0-9]{3,12}$/.test(code) || !/^[a-z0-9]{16,64}$/i.test(key)) return ws.close(1008, 'bad room');
    // The key stays private to one player, so nobody else can reconnect under their id.
    const id = crypto.createHash('sha256').update(key).digest('hex').slice(0, 12), room = rooms.get(code) || openRoom(code), sock = { ws, id, ready: false };
    room.socks.add(sock); room.empty = 0; ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('message', raw => {
      let s; try { s = JSON.parse(raw); } catch { return; }
      if (!sock.ready || !s || typeof s !== 'object' || Array.isArray(s)) return;
      const p = room.peers.get(id); if (p && p.n > n) return; // an older connection of the same player
      room.peers.set(id, { n, state: s, here: true, seen: Date.now() });
      room.tell({ p: id, s }, id);
      if (Date.now() - room.far < LOST) room.shout({ p: id, n, s }); // only when another copy shares this room
    });
    ws.on('close', why => {
      room.socks.delete(sock);
      const gone = () => { if (room.drop(id, n)) room.shout({ l: id, n }); };
      if (why === LEAVE) gone(); else setTimeout(gone, GRACE);
    });
    await room.ready;
    if (ws.readyState !== 1) return;
    if (!room.peers.has(id) && room.peers.size >= MAX_PER_ROOM) return ws.close(1013, 'room full');
    const old = room.peers.get(id);
    ws.send(JSON.stringify({ hi: id, peers: [...room.peers].filter(([k]) => k !== id).map(([k, p]) => [k, p.state]) }));
    sock.ready = true;
    room.put(id, n, old ? old.state : {}, true);
    if (Date.now() - room.far < LOST) room.shout({ p: id, n, s: room.peers.get(id).state });
  });

  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms) {
      for (const [id, p] of room.peers) if (!p.here && now - p.seen > LOST) room.drop(id, p.n);
      if (room.socks.size) room.beat();
      else if (!room.empty) room.empty = now;
      else if (now - room.empty > LOST) { rooms.delete(code); bus?.unsub(room.ch); }
    }
  }, BEAT).unref();
  setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.ping(); } } }, 10000).unref();
};
