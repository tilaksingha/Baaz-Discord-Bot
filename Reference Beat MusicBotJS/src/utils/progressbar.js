module.exports = {
  progressbar: function (player) {
    const size = 18;
    const line = "─";
    const slider = "🔘";

    if (!player || !player.queue || !player.queue.current) return `${slider}${line.repeat(size - 1)}`;
    const total = player.queue.current.length || 0;
    if (total <= 0) return `${slider}${line.repeat(size - 1)}`;

    const current = player.shoukaku?.position || 0;
    const bar =
      current > total
        ? [line.repeat(size), 100]
        : [
            line
              .repeat(Math.max(0, Math.round((size / 2) * (current / total))))
              .replace(/.$/, slider) +
              line.repeat(Math.max(0, size - Math.round(size * (current / total)) + 1)),
            current / total,
          ];

    if (!String(bar).includes(slider))
      return `${slider}${line.repeat(size - 1)}`;
    return `${bar[0]}`;
  },
};
