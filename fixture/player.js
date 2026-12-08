// Model the player shortcut listener, which observes keys in the capture phase.
window.addEventListener("keydown", event => {
  if (document.fullscreenElement && [" ", "k", "f", "ArrowLeft"].includes(event.key)) {
    document.body.dataset.shortcut = event.key;
  }
}, true);

let video = document.querySelector("video");
if (video) {
  const byId = id => document.getElementById(id);
  function trackTime() {
    video.addEventListener("timeupdate", () => { byId("seek").value = Math.floor(video.currentTime); });
  }
  trackTime();
  byId("toggle").onclick = () => {
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  };
  byId("skip").onclick = () => { video.currentTime = Math.min(video.duration, video.currentTime + 10); };
  byId("speed").onclick = () => { video.playbackRate = video.playbackRate === 1 ? 2 : 1; };
  byId("seek").oninput = event => { video.currentTime = Number(event.target.value); };
  byId("fullscreen").onclick = () => byId("fixture-player").requestFullscreen();
  byId("native-fullscreen").onclick = () => video.requestFullscreen();
  byId("replace").onclick = () => {
    const next = video.cloneNode();
    video.replaceWith(next);
    video = next;
    trackTime();
  };
} else {
  const fullscreen = document.querySelector("#frame-fullscreen");
  if (fullscreen) fullscreen.onclick = () => document.querySelector("iframe").requestFullscreen();
}
