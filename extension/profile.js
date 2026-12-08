globalThis.PegProfile = (() => {
  const colors = Object.freeze({
    coral: "#ffb8ad", gold: "#ffda8b", mint: "#a0e8c5",
    sky: "#a9d7ff", lilac: "#d6bcff", rose: "#ffb5dd",
  });
  const avatars = Object.freeze({
    initial: "", fox: "🦊", cat: "🐱", frog: "🐸",
    owl: "🦉", ghost: "👻", rocket: "🚀", popcorn: "🍿",
  });
  const colorKey = value => typeof value === "string" && Object.hasOwn(colors, value) ? value : "coral";
  const avatarKey = value => typeof value === "string" && Object.hasOwn(avatars, value) ? value : "initial";
  const appearance = data => ({ color: colorKey(data?.color), avatar: avatarKey(data?.avatar) });
  const icon = data => avatars[avatarKey(data?.avatar)] || Array.from(data?.name || "?")[0].toUpperCase();
  return { colors, avatars, appearance, icon };
})();
