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
  byId("seek").oninput = event => { video.currentTime = Number(event.target.value); };
  byId("fullscreen").onclick = () => byId("fixture-player").requestFullscreen();
  byId("native-fullscreen").onclick = () => video.requestFullscreen();
  byId("replace").onclick = () => {
    const next = video.cloneNode();
    video.replaceWith(next);
    video = next;
    trackTime();
  };
}
