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
      rate: v.playbackRate,
    } : null;
  }

  bind(video) {
    if (this.video === video) return;
    this.listeners?.abort();
    this.clearSeek();
    this.listeners = new AbortController();
    this.video = video;
    this.expected = new Map();
    this.unacked = null;
    this.expectedSeek = null;
    this.observedRate = video?.playbackRate;
    this.legacySpeed = false;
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
      this.clearSeek();
      this.expected.clear();
      this.unacked = null;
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
    on("seeking", () => this.onSeek(false));
    on("seeked", () => this.onSeek(true));
    on("ratechange", () => this.onRateChange());
    this.apply(false, this.forceWhenReady);
  }

  clearSeek() {
    clearTimeout(this.seekTimer);
    this.pendingSeek = null;
    this.sentSeek = null;
  }

  onSeek(complete) {
    const v = this.video;
    if (!this.online || !this.state || this.forceWhenReady || !v?.isConnected || (complete && v.seeking)) return;
    if (this.expectedSeek !== null &&
        (complete || Math.abs(v.currentTime - this.expectedSeek) < 0.4)) {
      if (complete) this.expectedSeek = null;
      return;
    }
    this.expectedSeek = null;
    const sent = this.sentSeek;
    if (complete && sent && Math.abs(v.currentTime - sent.position) < 0.4 && !this.pendingSeek) {
      this.sentSeek = null;
      return;
    }
    this.pendingSeek = { position: v.currentTime, complete };
    this.lastAction = performance.now();
    clearTimeout(this.seekTimer);
    this.seekTimer = setTimeout(() => this.flushSeek(), 160);
  }

  flushSeek() {
    if (!this.pendingSeek) return;
    clearTimeout(this.seekTimer);
    const { position, complete } = this.pendingSeek;
    this.pendingSeek = null;
    this.sentSeek = complete ? null : { position };
    this.local("seek", position);
  }

  onRateChange() {
    const v = this.video;
    const previous = this.observedRate;
    const rate = v.playbackRate;
    this.observedRate = rate;
    if (!this.online || !this.state || this.forceWhenReady || previous === rate) return;
    if (this.state.rate !== undefined) {
      this.flushSeek();
      this.local("rate", v.currentTime, rate);
    } else {
      this.legacySpeed = rate !== 1;
      // Older relays understand a position update when fast-forward ends.
      if (!this.legacySpeed) {
        this.clearSeek();
        this.local("seek", v.currentTime);
      }
    }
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
    this.flushSeek();
    this.local(type);
  }

  local(action, position, rate) {
    if (!this.online || !this.state || this.forceWhenReady || !this.video?.isConnected) return;
    this.lastAction = performance.now();
    if (action === "seek" || action === "rate") {
      this.unacked = { action, position, rate, at: this.lastAction };
    }
    this.send({ kind: "action", action, position, rate });
  }

  disconnect(reset = false) {
    this.online = false;
    this.clearSeek();
    this.unacked = null;
    this.expectedSeek = null;
    this.legacySpeed = false;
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
    if (message.type === "welcome") {
      this.legacySpeed = message.state.rate === undefined && !!this.video && this.video.playbackRate !== 1;
    }
    if (message.type === "state" && message.actor === clientId) {
      const sent = this.unacked;
      if (sent && sent.action === message.action &&
          (sent.action === "rate" ? sent.rate === message.state.rate : Math.abs(sent.position - message.state.position) < 0.4)) {
        this.unacked = null;
      }
      return;
    }
    if (this.pendingSeek && !message.manual) return;
    if (message.manual) {
      this.unacked = null;
      this.clearSeek();
    }
    if (message.type === "snapshot" && !message.manual && (time - this.lastAction < 900 || this.legacySpeed)) return;
    this.apply(false, message.type === "welcome" || ["seek", "rate"].includes(message.action) || !!message.manual,
      message.type === "snapshot" && !message.manual);
  }

  apply(gesture = false, force = false, periodic = false) {
    const v = this.video;
    const state = this.state;
    if (!this.online || !v || !state || !v.isConnected || this.pendingSeek) return;
    if (v.readyState < 1) {
      this.forceWhenReady ||= force;
      return;
    }
    const now = performance.now();
    if (this.unacked && now - this.unacked.at < 1800) return;
    this.unacked = null;
    const playingAt = Math.max(0, now - state.at) / 1000;
    const rate = state.rate ?? 1;
    const target = Math.max(0, Math.min(Number.isFinite(v.duration) ? v.duration : Infinity,
      state.position + (state.playing ? playingAt * rate : 0)));
    const shouldPlay = state.playing && !(Number.isFinite(v.duration) && target >= v.duration);
    if (state.rate !== undefined && v.playbackRate !== rate && v.playbackRate === this.observedRate) {
      v.playbackRate = rate;
      this.observedRate = rate;
    }
    if (shouldPlay && this.blocked && !gesture) return;
    const canSeek = !periodic || (!v.seeking && !this.buffering && (!shouldPlay || v.readyState >= 3));
    const threshold = force ? 0.16 : shouldPlay ? 0.7 : 0.3;
    if (canSeek && Math.abs(v.currentTime - target) > threshold && (force || now - this.lastCorrection > 2500)) {
      try {
        this.sentSeek = null;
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
