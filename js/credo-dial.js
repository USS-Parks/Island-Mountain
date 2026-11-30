(() => {
  const root = document.getElementById("credo-dial");
  if (!root) return;
  const stage = root.querySelector(".credo-stage");
  const canvas = stage.querySelector(".credo-fan");
  const settled = canvas.getContext("2d");
  const sweepCanvas = document.createElement("canvas");
  const moving = sweepCanvas.getContext("2d");
  if (!settled || !moving) return;

  sweepCanvas.className = canvas.className;
  sweepCanvas.setAttribute("aria-hidden", "true");
  canvas.after(sweepCanvas);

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
  const touchPointer = matchMedia("(pointer: coarse)");
  const sweep = 150 * Math.PI / 180;
  const startAngle = -sweep / 2;
  const sectorAngle = sweep / entries.length;
  const gutter = 1.2 * Math.PI / 180;
  const clamp = value => Math.max(0, Math.min(1, value));
  let progress = 0;
  let layout;
  let layoutChanged = true;
  let scrollFrame = 0;
  let paintedBlades = -1;
  let paintedSweep = false;

  function position(element, x, y) {
    element.style.left = x + "px";
    element.style.top = y + "px";
  }

  function ray(angle, radius) {
    const { x, y, rx, ry } = layout;
    return [x + rx * radius * Math.cos(angle), y + ry * radius * Math.sin(angle)];
  }

  function drawBlade(context, { accent, surface, lines }, index, opening) {
    const { x, y, rx, ry } = layout;
    const from = startAngle + sectorAngle * index + gutter;
    const to = from + (sectorAngle - 2 * gutter) * opening;

    context.beginPath();
    context.moveTo(...ray(from, .12));
    context.ellipse(x, y, rx, ry, 0, from, to);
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
  }

  function paint() {
    const units = progress * entries.length;
    const complete = Math.floor(units);
    const opening = units - complete;
    const { width, height } = layout;

    // Fully open blades stay on their own layer while the moving edge is redrawn.
    if (complete !== paintedBlades) {
      settled.clearRect(0, 0, width, height);
      for (let i = 0; i < complete; i++) drawBlade(settled, entries[i], i, 1);
      paintedBlades = complete;
    }
    if (opening || paintedSweep) {
      moving.clearRect(0, 0, width, height);
      if (opening) drawBlade(moving, entries[complete], complete, opening);
      paintedSweep = opening > 0;
    }

    entries.forEach((entry, i) => {
      const amount = clamp(units - i);
      if (amount === entry.opening) return;
      entry.opening = amount;
      entry.emblem.style.opacity = clamp((amount - .50) / .26);
      entry.phrase.style.opacity = clamp(amount / .12);
      for (const line of entry.lines) line.node.style.opacity = clamp((amount - line.fraction) / .12);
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
    // The emblems and lettering keep native resolution. Only the colored canvas has a lower mobile pixel budget.
    const maxRatio = compact || touchPointer.matches ? 1.25 : 2;
    const ratio = Math.min(window.devicePixelRatio || 1, maxRatio);
    const hubHalf = hub.offsetWidth / 2;
    const x = compact ? Math.max(hubHalf + 8, width * .135) : width * .20;
    const y = height / 2;
    const rx = width - x - 6;
    const ry = (y - 6) / Math.sin(sweep / 2);
    layout = { width, height, x, y, rx, ry };
    const pixelsWide = Math.round(width * ratio);
    const pixelsHigh = Math.round(height * ratio);
    for (const layer of [settled, moving]) {
      if (layer.canvas.width !== pixelsWide) layer.canvas.width = pixelsWide;
      if (layer.canvas.height !== pixelsHigh) layer.canvas.height = pixelsHigh;
      layer.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    position(hub, x, y);
    entries.forEach((entry, i) => placeSpokes(entry, i, compact));
    layout.travel = reducedMotion.matches ? 0 : region.clientHeight - sticky.clientHeight;
    layout.scrollStart = layout.travel > 0
      ? window.scrollY + region.getBoundingClientRect().top - parseFloat(getComputedStyle(sticky).top)
      : 0;
    paintedBlades = -1;
    layoutChanged = true;
    syncScroll();
  }

  function syncScroll() {
    if (!layout) return;
    const next = layout.travel > 0 ? clamp((window.scrollY - layout.scrollStart) / layout.travel) : 1;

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
  window.addEventListener("pageshow", measure);
  reducedMotion.addEventListener("change", measure);
})();
