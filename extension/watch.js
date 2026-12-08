(() => {
  if (globalThis.pegWatchStarted) return;
  const isFrame = window !== window.top;
  const initialUrl = new URL(location.href);
  if (isFrame ? !PEG_CONFIG.frameOrigins.includes(initialUrl.origin) : !PEG_CONFIG.origins.includes(initialUrl.origin)) return;
  const ancestors = location.ancestorOrigins;
  if (isFrame && ancestors?.length && !PEG_CONFIG.origins.includes(ancestors[ancestors.length - 1])) return;
  globalThis.pegWatchStarted = true;

  let pageUrl, phase = "idle", detail = "", invite = "", clientId;
  let frameFound = false, framePlayer = false, open = true, lastUrl;
  let host, shadow, layoutObserver, monitoredVideo, queued = false;
  let members = [], history = [];
  let fullscreenFrame, frameFullscreen = false, observedRoot;
  let boostLevel = 100, frameViewActive = false;
  const playerView = isFrame ? null : new PegPlayerView(() => setPlayerView(false));
  let audio, lastDing = -Infinity;
  let theme = PegTheme.normalize();

  function applyTheme(value) {
    theme = PegTheme.normalize(value);
    if (!host) return;
    PegTheme.apply(host, theme);
    for (const label of shadow.querySelectorAll(".profile-name")) tintName(label);
  }

  function tintName(label) {
    const palette = PegTheme.palette(theme);
    label.style.color = PegTheme.readable(label.dataset.color, palette.raised, palette.text);
  }

  chrome.storage.local.get("theme").then(result => applyTheme(result.theme)).catch(() => {});
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.theme) applyTheme(changes.theme.newValue);
  });

  const request = async (message, url = pageUrl) => {
    try {
      const reply = await chrome.runtime.sendMessage({ pegRequest: true, url, ...message });
      if (reply) return reply;
    } catch {
      // Lost extension messages are reported to the popup so Create Party can be retried.
    }
    return { error: "PegParty could not reach its background service. Try again." };
  };
  const media = new PegMedia(message => { void request(message); }, () => {
    render();
    if (isFrame && !!media.sample() !== framePlayer) {
      framePlayer = !!media.sample();
      void attachFrame();
    }
  });

  function clearParty() {
    media.disconnect(true);
    phase = "idle";
    detail = "";
    invite = "";
    clientId = undefined;
    members = [];
    history = [];
    if (shadow) {
      node("toasts").replaceChildren();
      fillLog();
      drawMembers();
      node("message").value = "";
      setFeedback("");
    }
    render();
  }

  function receive(event) {
    if (event.type === "status") {
      if (event.phase === "idle") return clearParty();
      phase = event.phase;
      detail = event.detail || "";
      if (phase !== "online") media.disconnect(phase === "error");
      if (phase === "error") invite = "";
    } else if (event.type === "welcome") {
      if (detail && shadow) setFeedback("");
      phase = "online";
      detail = "";
      invite = event.invite;
      clientId = event.clientId;
      members = event.members;
      history = event.history;
      media.receive(event, clientId);
      fillLog();
      drawMembers();
    } else if (event.type === "state" || event.type === "snapshot") {
      if (phase === "online") media.receive(event, clientId);
    } else if (event.type === "entry") {
      if (history.at(-1)?.id >= event.entry.id) return;
      history = [...history.slice(-59), event.entry];
      addEntry(event.entry);
      notifyChat(event.entry);
    } else if (event.type === "members") {
      members = event.members;
      drawMembers();
    } else if (event.type === "frame") {
      frameFound = event.found;
      framePlayer = event.hasPlayer;
    }
    render();
  }

  function parentPlayer() {
    if (isFrame) return media.video?.parentElement;
    return document.querySelector("#kino-frame, #watch-player, #fixture-player") || media.video;
  }

  function setPlayerView(active, tellWorker = true) {
    if (!playerView || active === !!playerView.element) return { ok: true };
    if (active && !playerView.open(parentPlayer())) return { error: "Wait for the video player to load." };
    if (!active) playerView.close();
    render();
    if (tellWorker) void request({ kind: "windowFullscreen", active });
    if (active) node("exit-view")?.focus();
    return { ok: true };
  }

  function togglePlayerView() {
    return setPlayerView(!playerView.element);
  }

  function scanPlayer() {
    let video = null;
    if (isFrame) {
      const videos = [...document.querySelectorAll("video")];
      video = videos.find(v => v.getClientRects().length && !v.hidden) || null;
    } else if (location.origin === "https://sweetfox.st") {
      video = document.querySelector("video#watch-video");
    } else {
      video = document.querySelector("video[data-peg-fixture]");
    }
    if (video !== media.video) media.bind(video);
    const player = parentPlayer();
    if (playerView?.element && playerView.element !== player) setPlayerView(false);
    if (monitoredVideo !== player && layoutObserver) {
      layoutObserver.disconnect();
      if (player) layoutObserver.observe(player);
      monitoredVideo = player;
    }
  }

  async function attachFrame() {
    const response = await request({ kind: "frameAttach", sample: media.sample() });
    if (!response?.attached) {
      if (pageUrl) clearParty();
      pageUrl = null;
      return;
    }
    if (pageUrl !== response.pageUrl) {
      clearParty();
      pageUrl = response.pageUrl;
    }
    if (response.boostLevel !== undefined) boostLevel = response.boostLevel;
    if (response.expanded) frameViewActive = true;
    if (response.welcome && (phase !== "online" || !media.state)) receive(response.welcome);
    else if (response.status && response.status.phase !== phase) receive(response.status);
    else if (!response.status && phase !== "idle") clearParty();
  }

  async function changeRoute() {
    const url = new URL(location.href);
    const room = Peg.readInvite(url);
    if (room) historyReplace(url);
    if (lastUrl === url.href && !room) return;
    lastUrl = url.href;
    const previous = pageUrl;
    pageUrl = Peg.supported(url) ? url.href : null;
    if (previous !== pageUrl || room) {
      if (playerView?.element) setPlayerView(false);
      clearParty();
      open = true;
      frameFound = framePlayer = false;
      if (previous && previous !== pageUrl) void request({ kind: "leave" }, previous);
    }
    if (!pageUrl) return;
    if (room) {
      phase = "connecting";
      render();
      const result = await request({ kind: "join", room });
      if (pageUrl === url.href && result?.error) receive({ type: "status", phase: "error", detail: result.error });
    }
    const result = await request({ kind: "attach" }, url.href);
    if (pageUrl !== url.href) return;
    if (!room) {
      if (result?.welcome) receive(result.welcome);
      else if (result?.status) receive(result.status);
    }
    if (result?.boostLevel !== undefined) boostLevel = result.boostLevel;
    if (result?.frame) receive({ type: "frame", ...result.frame });
  }

  function historyReplace(url) {
    // The invite lives after the site's hash route. Restore the route before SweetFox reads it.
    window.history.replaceState(window.history.state, "", url.href);
  }

  const node = id => shadow?.getElementById(id);
  function profileName(profile, suffix = "") {
    const avatar = document.createElement("span");
    avatar.className = "avatar";
    avatar.setAttribute("aria-hidden", "true");
    void PegProfile.drawAvatar(avatar, profile);
    const label = document.createElement("span");
    label.className = "profile-name";
    label.dataset.color = PegProfile.colorValue(profile.color);
    tintName(label);
    const text = document.createElement("span");
    text.textContent = profile.name + suffix;
    label.append(avatar, text);
    return label;
  }

  function entryElement(entry) {
    const item = document.createElement("div");
    item.className = entry.kind === "chat" ? "chat" : "activity";
    if (entry.kind === "chat") {
      const label = document.createElement("strong");
      const author = entry.author ?
        members.find(member => member.id === entry.author) : null;
      // Older history may omit the avatar field. Use a matching member when available.
      label.append(profileName(Object.hasOwn(entry, "avatarImage") ? entry : { ...author, ...entry }));
      item.append(label);
    }
    const body = document.createElement("span");
    body.textContent = entry.text;
    item.append(body);
    return item;
  }

  function notifyChat(entry) {
    const ownName = members.find(member => member.id === clientId)?.name;
    const own = entry.author ? entry.author === clientId :
      !!ownName && (entry.name === ownName || entry.text === ownName + " joined." || entry.text === ownName + " left.");
    if (own) return;
    const i = node("toasts");
    if (entry.kind === "chat" && i && !i.hidden && host.isConnected) {
      const toast = entryElement(entry);
      i.append(toast);
      while (i.children.length > 3) i.firstElementChild.remove();
      setTimeout(() => toast.remove(), 6500);
    }
    if (!isFrame && (entry.kind === "chat" || ["join", "leave"].includes(entry.event) ||
      (!entry.event && / (?:joined|left)\.$/.test(entry.text)))) {
      void ding().catch(() => {});
    }
  }

  async function ding() {
    const now = performance.now();
    const { soundEnabled } = await chrome.storage.local.get("soundEnabled");
    if (soundEnabled === false || phase !== "online" || now - lastDing < 240 ||
        (!audio && !navigator.userActivation.hasBeenActive)) return;
    audio ||= new AudioContext();
    if (audio.state !== "running") {
      await audio.resume();
      if (performance.now() - now > 1000 || phase !== "online" || now - lastDing < 240) return;
    }
    lastDing = now;
    for (const [frequency, offset] of [[784, 0], [1175, 0.055]]) {
      const at = audio.currentTime + offset;
      const note = audio.createOscillator();
      const volume = audio.createGain();
      note.frequency.value = frequency;
      volume.gain.setValueAtTime(0, at);
      volume.gain.linearRampToValueAtTime(0.06, at + 0.012);
      volume.gain.exponentialRampToValueAtTime(0.001, at + 0.18);
      note.connect(volume).connect(audio.destination);
      note.start(at);
      note.stop(at + 0.19);
    }
  }

  function addEntry(entry) {
    if (!shadow) return;
    const log = node("log");
    const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 48;
    node("empty")?.remove();
    log.append(entryElement(entry));
    while (log.children.length > 60) log.firstElementChild.remove();
    if (stick) log.scrollTop = log.scrollHeight;
  }

  function fillLog() {
    if (!shadow) return;
    node("log").replaceChildren();
    for (const item of history) addEntry(item);
    if (!history.length) {
      const empty = document.createElement("span");
      empty.id = "empty";
      empty.className = "note";
      empty.textContent = "Say hello to your party.";
      node("log").append(empty);
    }
    node("log").scrollTop = node("log").scrollHeight;
  }

  function drawMembers() {
    if (!shadow) return;
    node("count").textContent = (members.length === 1 ? "1 member" : members.length + " members");
    const list = members.map(member => {
      const element = document.createElement("span");
      element.className = "member";
      element.append(profileName(member, member.id === clientId ? " (you)" : ""));
      return element;
    });
    node("members").replaceChildren(...list);
  }

  function ensurePanel() {
    if (host) return;
    host = document.createElement("div");
    host.id = "pegparty-root";
    shadow = host.attachShadow({ mode: "open" });
    PegTheme.apply(host, theme);
    const styles = new CSSStyleSheet();
    styles.replaceSync(PEG_PANEL_STYLE);
    shadow.adoptedStyleSheets = [styles];
    const template = document.createElement("template");
    template.innerHTML = `
      <div class="shell" id="shell">
        <button class="launch" id="launch" aria-controls="panel" aria-expanded="false"><span aria-hidden="true">▶</span>Open PegParty chat</button>
        <button class="drawer" id="drawer" aria-controls="panel" aria-expanded="false" aria-label="Show chat" hidden><span aria-hidden="true">‹</span></button>
        <button class="start" id="start">Click to start playback</button>
        <section class="panel" id="panel" aria-label="PegParty chat">
          <header><span class="mark" id="chat-logo" aria-hidden="true">▶</span><div class="heading"><strong>PegParty</strong>
            <div class="status" id="status" role="status"><span class="dot"></span><span id="phase"></span></div></div>
            <button class="close" id="close" aria-label="Close chat">×</button></header>
          <details class="members"><summary id="count">0 members</summary><div class="member-list" id="members"></div></details>
          <div class="log" id="log" role="log" aria-label="Party messages"></div>
          <form class="compose" id="compose"><input id="message" aria-label="Message" autocomplete="off" maxlength="500" placeholder="Message your party"><button class="send" id="send">Send</button></form>
          <p id="feedback" class="feedback" role="status" hidden></p>
          <div class="controls"><button id="copy">Copy invite</button><button id="sync">Resync</button><button class="leave" id="leave">Leave</button></div>
        </section>
      </div>
      <div class="toast-stack" id="toasts" aria-hidden="true" hidden></div>
      <button class="exit-view" id="exit-view" hidden>Exit fullscreen</button>`;
    shadow.append(template.content.cloneNode(true));
    void PegProfile.paintImage(node("chat-logo"), PEG_CONFIG.logo, "image/png", 48);
    for (const type of ["pointerdown", "click", "dblclick"]) {
      shadow.addEventListener(type, event => event.stopPropagation());
    }
    node("launch").onclick = () => { open = true; render(); node("close").focus(); };
    node("close").onclick = () => { open = false; render(); node("launch").focus(); };
    node("drawer").onclick = () => {
      open = !open;
      render();
      if (!open) node("drawer").focus();
    };
    node("exit-view").onclick = () => setPlayerView(false);
    node("start").onclick = () => media.apply(true, true);
    node("sync").onclick = () => { void request({ kind: "sync" }); };
    node("leave").onclick = () => { clearParty(); void request({ kind: "leave" }); };
    node("copy").onclick = async () => {
      if (!invite) return;
      try {
        await navigator.clipboard.writeText(invite);
        setFeedback("Invite copied.");
      } catch {
        setFeedback("Use Copy invite link in the extension popup.");
      }
    };
    node("compose").onsubmit = async event => {
      event.preventDefault();
      const field = node("message");
      const text = field.value.trim();
      if (!text) return;
      const result = await request({ kind: "chat", text });
      if (result?.ok && field.value.trim() === text) field.value = "";
      if (result?.error) setFeedback(result.error);
    };
    fillLog();
    drawMembers();
  }

  function setFeedback(text) {
    node("feedback").textContent = text;
    node("feedback").hidden = !text;
  }

  function playerMessage() {
    if (isFrame) return media.sample() ? "" : "Waiting for the video to load.";
    if (media.video || framePlayer) return "";
    if (frameFound || document.querySelector("#kino-player[src^=\"https://player.vidqueen.st/embed/\"]")) return "Waiting for VidQueen to load the video.";
    if (location.origin === "https://sweetfox.st") return "Select Direct / VidQueen to synchronize playback.";
    return "Waiting for the video to load.";
  }

  function render() {
    if (!document.body) return;
    const fullscreen = document.fullscreenElement;
    if (!isFrame) {
      const frame = fullscreen instanceof HTMLIFrameElement && pageUrl &&
        Peg.matchFrame(new URL(pageUrl), new URL(fullscreen.src, location.href)) ? fullscreen : null;
      if (frame !== fullscreenFrame) {
        fullscreenFrame?.contentWindow?.postMessage({ pegPartyFullscreen: false }, new URL(fullscreenFrame.src, location.href).origin);
        fullscreenFrame = frame;
        frame?.contentWindow?.postMessage({ pegPartyFullscreen: true }, new URL(frame.src, location.href).origin);
      }
    }
    const pinnedPlayer = !isFrame && location.origin === "https://sweetfox.st" &&
      document.documentElement.classList.contains("kw-pin");
    const expanded = playerView?.element;
    const fullscreenChat = !!fullscreen || frameFullscreen || pinnedPlayer || !!expanded;
    const active = phase !== "idle" && !!pageUrl;
    const showPanel = active && (!isFrame || fullscreenChat);
    const showStart = active && media.blocked;
    if ((!showPanel && !showStart && !expanded) || fullscreen instanceof HTMLVideoElement ||
        fullscreen instanceof HTMLIFrameElement) {
      host?.remove();
      return;
    }
    ensurePanel();
    const parent = fullscreen || expanded || document.body;
    if (host.parentElement !== parent) parent.append(host);
    const rect = parentPlayer()?.getBoundingClientRect();
    const top = fullscreenChat || isFrame || innerHeight < 470 ? 12 : Math.max(12, Math.min(155, rect?.top ?? 72));
    node("shell").style.setProperty("--peg-top", top + "px");
    node("shell").dataset.fullscreen = String(fullscreenChat);
    node("shell").dataset.open = String(open);
    node("panel").hidden = !showPanel || (!fullscreenChat && !open);
    node("panel").inert = !open;
    const toasts = node("toasts");
    toasts.hidden = !showPanel || !fullscreenChat || open;
    if (toasts.hidden && toasts.firstChild) toasts.replaceChildren();
    node("close").hidden = fullscreenChat;
    node("launch").hidden = !showPanel || fullscreenChat || open;
    const drawer = node("drawer");
    drawer.hidden = !showPanel || !fullscreenChat;
    drawer.setAttribute("aria-expanded", String(open));
    drawer.setAttribute("aria-label", open ? "Hide chat" : "Show chat");
    drawer.title = open ? "Hide chat" : "Show chat";
    node("launch").setAttribute("aria-expanded", String(open));
    node("start").hidden = !showStart;
    node("exit-view").hidden = !expanded;
    node("status").dataset.online = String(phase === "online");
    node("status").dataset.error = String(phase === "error");
    node("phase").textContent = ({
      connecting: "Connecting…", online: "Connected", reconnecting: "Reconnecting…", error: "Connection error",
    })[phase];
    node("copy").disabled = !invite;
    node("send").disabled = node("sync").disabled = phase !== "online";
    const message = detail || (phase === "online" ? playerMessage() : "");
    if (message) setFeedback(message);
    else if (["Waiting for VidQueen to load the video.", "Waiting for the video to load.", "Select Direct / VidQueen to synchronize playback."].includes(node("feedback").textContent)) {
      setFeedback("");
    }
  }

  chrome.runtime.onMessage.addListener((data, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return;
    if (typeof data.pegViewActive === "boolean" && isFrame) frameViewActive = data.pegViewActive;
    if (Number.isFinite(data.pegBoostLevel)) {
      boostLevel = data.pegBoostLevel;
      return;
    }
    if (!isFrame && data.pegCloseView) {
      setPlayerView(false, false);
      return;
    }
    if (!isFrame && data.pegExitView) {
      respond(setPlayerView(false));
      return;
    }
    if (!isFrame && data.pegToggleView) {
      respond(togglePlayerView());
      return;
    }
    if (data.pegSample && isFrame) {
      respond(media.sample());
      return;
    }
    if (data.pegEvent && (isFrame ? Peg.matchFrame(new URL(data.url), new URL(location.href)) : data.url === pageUrl)) {
      if (isFrame && pageUrl !== data.url) {
        clearParty();
        pageUrl = data.url;
      }
      receive(data.pegEvent);
      return;
    }
    if (!data.pegPopup || isFrame) return;
    const handle = async () => {
      void changeRoute();
      if (data.pegPopup === "status") return {
        avatarSupport: phase === "online" ? members.some(member => Object.hasOwn(member, "avatarImage")) : undefined,
        phase, supported: !!pageUrl, detail: detail || (phase === "online" ? playerMessage() : ""), invite, hasPlayer: !!media.video || frameFound || !!document.querySelector("#kino-player[src^=\"https://player.vidqueen.st/embed/\"]") };
      if (!pageUrl) return { error: "Open a SweetFox watch page first." };
      if (data.pegPopup === "create") {
        if (["online", "connecting", "reconnecting"].includes(phase)) return { ok: true };
        phase = "connecting";
        open = true;
        render();
        const result = await request({ kind: "create", initialState: media.sample() || { playing: false, position: 0 } });
        if (result?.error) receive({ type: "status", phase: "error", detail: result.error });
        return result;
      }
      if (data.pegPopup === "chat") { open = true; render(); return { ok: true }; }
      if (data.pegPopup === "leave") clearParty();
      return request({ kind: data.pegPopup, name: data.name, color: data.color, avatar: data.avatar, avatarImage: data.avatarImage });
    };
    handle().then(respond, () => respond({ error: "PegParty action failed." }));
    return true;
  });

  function queueScan() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      if (!isFrame) {
        void changeRoute();
        if (location.origin === "https://sweetfox.st" && document.documentElement !== observedRoot) {
          observedRoot = document.documentElement;
          if (observedRoot) changes.observe(observedRoot, { attributes: true, attributeFilter: ["class"] });
        }
      }
      scanPlayer();
      render();
    });
  }

  window.addEventListener("click", event => {
    if (!event.isTrusted || boostLevel <= 100 || !pageUrl || document.fullscreenElement) return;
    const button = event.target instanceof Element && event.target.closest("button");
    const nativeLabel = button?.getAttribute("aria-label") || button?.title || button?.textContent;
    if (!nativeLabel || !/^(?:player |video-only )?full ?screen(?: iframe)?$/i.test(nativeLabel.trim())) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (isFrame) void request({ kind: "togglePlayerView" });
    else togglePlayerView();
  }, true);

  // VidQueen listens high in the capture path. Keep its shortcuts out of our text field
  // while preserving the browser's default typing and editing behavior.
  for (const type of ["keydown", "keypress", "keyup"]) {
    window.addEventListener(type, event => {
      const field = node("message");
      if (type === "keydown" && event.key === "Escape" && (playerView?.element || frameViewActive)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (isFrame) void request({ kind: "exitPlayerView" });
        else setPlayerView(false);
        return;
      }
      if (!field || event.composedPath()[0] !== field) return;
      event.stopImmediatePropagation();
      if (type === "keydown" && event.key === "Enter" && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault();
        if (!node("send").disabled && !event.repeat) node("compose").requestSubmit();
      }
    }, true);
  }

  if (!isFrame) {
    void changeRoute();
    window.addEventListener("hashchange", () => { void changeRoute(); }, true);
    window.addEventListener("popstate", () => { void changeRoute(); }, true);
    setInterval(async () => {
      const url = pageUrl;
      if (!url || !["online", "connecting", "reconnecting"].includes(phase)) return;
      const needWelcome = phase !== "online";
      const result = await request({ kind: "attach", quiet: true, needWelcome });
      if (pageUrl !== url || phase === "idle") return;
      if (result?.welcome && phase !== "online") receive(result.welcome);
      else if (result?.status && result.status.phase !== phase && result.status.phase !== "online") {
        receive(result.status);
      }
    }, 3000);
  } else {
    window.addEventListener("message", event => {
      if (event.source !== window.top || !PEG_CONFIG.origins.includes(event.origin) ||
          typeof event.data?.pegPartyFullscreen !== "boolean") return;
      frameFullscreen = event.data.pegPartyFullscreen;
      render();
    });
    void attachFrame();
    setInterval(() => { void attachFrame(); }, 2600);
  }
  layoutObserver = new ResizeObserver(render);
  document.addEventListener("fullscreenchange", render);
  window.addEventListener("resize", render);
  window.addEventListener("scroll", render, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    queueScan();
    if (phase === "online") void request({ kind: "sync", manual: false });
  });
  const changes = new MutationObserver(queueScan);
  changes.observe(document, { childList: true, subtree: true });
  queueScan();
})();
