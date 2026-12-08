const streams = new Map();

function stop(tabId) {
  const audio = streams.get(tabId);
  if (!audio) return;
  streams.delete(tabId);
  for (const track of audio.stream.getTracks()) track.stop();
  void audio.context.close().catch(() => {});
}

function setLevel(audio, level) {
  audio.level = level;
  audio.gain.gain.setTargetAtTime(level / 100, audio.context.currentTime, 0.03);
  return { level };
}

async function adjust({ tabId, level, streamId }) {
  if (level === 100) {
    stop(tabId);
    return { level };
  }
  const existing = streams.get(tabId);
  if (level === undefined) return { level: existing?.level ?? 100 };
  if (existing) return setLevel(existing, level);
  if (!streamId) return { level: 100, error: "Volume boost has stopped. Try again." };

  let stream, context, timer;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: streamId } },
      video: false,
    });
    context = new AudioContext();
    const gain = context.createGain();
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 4;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.14;
    context.createMediaStreamSource(stream).connect(gain).connect(limiter).connect(context.destination);
    await Promise.race([
      context.resume(),
      new Promise((_, reject) => { timer = setTimeout(reject, 2500); }),
    ]);
    const audio = { context, stream, gain };
    streams.set(tabId, audio);
    for (const track of stream.getTracks()) {
      track.addEventListener("ended", () => {
        if (streams.get(tabId) === audio) stop(tabId);
      }, { once: true });
    }
    return setLevel(audio, level);
  } catch {
    for (const track of stream?.getTracks() || []) track.stop();
    void context?.close().catch(() => {});
    return { level: 100, error: "This tab’s audio could not be boosted." };
  } finally {
    clearTimeout(timer);
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || message?.target !== "pegparty-audio") return;
  adjust(message).then(respond, () => respond({ level: 100, error: "Could not change the volume." }));
  return true;
});
