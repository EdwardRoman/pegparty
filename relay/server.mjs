import "../extension/profile.js";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { WebSocket, WebSocketServer } from "ws";

const ROOM_LIMIT = 1000;
const MEMBER_LIMIT = 20;
const ID = /^[A-Za-z0-9_-]{32}$/;
const CLIENT_ID = /^[a-f0-9-]{36}$/;
const EMPTY_TTL = 30 * 60_000;
const MAX_POSITION = 7 * 24 * 3600;

function clean(value, limit) {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, limit) : "";
}

function watchUrl(value, fixtureOrigin) {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    if (url.username || url.password || url.hash.includes("&pegparty=")) return false;
    return (url.origin === "https://sweetfox.st" && /^#watch\/(movie|tv)\/\d+(?:\?|$)/.test(url.hash)) ||
      (url.origin === fixtureOrigin && url.pathname === "/watch");
  } catch {
    return false;
  }
}

const validRate = rate => Number.isFinite(rate) && rate >= 0.25 && rate <= 4;

function timeline(input) {
  if (typeof input?.playing !== "boolean" || !Number.isFinite(input.position) ||
      input.position < 0 || input.position > MAX_POSITION) return null;
  return { playing: input.playing, position: input.position, rate: validRate(input.rate) ? input.rate : 1, at: performance.now(), version: 0 };
}

function current(room) {
  const state = room.state;
  const elapsed = state.playing ? Math.max(0, performance.now() - state.at) / 1000 : 0;
  return { playing: state.playing, position: Math.min(MAX_POSITION, state.position + elapsed * state.rate), rate: state.rate, version: state.version };
}

function send(socket, data) {
  if (socket.readyState !== WebSocket.OPEN) return;
  if (socket.bufferedAmount > 256_000) {
    socket.terminate();
    return;
  }
  socket.send(JSON.stringify(data));
}

function broadcast(room, data) {
  for (const member of room.members.values()) send(member.socket, data);
}

function roster(room) {
  return [...room.members.values()].map(member => ({ id: member.id, name: member.name, ...PegProfile.appearance(member) }));
}

function log(room, entry) {
  const message = { ...entry, id: ++room.messageId, at: Date.now() };
  room.history.push(message);
  if (room.history.length > 60) room.history.shift();
  broadcast(room, { type: "entry", entry: message });
}

export function startRelay({ port = 8787, host = "127.0.0.1", fixtureOrigin, allowedOrigins } = {}) {
  const rooms = new Map();
  const createRequests = new Map();
  const origins = allowedOrigins ? new Set(allowedOrigins.split(",").map(value => value.trim())) : null;
  const server = createServer((req, res) => {
    res.writeHead(req.url === "/health" ? 200 : 404, { "Content-Type": "text/plain" });
    res.end(req.url === "/health" ? "PegParty relay\n" : "Not found\n");
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8192, perMessageDeflate: false });
  server.on("upgrade", (req, socket, head) => {
    const origin = req.headers.origin || "";
    if (req.url !== "/party" || !/^chrome-extension:\/\/[a-p]{32}$/.test(origin) ||
        (origins && !origins.has(origin)) || wss.clients.size >= 1000) {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    wss.handleUpgrade(req, socket, head, ws => wss.emit("connection", ws));
  });

  wss.on("connection", socket => {
    let room, member, rateCount = 0, rateSince = Date.now();
    socket.alive = true;
    socket.on("pong", () => { socket.alive = true; });
    socket.on("error", () => {});
    const handshake = setTimeout(() => socket.close(1008, "Join required"), 6000);
    const reject = message => {
      send(socket, { type: "error", message });
      socket.close(1008);
    };

    socket.on("message", (raw, binary) => {
      if (Date.now() - rateSince > 5000) {
        rateSince = Date.now();
        rateCount = 0;
      }
      if (++rateCount > 45 || binary) return socket.close(1008, "Invalid message rate or format");
      let data;
      try { data = JSON.parse(raw); } catch { return; }
      if (!data || typeof data !== "object") return;

      if (!member) {
        if (data.type !== "create" && data.type !== "join") return;
        if (!CLIENT_ID.test(data.clientId) || !watchUrl(data.url, fixtureOrigin)) {
          return reject("This video link is unsupported by the relay.");
        }
        if (data.type === "create") {
          room = createRequests.get(data.clientId);
          if (room && room.url !== data.url) return reject("This party belongs to another video.");
          if (room?.members.size >= MEMBER_LIMIT && !room.members.has(data.clientId)) return reject("This party is full.");
          if (!room) {
            const state = timeline(data.state);
            if (!state || rooms.size >= ROOM_LIMIT) return reject("Could not create a party.");
            const id = randomBytes(24).toString("base64url");
            room = { id, creator: data.clientId, url: data.url, members: new Map(), state, history: [], messageId: 0 };
            rooms.set(id, room);
            createRequests.set(data.clientId, room);
          }
        } else {
          room = typeof data.room === "string" && ID.test(data.room) ? rooms.get(data.room) : undefined;
          if (!room || room.url !== data.url) return reject("This invite has expired or does not match this video.");
          if (room.members.size >= MEMBER_LIMIT && !room.members.has(data.clientId)) return reject("This party is full.");
        }
        clearTimeout(handshake);
        const previous = room.members.get(data.clientId);
        member = { socket, id: data.clientId, name: clean(data.name, 32) || "Guest", ...PegProfile.appearance(data) };
        room.members.set(member.id, member);
        previous?.socket.close(4001, "Replaced connection");
        send(socket, { type: "welcome", room: room.id, state: current(room), members: roster(room), history: room.history });
        if (!previous) log(room, { kind: "activity", event: "join", author: member.id, text: member.name + " joined." });
        broadcast(room, { type: "members", members: roster(room) });
        return;
      }
      if (room.members.get(member.id) !== member) return;

      if (data.type === "sync") {
        send(socket, { type: "snapshot", state: current(room), nonce: data.nonce });
      } else if (data.type === "chat") {
        const text = clean(data.text, 500);
        if (text) log(room, { kind: "chat", author: member.id, name: member.name, ...PegProfile.appearance(member), text });
      } else if (data.type === "name") {
        const name = clean(data.name, 32) || member.name;
        const appearance = PegProfile.appearance(data);
        if (name === member.name && appearance.color === member.color &&
            appearance.avatar === member.avatar && appearance.avatarImage === member.avatarImage) return;
        Object.assign(member, { name, ...appearance });
        broadcast(room, { type: "members", members: roster(room) });
      } else if (data.type === "action") {
        const state = current(room);
        let activity;
        if (data.action === "seek" && Number.isFinite(data.position) &&
            data.position >= 0 && data.position <= MAX_POSITION) {
          state.position = data.position;
          const seconds = Math.floor(state.position);
          activity = "seeked to " + Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0") + ".";
        } else if (data.action === "rate" && validRate(data.rate) &&
            Number.isFinite(data.position) && data.position >= 0 && data.position <= MAX_POSITION) {
          state.rate = data.rate;
          state.position = data.position;
          activity = null;
        } else if (["play", "pause"].includes(data.action) && state.playing !== (data.action === "play")) {
          state.playing = data.action === "play";
          activity = state.playing ? "resumed playback." : "paused playback.";
        }
        if (activity === undefined) return;
        room.state = { ...state, at: performance.now(), version: state.version + 1 };
        broadcast(room, { type: "state", action: data.action, actor: member.id, state: current(room) });
        if (activity) log(room, { kind: "activity", text: member.name + " " + activity });
      }
    });
    socket.on("close", () => {
      clearTimeout(handshake);
      if (!member || room.members.get(member.id) !== member) return;
      room.members.delete(member.id);
      if (!room.members.size) room.emptySince = Date.now();
      log(room, { kind: "activity", event: "leave", author: member.id, text: member.name + " left." });
      broadcast(room, { type: "members", members: roster(room) });
    });
  });

  const interval = setInterval(() => {
    for (const [id, room] of rooms) {
      if (!room.members.size && Date.now() - room.emptySince > EMPTY_TTL) {
        rooms.delete(id);
        createRequests.delete(room.creator);
      }
    }
    for (const socket of wss.clients) {
      if (!socket.alive) socket.terminate();
      else {
        socket.alive = false;
        socket.ping();
      }
    }
  }, 20_000);
  server.on("close", () => clearInterval(interval));
  server.listen(port, host);
  return { server, wss };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { server } = startRelay({
    port: Number(process.env.PORT || 8787),
    host: process.env.HOST || "127.0.0.1",
    fixtureOrigin: process.env.PEGPARTY_FIXTURE_ORIGIN,
    allowedOrigins: process.env.PEGPARTY_EXTENSION_ORIGINS,
  });
  server.on("listening", () => console.log("PegParty relay listening", server.address()));
}
