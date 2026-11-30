(() => {
  const root = document.getElementById("credo-dial");
  if (!root) return;
  const stage = root.querySelector(".credo-stage");
  const canvas = stage.querySelector(".credo-fan");
  const context = canvas.getContext("2d");
  if (!context) return;

  const hub = stage.querySelector(".credo-hub");
  const region = root.querySelector(".credo-scroll");
  const sticky = region.querySelector(".credo-sticky");
  const entries = [...stage.querySelectorAll(".credo-spoke")].map(spoke => {
    const style = getComputedStyle(spoke);
    return {
      accent: style.getPropertyValue("--accent").trim(),
      surface: style.getPropertyValue("--surface").trim(),
      emblem: spoke.querySelector(".credo-emblem"),
      phrase: spoke.querySelector(".credo-phrase"),
      lines: [...spoke.querySelectorAll(".credo-line")].map(node => ({ node })),
    };
  });
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const sweep = 150 * Math.PI / 180;
  const startAngle = -sweep / 2;
  const sectorAngle = sweep / entries.length;
  const gutter = 1.2 * Math.PI / 180;
  const clamp = value => Math.max(0, Math.min(1, value));
  let progress = 0;
  let layout;
  let layoutChanged = true;
  let scrollFrame = 0;

  function position(element, x, y) {
    element.style.left = x + "px";
    element.style.top = y + "px";
  }

  function ray(angle, radius) {
    const { x, y, rx, ry } = layout;
    return [x + rx * radius * Math.cos(angle), y + ry * radius * Math.sin(angle)];
  }

  function arc(radius, from, to) {
    const { x, y, rx, ry } = layout;
    context.ellipse(x, y, rx * radius, ry * radius, 0, from, to);
  }

  function paint() {
    if (!layout) return;
    context.clearRect(0, 0, layout.width, layout.height);
    entries.forEach(({ accent, surface, emblem, phrase, lines }, i) => {
      const opening = clamp(progress * entries.length - i);
      emblem.style.opacity = clamp((opening - .50) / .26);
      phrase.style.opacity = clamp(opening / .12);
      for (const line of lines) line.node.style.opacity = clamp((opening - line.fraction) / .12);
      if (!opening) return;

      const from = startAngle + sectorAngle * i + gutter;
      const to = from + (sectorAngle - 2 * gutter) * opening;

      context.beginPath();
      context.moveTo(...ray(from, .12));
      arc(1, from, to);
      context.lineTo(...ray(to, .12));
      context.closePath();
      context.fillStyle = surface + "e8";
      context.fill();
      context.lineWidth = 1.15;
      context.strokeStyle = accent + "a8";
      context.stroke();

      context.lineWidth = 1;
      context.strokeStyle = accent + "64";
      for (const line of lines) {
        if (line.fraction > opening) continue;
        context.beginPath();
        context.moveTo(...ray(line.angle, .12));
        context.lineTo(...ray(line.angle, line.leaderEnd));
        context.stroke();
      }

      if (opening < 1) {
        context.beginPath();
        context.moveTo(...ray(to, .13));
        context.lineTo(...ray(to, 1));
        context.lineWidth = 2;
        context.strokeStyle = "#f2c46c";
        context.stroke();
      }
    });
  }

  function beforeEmblem(mx, my, ux, uy, textHalf, textCross, artHalf) {
    const reach = Math.abs(ux) + Math.abs(uy);
    const across = Math.abs(my * ux - mx * uy);
    if (across >= artHalf * reach + textCross) return Infinity;

    const along = mx * ux + my * uy;
    const alongExtent = artHalf * reach + textHalf;
    const xExtent = artHalf + textHalf * Math.abs(ux) + textCross * Math.abs(uy);
    const yExtent = artHalf + textHalf * Math.abs(uy) + textCross * Math.abs(ux);
    const yFirst = (my - yExtent) / uy;
    const yLast = (my + yExtent) / uy;
    // Each projected overlap limits where a ray of text can first touch the art.
    const first = Math.max(along - alongExtent, (mx - xExtent) / ux, Math.min(yFirst, yLast));
    const last = Math.min(along + alongExtent, (mx + xExtent) / ux, Math.max(yFirst, yLast));
    return first < last && last > 0 ? first : Infinity;
  }

  function placeSpokes(entry, index, compact) {
    const { x, y, rx, ry, width, height } = layout;
    const from = startAngle + sectorAngle * index + gutter;
    const span = sectorAngle - 2 * gutter;
    const middle = from + span / 2;
    const to = from + span;
    const cosine = Math.abs(Math.cos(middle));
    const sine = Math.abs(Math.sin(middle));
    const edgePressure = angle => Math.abs(Math.sin(angle)) / rx + Math.abs(Math.cos(angle)) / ry;
    const sectorClearance = Math.max(edgePressure(from), edgePressure(to)) / Math.sin(span / 2);
    const maxHalfSize = 1 / Math.hypot(sectorClearance * cosine + 1 / rx, sectorClearance * sine + 1 / ry);
    const preferredSize = height < 355
      ? Math.min(66, Math.max(46, window.innerHeight * .14))
      : compact ? Math.min(84, Math.max(64, width * .175)) : Math.min(108, Math.max(76, width * .105));
    const size = Math.floor(Math.min(preferredSize, 2 * (maxHalfSize - 5)));
    const half = size / 2 + 3;
    const a = half / rx;
    const b = half / ry;
    // The inward offset leaves every corner of the transparent image inside the curve.
    const projection = cosine * a + sine * b;
    const markRadius = Math.sqrt(1 + projection ** 2 - a ** 2 - b ** 2) - projection;
    const [markX, markY] = ray(middle, markRadius);
    position(entry.emblem, markX, markY);
    entry.emblem.style.width = size + "px";

    const steps = entry.lines.length === 3 ? [.16, .50, .84] : [.24, .76];
    entry.lines.forEach((line, i) => {
      const fraction = steps[i];
      const angle = from + fraction * span;
      const [edgeX, edgeY] = ray(angle, 1);
      const length = Math.hypot(edgeX - x, edgeY - y);
      const ux = (edgeX - x) / length;
      const uy = (edgeY - y) / length;
      const right = line.node.offsetWidth / 2;
      const cross = line.node.offsetHeight / 2;
      const beforeArt = beforeEmblem(markX - x, markY - y, ux, uy, right, cross, size / 2 + 2);
      const limit = Math.min(length * .9 - right, beforeArt - 2);
      const start = hub.offsetWidth / 2 + 5;
      const distance = Math.max(start + right, Math.min(length * .61, limit));
      position(line.node, ...ray(angle, distance / length));
      line.node.style.transform = "translate(-50%, -50%) rotate(" + Math.atan2(uy, ux) + "rad)";
      line.angle = angle;
      line.fraction = fraction;
      line.leaderEnd = Math.max(0, (distance - right - 5) / length);
    });
  }

  function measure() {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (!width || !height) return;
    const compact = width <= 520;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const hubHalf = hub.offsetWidth / 2;
    const x = compact ? Math.max(hubHalf + 8, width * .135) : width * .20;
    const y = height / 2;
    const rx = width - x - 6;
    const ry = (y - 6) / Math.sin(sweep / 2);
    layout = { width, height, x, y, rx, ry };
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    position(hub, x, y);
    entries.forEach((entry, i) => placeSpokes(entry, i, compact));
    layoutChanged = true;
    syncScroll();
  }

  function syncScroll() {
    const travel = region.clientHeight - sticky.clientHeight;
    const top = parseFloat(getComputedStyle(sticky).top);
    const next = reducedMotion.matches || travel <= 0
      ? 1
      : clamp((top - region.getBoundingClientRect().top) / travel);

    if (next !== progress || layoutChanged) {
      progress = next;
      layoutChanged = false;
      paint();
    }
  }

  function scheduleSync() {
    if (scrollFrame) return;
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = 0;
      syncScroll();
    });
  }

  stage.dataset.ready = "";
  region.dataset.ready = "";
  measure();
  const resize = new ResizeObserver(measure);
  resize.observe(stage);
  resize.observe(region);
  entries.forEach(({ lines }) => lines.forEach(({ node }) => resize.observe(node)));
  window.addEventListener("scroll", scheduleSync, { passive: true });
  window.addEventListener("pageshow", scheduleSync);
  reducedMotion.addEventListener("change", measure);
})();
