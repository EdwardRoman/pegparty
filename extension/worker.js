importScripts("config.js", "common.js", "profile.js");

const sessions = new Map();
const key = tabId => "party:" + tabId;
const statuses = new Map();
const pending = new Map();
const pages = new Map();
const frames = new Map();

function toFrame(tabId, session, event) {
  const frame = frames.get(tabId);
  if (frame?.pageUrl !== session.url) return;
  chrome.tabs.sendMessage(tabId, { pegEvent: event, url: session.url }, { documentId: frame.documentId }).catch(() => {});
}

function frameStatus(tabId) {
  const url = pages.get(tabId);
  if (!url) return;
  const frame = frames.get(tabId);
  chrome.tabs.sendMessage(tabId, {
    pegEvent: { type: "frame", found: frame?.pageUrl === url, hasPlayer: frame?.pageUrl === url && !!frame.sample },
    url,
  }, { frameId: 0 }).catch(() => {});
}

function addState(session, state, transit = 0) {
  session.state = { ...state, at: performance.now() - transit * 1000 };
}

function makeWelcome(session) {
  const { at, ...state } = session.state;
  if (state.playing) state.position += (performance.now() - at) / 1000 * (state.rate ?? 1);
  return {
    type: "welcome", room: session.room, state, invite: Peg.makeInvite(session.url, session.room),
    clientId: session.clientId, history: session.history, members: session.members,
  };
}

function publish(tabId, session, event) {
  if (event.type === "status") statuses.set(tabId, event);
  chrome.tabs.sendMessage(tabId, { pegEvent: event, url: session.url }, { frameId: 0 }).catch(() => {});
  toFrame(tabId, session, event);
}

function detach(tabId, session) {
  if (sessions.get(tabId) !== session) return;
  sessions.delete(tabId);
  statuses.delete(tabId);
  clearTimeout(session.retry);
  clearTimeout(session.deadline);
  clearInterval(session.heartbeat);
  session.socket?.close();
}

async function remove(tabId) {
  const session = sessions.get(tabId);
  if (session) detach(tabId, session);
  await chrome.storage.session.remove(key(tabId));
}

function transmit(session, message) {
  if (session.socket?.readyState !== WebSocket.OPEN) return false;
  session.socket.send(JSON.stringify(message));
  return true;
}

function probe(session, manual = false) {
  const nonce = ++session.nonce;
  session.probe = { nonce, at: performance.now(), manual };
  transmit(session, { type: "sync", nonce });
}

function remember(tabId, session) {
  const { room, url, name, color, avatar, clientId, initialState, startupAt } = session;
  return chrome.storage.session.set({ [key(tabId)]: { room, url, name, color, avatar, clientId, initialState, startupAt } });
}

function withSampleDeadline(tabId, frame) {
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(frame.sample), 550);
    chrome.tabs.sendMessage(tabId, { pegSample: true }, { documentId: frame.documentId })
      .then(sample => resolve(sample || frame.sample), () => resolve(frame.sample))
      .finally(() => clearTimeout(timer));
  });
}

function connect(tabId, session) {
  if (session.socket) return;
  publish(tabId, session, {
    type: "status", phase: session.attempt ? "reconnecting" : "connecting",
    detail: session.attempt && session.startupAt ? "Waking the relay. The party will start automatically." : "",
  });
  const ws = new WebSocket(PEG_CONFIG.relay);
  session.socket = ws;
  session.online = false;
  session.deadline = setTimeout(connectionLost, 12_000);

  ws.onopen = () => {
    if (session.socket !== ws || sessions.get(tabId) !== session) return;
    clearTimeout(session.deadline);
    session.deadline = setTimeout(connectionLost, 8000);
    const { room, url, name, color, avatar, clientId, initialState } = session;
    transmit(session, { type: room ? "join" : "create", room, url, name, color, avatar, clientId, state: initialState });
  };

  ws.onmessage = ({ data }) => {
    if (session.socket !== ws || sessions.get(tabId) !== session) return;
    let message;
    try { message = JSON.parse(data); } catch { return; }
    if (message.type === "error") {
      detach(tabId, session);
      chrome.storage.session.remove(key(tabId)).catch(() => {});
      publish(tabId, session, { type: "status", phase: "error", detail: message.message });
      return;
    }
    if (message.type === "welcome" && Peg.validRoom(message.room)) {
      clearTimeout(session.deadline);
      session.room = message.room;
      session.attempt = 0;
      session.online = true;
      session.lastResponse = performance.now();
      session.startupAt = null;
      remember(tabId, session).catch(() => {});
      addState(session, message.state);
      session.members = message.members;
      session.history = message.history;
      publish(tabId, session, makeWelcome(session));
      statuses.set(tabId, { type: "status", phase: "online" });
      session.heartbeat = setInterval(() => {
        if (performance.now() - session.lastResponse > 28_000) connectionLost();
        else if (!session.probe || (!session.probe.manual && performance.now() - session.probe.at > 8000)) probe(session);
      }, 3000);
      return;
    }
    if (!session.online) return;
    if (message.type === "snapshot") {
      const sample = session.probe;
      if (!sample || sample.nonce !== message.nonce) return;
      session.lastResponse = performance.now();
      session.probe = null;
      const transit = Math.min(0.4, (performance.now() - sample.at) / 2000);
      session.transit = transit;
      addState(session, message.state, transit);
      publish(tabId, session, { ...message, manual: sample.manual, transit });
    } else if (["state", "members", "entry"].includes(message.type)) {
      if (message.type === "state") {
        message.transit = session.transit || 0;
        addState(session, message.state, message.transit);
      }
      if (message.type === "members") session.members = message.members;
      if (message.type === "entry") session.history = [...session.history.slice(-59), message.entry];
      publish(tabId, session, message);
    }
  };

  ws.onclose = connectionLost;

  function connectionLost(event) {
    if (session.socket !== ws || sessions.get(tabId) !== session) return;
    session.socket = null;
    ws.close();
    session.probe = null;
    session.online = false;
    clearTimeout(session.deadline);
    clearInterval(session.heartbeat);
    const startupExpired = session.startupAt && Date.now() - session.startupAt >= 90_000;
    if (startupExpired || event?.code === 1008 || event?.code === 4001) {
      detach(tabId, session);
      chrome.storage.session.remove(key(tabId)).catch(() => {});
      const detail = startupExpired
        ? (session.room ? "The relay did not respond. Open the party invite again." : "The relay did not respond. Try Create Party again.")
        : "Connection closed. Check the relay and try again.";
      publish(tabId, session, { type: "status", phase: "error", detail });
      return;
    }
    if (session.startupAt && !session.warming) {
      session.warming = true;
      fetch(PEG_CONFIG.health, { cache: "no-store", signal: AbortSignal.timeout(50_000) }).catch(() => {});
    }
    session.attempt++;
    publish(tabId, session, {
      type: "status", phase: "reconnecting",
      detail: session.startupAt ? "Waking the relay. The party will start automatically." : "",
    });
    session.retry = setTimeout(() => connect(tabId, session),
      Math.min(8000, 650 * 2 ** Math.min(session.attempt - 1, 4)) + Math.random() * 250);
  }
}

function start(tabId, data) {
  const session = { ...data, attempt: 0, nonce: 0 };
  sessions.set(tabId, session);
  connect(tabId, session);
  return session;
}

async function handle(tabId, data) {
  let session = sessions.get(tabId);
  if (data.kind === "leave") {
    if (!session || session.url === data.url) {
      if (session) publish(tabId, session, { type: "status", phase: "idle" });
      await remove(tabId);
    }
    return { ok: true };
  }
  if (data.kind === "attach") {
    pages.set(tabId, data.url);
    const frame = frames.get(tabId);
    if (session?.url !== data.url) session = undefined;
    if (!session) {
      const saved = (await chrome.storage.session.get(key(tabId)))[key(tabId)];
      if (saved?.url === data.url) session = start(tabId, saved);
    }
    if (session?.online && !data.quiet) probe(session, true);
    return {
      status: session ? statuses.get(tabId) : undefined,
      welcome: session?.online && (!data.quiet || data.needWelcome) ? makeWelcome(session) : undefined,
      frame: { found: frame?.pageUrl === data.url, hasPlayer: frame?.pageUrl === data.url && !!frame.sample },
      invite: session?.room ? Peg.makeInvite(session.url, session.room) : undefined,
      clientId: session?.clientId,
    };
  }
  if (data.kind === "create" || data.kind === "join") {
    if (data.kind === "join" && !Peg.validRoom(data.room)) return { error: "Invalid party ID." };
    if (session && session.url === data.url && (data.kind === "create" || session.room === data.room)) {
      return { ok: true };
    }
    await remove(tabId);
    const { displayName, nameColor, avatar } = await chrome.storage.local.get(["displayName", "nameColor", "avatar"]);
    pages.set(tabId, data.url);
    const frame = frames.get(tabId);
    let initialState = data.initialState;
    if (data.kind === "create" && frame?.pageUrl === data.url) {
      const sample = await withSampleDeadline(tabId, frame);
      if (sample) initialState = sample;
    }
    const startData = {
      url: data.url,
      name: displayName || "Viewer " + crypto.randomUUID().slice(0, 4).toUpperCase(),
      room: data.kind === "join" ? data.room : null,
      ...PegProfile.appearance({ color: nameColor, avatar }),
      initialState,
      startupAt: Date.now(),
      clientId: crypto.randomUUID(),
    };
    await remember(tabId, startData);
    start(tabId, startData);
    return { ok: true };
  }
  if (data.kind === "name" && session?.url === data.url && typeof data.name === "string") {
    session.name = data.name.trim().slice(0, 32) || session.name;
    Object.assign(session, PegProfile.appearance(data));
    await remember(tabId, session);
    const { name, color, avatar } = session;
    if (session.online) transmit(session, { type: "name", name, color, avatar });
    return { ok: true };
  }
  if (!session?.online || session.url !== data.url) return { error: "Party is reconnecting." };
  if (data.kind === "sync") {
    if (data.manual !== false) probe(session, true);
    else if (!session.probe) probe(session);
  } else if (data.kind === "action") {
    transmit(session, { type: "action", action: data.action, position: data.position, rate: data.rate });
  } else if (data.kind === "chat") transmit(session, { type: "chat", text: data.text });
  return { ok: true };
}

function enqueue(tabId, operation) {
  const task = (pending.get(tabId) || Promise.resolve()).catch(() => {}).then(operation);
  pending.set(tabId, task);
  task.finally(() => {
    if (pending.get(tabId) === task) pending.delete(tabId);
  }).catch(() => {});
  return task;
}

chrome.runtime.onMessage.addListener((data, sender, respond) => {
  if (!data?.pegRequest || !sender.tab?.id || !sender.documentId) return;
  let page;
  try { page = new URL(sender.url); } catch { return; }
  const tabId = sender.tab.id;
  let operation;
  if (sender.frameId !== 0) {
    if (!PEG_CONFIG.frameOrigins.includes(page.origin)) return;
    operation = () => {
      const url = pages.get(tabId);
      if (!url || !Peg.matchFrame(new URL(url), page)) return { attached: false };
      if (data.kind === "frameAttach") {
        const previous = frames.get(tabId);
        const session = sessions.get(tabId);
        frames.set(tabId, { pageUrl: url, documentId: sender.documentId, sample: data.sample });
        if (previous?.documentId !== sender.documentId || !!previous?.sample !== !!data.sample) frameStatus(tabId);
        const phase = session?.url === url ? statuses.get(tabId) : null;
        return { attached: true, pageUrl: url, status: phase, welcome: session?.url === url && session.online ? makeWelcome(session) : null };
      }
      if (frames.get(tabId)?.documentId !== sender.documentId) return { error: "Player changed." };
      if (!["action", "chat", "sync", "leave"].includes(data.kind)) return;
      return handle(tabId, { ...data, url });
    };
  } else {
    const fromInvite = Peg.readInvite(page);
    // A queued leave may refer to the previous episode after a same-document navigation.
    if (data.kind === "leave") {
      let previous;
      try { previous = new URL(data.url); } catch { return; }
      if (page.origin !== previous.origin || !PEG_CONFIG.origins.includes(page.origin)) return;
    } else if (page.href !== data.url || !Peg.supported(page)) return;
    if (fromInvite && data.kind === "join" && fromInvite !== data.room) return;
    operation = () => handle(tabId, data);
  }
  enqueue(tabId, operation)
    .then(respond, () => respond({ error: "PegParty could not communicate with the relay." }));
  return true;
});

chrome.tabs.onRemoved.addListener(tabId => {
  pages.delete(tabId);
  frames.delete(tabId);
  enqueue(tabId, () => remove(tabId)).catch(() => {});
});

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (!change.url) return;
  const next = new URL(change.url);
  Peg.readInvite(next);
  enqueue(tabId, async () => {
    if (pages.get(tabId) !== next.href) {
      pages.delete(tabId);
      frames.delete(tabId);
    }
    const current = sessions.get(tabId) || (await chrome.storage.session.get(key(tabId)))[key(tabId)];
    if (current && current.url !== next.href) await remove(tabId);
  }).catch(() => {});
});
