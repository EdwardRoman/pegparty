globalThis.PegMedia = class {
  constructor(send, notify) {
    this.send = send;
    this.notify = notify;
    this.online = false;
    this.blocked = false;
    this.lastAction = -Infinity;
    this.lastCorrection = -Infinity;
  }

  sample() {
    const v = this.video;
    return v && v.readyState >= 1 ? {
      playing: !v.paused && !v.ended,
      position: Math.max(0, v.currentTime),
    } : null;
  }

  bind(video) {
    if (this.video === video) return;
    this.listeners?.abort();
    this.listeners = new AbortController();
    this.video = video;
    this.expected = new Map();
    this.expectedSeek = null;
    this.buffering = false;
    this.forceWhenReady = !!this.state;
    this.blocked = false;
    if (!video) return;

    const on = (event, callback) => video.addEventListener(event, callback, { signal: this.listeners.signal });
    const ready = () => {
      this.buffering = false;
      this.notify();
      this.apply(false, this.forceWhenReady);
    };
    on("loadedmetadata", ready);
    on("canplay", () => {
      if (this.buffering || this.forceWhenReady) ready();
    });
    on("waiting", () => { this.buffering = true; });
    on("stalled", () => { this.buffering = video.readyState < 3; });
    on("emptied", () => {
      this.expected.clear();
      this.expectedSeek = null;
      this.blocked = false;
      this.forceWhenReady = !!this.state;
      this.notify();
    });
    on("play", () => this.onToggle("play"));
    on("pause", () => this.onToggle("pause"));
    on("ended", () => {
      if (this.state?.playing && !this.expected.has("pause")) this.local("pause");
    });
    on("seeked", () => {
      const remote = this.expectedSeek !== null && Math.abs(video.currentTime - this.expectedSeek) < 0.45;
      this.expectedSeek = null;
      if (!remote) this.local("seek", video.currentTime);
    });
    this.apply(false, this.forceWhenReady);
  }

  onToggle(type) {
    const expected = this.expected.get(type) || 0;
    this.expected.delete(type);
    if (type === "play" && this.blocked) {
      this.blocked = false;
      this.notify();
      if (this.state?.playing) {
        this.apply(false, true);
        return;
      }
    }
    if (performance.now() < expected) return;
    const v = this.video;
    if (v.readyState === 0 || (type === "pause") !== v.paused) return;
    this.local(type);
  }

  local(action, position) {
    if (!this.online || !this.state || this.forceWhenReady || !this.video?.isConnected) return;
    this.lastAction = performance.now();
    this.send({ kind: "action", action, position });
  }

  disconnect(reset = false) {
    this.online = false;
    if (reset) {
      this.state = null;
      this.blocked = false;
      this.forceWhenReady = false;
    }
  }

  receive(message, clientId) {
    if (message.type !== "welcome" && this.state && this.state.version > message.state.version) return;
    const time = performance.now();
    this.state = { ...message.state, at: time - 1000 * (message.transit || 0) };
    this.online = true;
    if (message.type === "state" && message.actor === clientId) return;
    if (message.type === "snapshot" && !message.manual && time - this.lastAction < 1200) return;
    this.apply(false, message.type === "welcome" || message.action === "seek" || !!message.manual,
      message.type === "snapshot" && !message.manual);
  }

  apply(gesture = false, force = false, periodic = false) {
    const v = this.video;
    const state = this.state;
    if (!this.online || !v || !state || !v.isConnected) return;
    if (v.readyState < 1) {
      this.forceWhenReady ||= force;
      return;
    }
    const now = performance.now();
    const playingAt = Math.max(0, now - state.at) / 1000;
    const target = Math.max(0, Math.min(Number.isFinite(v.duration) ? v.duration : Infinity,
      state.position + (state.playing ? playingAt : 0)));
    const shouldPlay = state.playing && !(Number.isFinite(v.duration) && target >= v.duration);
    if (shouldPlay && this.blocked && !gesture) return;
    const canSeek = !periodic || (!v.seeking && !this.buffering && (!shouldPlay || v.readyState >= 3));
    const threshold = force ? 0.16 : shouldPlay ? 1.1 : 0.45;
    if (canSeek && Math.abs(v.currentTime - target) > threshold && (force || now - this.lastCorrection > 3500)) {
      try {
        v.currentTime = target;
        this.expectedSeek = v.currentTime;
        this.lastCorrection = now;
      } catch {
        this.forceWhenReady = true;
        return;
      }
    }

    this.forceWhenReady = false;
    if (!shouldPlay) {
      if (!v.paused) {
        this.expected.set("pause", now + 1500);
        v.pause();
      }
      this.blocked = false;
    } else if (v.paused && (!this.blocked || gesture)) {
      this.expected.set("play", now + 1500);
      v.play().catch(error => {
        if (this.video !== v) return;
        this.expected.delete("play");
        if (this.online && this.state?.playing && error.name === "NotAllowedError") {
          this.blocked = true;
          this.notify();
        }
      });
      if (gesture) this.blocked = false;
    }
    this.notify();
  }
};
