(() => {
  const root = document.getElementById("credo-dial");
  if (!root) return;
  const stage = root.querySelector(".credo-stage");
  const canvas = stage.querySelector(".credo-fan");
  const surface = canvas.getContext("2d");
  if (!surface) return;

  const frame = document.createElement("div");
  const wipe = document.createElement("div");
  const edge = document.createElement("div");
  frame.className = canvas.className;
  frame.setAttribute("aria-hidden", "true");
  frame.style.overflow = "hidden";
  Object.assign(wipe.style, { position: "absolute", overflow: "hidden", transformOrigin: "50% 100%" });
  Object.assign(edge.style, { position: "absolute", bottom: "0", height: "2px", background: "#f2c46c" });
  canvas.before(frame);
  frame.append(wipe);
  wipe.append(canvas, edge);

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
  const timeline = typeof ScrollTimeline === "function" && "rangeStart" in Animation.prototype
    ? new ScrollTimeline({ source: document.scrollingElement })
    : null;
  let layout;
  let animations = [];
  let scrollFrame = 0;

  function position(element, x, y) {
    element.style.left = x + "px";
    element.style.top = y + "px";
  }

  function ray(angle, radius) {
    const { x, y, rx, ry } = layout;
    return [x + rx * radius * Math.cos(angle), y + ry * radius * Math.sin(angle)];
  }

  function drawBlade({ accent, surface: color, lines }, index) {
    const { x, y, rx, ry } = layout;
    const from = startAngle + sectorAngle * index + gutter;
    const to = from + sectorAngle - 2 * gutter;

    surface.beginPath();
    surface.moveTo(...ray(from, .12));
    surface.ellipse(x, y, rx, ry, 0, from, to);
    surface.lineTo(...ray(to, .12));
    surface.closePath();
    surface.fillStyle = color + "e8";
    surface.fill();
    surface.lineWidth = 1.15;
    surface.strokeStyle = accent + "a8";
    surface.stroke();

    surface.lineWidth = 1;
    surface.strokeStyle = accent + "64";
    for (const line of lines) {
      surface.beginPath();
      surface.moveTo(...ray(line.angle, .12));
      surface.lineTo(...ray(line.angle, line.leaderEnd));
      surface.stroke();
    }
  }

  function bindMotion(element, keyframes, start = 0, end = 1) {
    const { scrollStart, travel } = layout;
    const options = timeline && travel > 0
      ? {
          timeline, duration: "auto",
          rangeStart: scrollStart + start * travel + "px",
          rangeEnd: scrollStart + end * travel + "px",
        }
      : { duration: 1 };
    const animation = element.animate(keyframes, { fill: "both", ...options });
    if (!options.timeline) animation.pause();
    animations.push({ animation, start, end });
  }

  function prepareMotion() {
    animations.forEach(({ animation }) => animation.cancel());
    animations = [];
    const { x, y, rx, ry, width, height } = layout;
    const radius = Math.ceil(ry) + 2;
    const aspect = rx / ry;
    Object.assign(wipe.style, {
      left: x - radius + "px", top: y - radius + "px",
      width: 2 * radius + "px", height: radius + "px",
    });
    Object.assign(canvas.style, {
      left: radius - x + "px", top: radius - y + "px",
      width: width + "px", height: height + "px", transformOrigin: x + "px " + y + "px",
    });
    edge.style.left = radius + .13 * ry + "px";
    edge.style.width = .87 * ry + "px";

    // The two rotations cancel each other on the artwork, leaving only the clip edge in motion.
    const angles = [startAngle, -startAngle];
    bindMotion(wipe, { transform: angles.map(angle => "scaleX(" + aspect + ") rotate(" + angle + "rad)") });
    bindMotion(canvas, { transform: angles.map(angle => "rotate(" + -angle + "rad) scaleX(" + 1 / aspect + ")") });
    bindMotion(edge, { opacity: [0, 1, 1, 0], offset: [0, .01, .99, 1] });

    entries.forEach(({ emblem, phrase, lines }, i) => {
      const at = fraction => (i * sectorAngle + gutter + fraction * (sectorAngle - 2 * gutter)) / sweep;
      const reveal = (element, start, end) => bindMotion(element, { opacity: [0, 1] }, at(start), at(end));
      reveal(emblem, .50, .76);
      reveal(phrase, 0, .12);
      for (const line of lines) reveal(line.node, line.fraction, line.fraction + .12);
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
    const { width, height } = stage.getBoundingClientRect();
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
    if (canvas.width !== pixelsWide) canvas.width = pixelsWide;
    if (canvas.height !== pixelsHigh) canvas.height = pixelsHigh;
    surface.setTransform(ratio, 0, 0, ratio, 0, 0);
    position(hub, x, y);
    entries.forEach((entry, i) => placeSpokes(entry, i, compact));
    surface.clearRect(0, 0, width, height);
    entries.forEach(drawBlade);

    layout.travel = reducedMotion.matches ? 0 : region.clientHeight - sticky.clientHeight;
    layout.scrollStart = layout.travel > 0
      ? window.scrollY + region.getBoundingClientRect().top - parseFloat(getComputedStyle(sticky).top)
      : 0;
    prepareMotion();
    syncScroll();
  }

  function syncScroll() {
    if (!layout || (timeline && layout.travel > 0)) return;
    const progress = layout.travel > 0 ? clamp((window.scrollY - layout.scrollStart) / layout.travel) : 1;
    for (const { animation, start, end } of animations) {
      const time = clamp((progress - start) / (end - start));
      if (animation.currentTime !== time) animation.currentTime = time;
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
  if (!timeline) window.addEventListener("scroll", scheduleSync, { passive: true });
  window.addEventListener("pageshow", measure);
  reducedMotion.addEventListener("change", measure);
})();
