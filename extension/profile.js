globalThis.PegProfile = (() => {
  const colors = Object.freeze({
    coral: "#ffb8ad", gold: "#ffda8b", mint: "#a0e8c5",
    sky: "#a9d7ff", lilac: "#d6bcff", rose: "#ffb5dd",
  });
  const avatars = Object.freeze({
    initial: "", fox: "🦊", cat: "🐱", frog: "🐸",
    owl: "🦉", ghost: "👻", rocket: "🚀", popcorn: "🍿",
  });
  const colorKey = value => {
    if (typeof value !== "string") return "coral";
    if (/^#[a-f0-9]{6}$/i.test(value)) return value.toLowerCase();
    return Object.hasOwn(colors, value) ? value : "coral";
  };
  const colorValue = value => colors[colorKey(value)] || colorKey(value);
  const avatarKey = value => typeof value === "string" && Object.hasOwn(avatars, value) ? value : "initial";
  const imageLimit = 2300;
  const imagePrefix = "data:image/webp;base64,";
  function avatarImage(value) {
    if (typeof value !== "string" || value.length > imageLimit || (value.length - imagePrefix.length) % 4 ||
        !/^data:image\/webp;base64,UklGR[A-Za-z0-9+/]*={0,2}$/.test(value)) return "";
    const header = atob(value.slice(imagePrefix.length, imagePrefix.length + 40));
    if (header.length !== 30 || header.slice(8, 12) !== "WEBP") return "";
    const byte = index => header.charCodeAt(index);
    let width, height;
    switch (header.slice(12, 16)) {
      case "VP8 ":
        width = (byte(26) | byte(27) << 8) & 0x3fff;
        height = (byte(28) | byte(29) << 8) & 0x3fff;
        break;
      case "VP8L":
        width = 1 + (byte(21) | (byte(22) & 0x3f) << 8);
        height = 1 + (byte(22) >> 6 | byte(23) << 2 | (byte(24) & 0xf) << 10);
        break;
      case "VP8X":
        if (byte(20) & 0x02) return "";
        width = 1 + (byte(24) | byte(25) << 8 | byte(26) << 16);
        height = 1 + (byte(27) | byte(28) << 8 | byte(29) << 16);
        break;
      default:
        return "";
    }
    return width > 0 && width <= 64 && height > 0 && height <= 64 ? value : "";
  }
  const appearance = data => ({
    color: colorKey(data?.color), avatar: avatarKey(data?.avatar), avatarImage: avatarImage(data?.avatarImage),
  });
  const icon = data => avatars[avatarKey(data?.avatar)] || Array.from(data?.name || "?")[0].toUpperCase();
  const draws = new WeakMap();

  async function paintImage(element, base64, mime, size) {
    draws.set(element, base64);
    if (!base64) return;
    try {
      const bytes = Uint8Array.from(atob(base64), value => value.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: mime }));
      try {
        if (draws.get(element) !== base64) return;
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        canvas.getContext("2d").drawImage(bitmap, 0, 0, size, size);
        element.replaceChildren(canvas);
      } finally {
        bitmap.close();
      }
    } catch {
      // Keep the initial or logo placeholder if decoding fails.
    }
  }

  function drawAvatar(element, data) {
    element.textContent = icon(data);
    return paintImage(element, avatarImage(data?.avatarImage).slice(imagePrefix.length), "image/webp", 64);
  }

  return { appearance, colorValue, drawAvatar, paintImage };
})();
