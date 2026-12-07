globalThis.Peg = (() => {
  const marker = "&pegparty=";
  const validRoom = room => typeof room === "string" && /^[A-Za-z0-9_-]{32}$/.test(room);

  function supported(url) {
    if (!PEG_CONFIG.origins.includes(url.origin)) return false;
    if (url.origin === "https://sweetfox.st") {
      return /^#watch\/(movie|tv)\/\d+(?:\?|$)/.test(url.hash);
    }
    return url.pathname === "/watch";
  }

  function readInvite(url) {
    const i = url.hash.lastIndexOf(marker);
    const room = i < 0 ? null : url.hash.slice(i + marker.length);
    if (!validRoom(room)) return null;
    url.hash = i === 1 ? "" : url.hash.slice(0, i);
    return supported(url) ? room : null;
  }

  function makeInvite(url, room) {
    const link = new URL(url);
    link.hash = (link.hash || "#") + marker + room;
    return link.href;
  }

  function framePath(page) {
    if (!supported(page)) return null;
    if (page.origin !== "https://sweetfox.st") return "/embed/movie/42";
    const match = page.hash.match(/^#watch\/(movie|tv)\/(\d+)(?:\?(.*))?$/);
    if (!match) return null;
    const query = new URLSearchParams(match[3]);
    const index = key => String(Number(query.get(key)) || 1);
    return "/embed/" + match[1] + "/" + match[2] + (match[1] === "tv" ? "/" + index("s") + "/" + index("e") : "");
  }

  function matchFrame(page, frame) {
    const expectedOrigin = page.origin === "https://sweetfox.st" ? PEG_CONFIG.frameOrigins[0] : PEG_CONFIG.frameOrigins[1];
    return expectedOrigin === frame.origin && framePath(page) === frame.pathname;
  }

  return { validRoom, framePath, matchFrame, supported, readInvite, makeInvite };
})();
