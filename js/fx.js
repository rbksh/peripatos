/* =============================================================================
   Peripatos: interaction and motion
   =============================================================================
   Small, independent effects. None of them knows about the reading guide: they
   are switched on with data attributes or called with an element, so app.js
   stays about the guide and this file stays about feel.

     data-magnetic        a button that leans toward the pointer
     data-hold            a button that must be held to confirm  -> "fx:hold" event
     .sw[role=switch]     a toggle whose knob squashes as it moves -> "fx:toggle" event
     data-pills           a group of pills with a guide that glides to the chosen one
     data-tilt            a card that tilts with the pointer's speed
     data-jelly           content that leans gently with scroll speed
     data-spin            a word that spins through its flavours
     data-menu="id"       opens the menu #id, growing from the point that opened it
     .heart               a heart that fills with liquid            -> "fx:heart" event

     FX.scatter(el)       dissolve an element into particles
     FX.burst(x, y)       a small burst of particles
     FX.progress(button)  turn a button into a progress bar
     FX.handoff(el, html) cross-fade a skeleton into real content
     FX.road(list)        draw a winding road through a list, as you scroll

   Everything respects "reduce motion", from the system or from the palette menu.
============================================================================= */

const FX = (() => {
  const root = document.documentElement;
  const finePointer = matchMedia("(pointer: fine)");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");

  /** True when motion should be kept to a minimum. */
  const calm = () => reduce.matches || root.dataset.motion === "calm";
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const emit = (el, name, detail) => el.dispatchEvent(new CustomEvent(name, { bubbles: true, detail }));


  /* ---------------------------------------------------------------------------
     Magnetic buttons: within the button, it drifts toward the pointer (the
     label a little more than the frame), then springs back when you leave.
  --------------------------------------------------------------------------- */
  let magnet = null;
  function releaseMagnet() {
    if (!magnet) return;
    magnet.style.translate = "";
    magnet.style.removeProperty("--mx");
    magnet.style.removeProperty("--my");
    magnet = null;
  }
  document.addEventListener("pointermove", e => {
    if (!finePointer.matches || calm()) return;
    const el = e.target.closest?.("[data-magnetic]");
    if (el !== magnet) releaseMagnet();
    if (!el || el.disabled) return;
    magnet = el;
    const r = el.getBoundingClientRect();
    const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    el.style.translate = `${(dx * 6).toFixed(1)}px ${(dy * 5).toFixed(1)}px`;
    el.style.setProperty("--mx", (dx * 4).toFixed(1) + "px");
    el.style.setProperty("--my", (dy * 3).toFixed(1) + "px");
  }, { passive: true });
  document.addEventListener("pointerleave", releaseMagnet);


  /* ---------------------------------------------------------------------------
     Hold to confirm: for actions that cannot be undone. A fill runs across the
     button while it is held; letting go early cancels. Works with the pointer
     and with Space or Enter. On completion the button emits "fx:hold".
  --------------------------------------------------------------------------- */
  const HOLD_MS = 1100;
  let held = null;
  function startHold(el) {
    if (held) return;
    const ms = +el.dataset.hold || HOLD_MS;
    el.style.setProperty("--hold-ms", ms + "ms");
    el.classList.add("holding");
    held = { el, timer: setTimeout(() => {
      el.classList.remove("holding");
      el.classList.add("held");
      setTimeout(() => el.classList.remove("held"), 600);
      held = null;
      emit(el, "fx:hold");
    }, ms) };
  }
  function cancelHold() {
    if (!held) return;
    clearTimeout(held.timer);
    held.el.classList.remove("holding");
    held = null;
  }
  document.addEventListener("pointerdown", e => {
    const el = e.target.closest?.("[data-hold]");
    if (el && e.button === 0) startHold(el);
  });
  ["pointerup", "pointercancel"].forEach(t => document.addEventListener(t, cancelHold));
  document.addEventListener("pointerout", e => { if (held && e.target === held.el && !held.el.contains(e.relatedTarget)) cancelHold(); });
  document.addEventListener("keydown", e => {
    const el = e.target.closest?.("[data-hold]");
    if (el && (e.key === " " || e.key === "Enter")) { e.preventDefault(); if (!e.repeat) startHold(el); }
  });
  document.addEventListener("keyup", e => { if (e.key === " " || e.key === "Enter") cancelHold(); });
  // A plain click on a hold button only reminds you to hold it.
  document.addEventListener("click", e => {
    const el = e.target.closest?.("[data-hold]");
    if (!el) return;
    e.stopPropagation();
    if (!el.classList.contains("held")) {
      el.classList.remove("nudge"); void el.offsetWidth; el.classList.add("nudge");
    }
  }, true);


  /* ---------------------------------------------------------------------------
     Squash toggle: a switch whose knob stretches and squashes as it travels,
     like something with mass. Emits "fx:toggle" with { checked }.
  --------------------------------------------------------------------------- */
  document.addEventListener("click", e => {
    const sw = e.target.closest?.(".sw[role=switch]");
    if (!sw) return;
    const on = sw.getAttribute("aria-checked") !== "true";
    sw.setAttribute("aria-checked", on);
    sw.classList.remove("squash"); void sw.offsetWidth; sw.classList.add("squash");
    emit(sw, "fx:toggle", { checked: on });
  });


  /* ---------------------------------------------------------------------------
     Pill guide: in a [data-pills] group, a guide sits under the pressed pill.
     When you tap another, it first stretches to cover both, then settles on the
     new one, so the eye follows it.
  --------------------------------------------------------------------------- */
  function placeGuide(group, from) {
    let guide = group.querySelector(":scope > .guide");
    const fresh = !guide;
    if (fresh) { guide = document.createElement("i"); guide.className = "guide"; guide.setAttribute("aria-hidden", "true"); group.prepend(guide); }
    const on = group.querySelector(":scope > [aria-pressed=true]");
    if (!on) { guide.style.opacity = 0; return; }
    // offset* measurements ignore CSS transforms, so this works inside a menu
    // that is still growing open.
    const to = { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight };
    const set = b => Object.assign(guide.style, { opacity: 1, transform: `translate(${b.x}px, ${b.y}px)`, width: b.w + "px", height: b.h + "px" });
    const jump = b => { guide.style.transition = "none"; set(b); void guide.offsetWidth; guide.style.transition = ""; };
    if (from && !calm()) {
      if (fresh) jump(from);
      if (Math.abs(from.y - to.y) < 4) {
        const x = Math.min(from.x, to.x), w = Math.max(from.x + from.w, to.x + to.w) - x;
        set({ x, y: to.y, w, h: to.h });
        setTimeout(() => set(to), 170);
      } else set(to);
    } else if (fresh || !from) jump(to);
    else set(to);
  }
  /** Place the guide in every pill group inside `scope` (after a render). */
  function pills(scope = document) {
    scope.querySelectorAll("[data-pills]").forEach(g => placeGuide(g));
  }
  /** Call before re-rendering a pill group, then pass the result to settlePills. */
  function pillsBefore(group) {
    const guide = group?.querySelector(":scope > .guide");
    if (!guide || !guide.style.width) return null;
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(guide.style.transform);
    return m ? { x: +m[1], y: +m[2], w: parseFloat(guide.style.width), h: parseFloat(guide.style.height) } : null;
  }
  function settlePills(group, from) { if (group) placeGuide(group, from); }
  addEventListener("resize", () => pills());


  /* ---------------------------------------------------------------------------
     Velocity tilt: a card leans in the direction the pointer is moving, by how
     fast it moves, then rights itself on a spring.
  --------------------------------------------------------------------------- */
  const tilts = new Map();   // element -> { angle, velocity, target }: cards still moving
  // The pointer's last position is kept apart from the springs: a card that has
  // come to rest is dropped from `tilts`, and its speed must still be measurable
  // on the very next move.
  let lastPX = null, lastPT = 0;
  let tiltFrame = 0;
  function tiltLoop() {
    tiltFrame = 0;
    for (const [el, s] of tilts) {
      // a damped spring toward the target angle, while the target decays to rest
      s.velocity += (s.target - s.angle) * 0.18;
      s.velocity *= 0.72;
      s.angle += s.velocity;
      s.target *= 0.86;
      el.style.transform = `perspective(700px) rotateY(${(s.angle * 0.9).toFixed(2)}deg) rotateZ(${(s.angle * 0.22).toFixed(2)}deg)`;
      if (Math.abs(s.angle) < 0.02 && Math.abs(s.target) < 0.02) { el.style.transform = ""; tilts.delete(el); }
    }
    if (tilts.size) tiltFrame = requestAnimationFrame(tiltLoop);
  }
  document.addEventListener("pointermove", e => {
    const px = lastPX, pt = lastPT;
    lastPX = e.clientX; lastPT = e.timeStamp;
    if (!finePointer.matches || calm()) return;
    const el = e.target.closest?.("[data-tilt]");
    if (!el || px === null || e.timeStamp - pt > 120) return;   // no recent movement to measure
    const s = tilts.get(el) || { angle: 0, velocity: 0, target: 0 };
    const dt = Math.max(8, e.timeStamp - pt);
    const speed = (e.clientX - px) / dt;               // pixels per millisecond
    s.target = clamp(s.target + speed * 4, -9, 9);
    tilts.set(el, s);
    if (!tiltFrame) tiltFrame = requestAnimationFrame(tiltLoop);
  }, { passive: true });


  /* ---------------------------------------------------------------------------
     Jelly scroll: elements marked data-jelly lean a degree or two with scroll
     speed and wobble back, as if the page had a little give.
  --------------------------------------------------------------------------- */
  let lastY = scrollY, skew = 0, skewV = 0, jellyFrame = 0;
  function jellyLoop() {
    const v = scrollY - lastY;
    lastY = scrollY;
    const target = clamp(v * 0.06, -2.2, 2.2);
    skewV += (target - skew) * 0.2;
    skewV *= 0.7;
    skew += skewV;
    root.style.setProperty("--jelly", skew.toFixed(3) + "deg");
    if (Math.abs(skew) > 0.005 || Math.abs(v) > 0.5) jellyFrame = requestAnimationFrame(jellyLoop);
    else { jellyFrame = 0; root.style.setProperty("--jelly", "0deg"); }
  }
  addEventListener("scroll", () => {
    if (calm() || jellyFrame || !document.querySelector("[data-jelly]")) return;
    jellyFrame = requestAnimationFrame(jellyLoop);
  }, { passive: true });


  /* ---------------------------------------------------------------------------
     Flavour spin: <span data-spin="asks|listens|doubts">asks</span> becomes a
     reel that turns to the next word every few seconds, resizing to fit it.
  --------------------------------------------------------------------------- */
  function spin(el) {
    const words = el.dataset.spin.split("|");
    el.setAttribute("aria-label", words[0]);
    el.innerHTML = `<span class="reel" aria-hidden="true">${words.map(w => `<span>${w}</span>`).join("")}<span>${words[0]}</span></span>`;
    const reel = el.firstChild, items = [...reel.children];
    let i = 0;
    const fit = () => { const w = items[i].getBoundingClientRect().width; el.style.width = w ? w + "px" : ""; };
    setTimeout(fit, 50);
    setInterval(() => {
      if (calm() || document.hidden) { fit(); return; }
      i++;
      reel.style.transition = "";
      reel.style.transform = `translateY(${-i * 100 / items.length}%)`;
      fit();
      if (i === items.length - 1) {
        // the last item repeats the first: jump back without a seam
        setTimeout(() => { reel.style.transition = "none"; i = 0; reel.style.transform = "translateY(0)"; }, 900);
      }
    }, 2600);
  }
  document.querySelectorAll("[data-spin]").forEach(spin);


  /* ---------------------------------------------------------------------------
     Origin-aware menu: a [data-menu="id"] button opens #id, placed beside the
     button and growing out of the exact point that opened it.
  --------------------------------------------------------------------------- */
  let openMenu = null;
  function closeMenu() {
    if (!openMenu) return;
    const { menu, btn } = openMenu;
    menu.classList.remove("open");
    btn.setAttribute("aria-expanded", "false");
    setTimeout(() => { if (!menu.classList.contains("open")) menu.hidden = true; }, 220);
    openMenu = null;
  }
  function toggleMenu(btn, e) {
    const menu = document.getElementById(btn.dataset.menu);
    if (!menu) return;
    if (openMenu?.menu === menu) { closeMenu(); return; }
    closeMenu();
    menu.hidden = false;
    const b = btn.getBoundingClientRect(), m = menu.getBoundingClientRect();
    const below = b.bottom + m.height + 12 < innerHeight;
    const left = clamp(b.left + b.width / 2 - m.width / 2, 12, innerWidth - m.width - 12);
    const top = below ? b.bottom + 8 : b.top - m.height - 8;
    Object.assign(menu.style, { left: left + "px", top: top + "px" });
    // the origin: where the click landed, or the button's centre for keyboards
    const ox = (e?.clientX || b.left + b.width / 2) - left;
    const oy = (e?.clientY && e.detail ? e.clientY : below ? b.bottom : b.top) - top;
    menu.style.transformOrigin = `${ox}px ${oy}px`;
    setTimeout(() => menu.classList.add("open"), 16);
    btn.setAttribute("aria-expanded", "true");
    openMenu = { menu, btn };
    menu.querySelector("button,[tabindex]")?.focus({ preventScroll: true });
  }
  document.addEventListener("click", e => {
    const btn = e.target.closest?.("[data-menu]");
    if (btn) { toggleMenu(btn, e); return; }
    if (openMenu && !openMenu.menu.contains(e.target)) closeMenu();
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && openMenu) { openMenu.btn.focus(); closeMenu(); } });
  // Mobile browsers fire "resize" when the address bar slides; only a real
  // change of width should close the menu.
  let menuWidth = innerWidth;
  addEventListener("resize", () => { if (innerWidth !== menuWidth) { menuWidth = innerWidth; closeMenu(); } });


  /* ---------------------------------------------------------------------------
     Particles: one canvas over the page, used for scatter and bursts.
  --------------------------------------------------------------------------- */
  let canvas = null, ctx = null, particles = [], particleFrame = 0;
  function ensureCanvas() {
    if (canvas) return;
    canvas = document.createElement("canvas");
    canvas.className = "fx-canvas";
    canvas.setAttribute("aria-hidden", "true");
    document.body.appendChild(canvas);
    ctx = canvas.getContext("2d");
  }
  function sizeCanvas() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function particleLoop() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    particles = particles.filter(p => p.life > 0);
    for (const p of particles) {
      p.vx *= 0.985; p.vy = p.vy * 0.985 + p.g;
      p.x += p.vx; p.y += p.vy; p.life -= p.decay;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      if (p.shape === "diamond") {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.PI / 4 + p.spin * (1 - p.life));
        ctx.fillRect(-p.r, -p.r, p.r * 2, p.r * 2); ctx.restore();
      } else { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
    particleFrame = particles.length ? requestAnimationFrame(particleLoop) : 0;
    if (!particleFrame) ctx.clearRect(0, 0, innerWidth, innerHeight);
  }
  function launch(list) {
    ensureCanvas(); sizeCanvas();
    particles.push(...list);
    if (!particleFrame) particleFrame = requestAnimationFrame(particleLoop);
  }
  const accent = () => getComputedStyle(root).getPropertyValue("--accent").trim() || "#6e1423";
  const ink = el => getComputedStyle(el).color;

  /**
   * Dissolve an element into particles that drift up and away. The element is
   * faded out; returns a promise that settles when it has gone.
   */
  function scatter(el, { color, count = 160 } = {}) {
    if (calm()) { el.style.opacity = 0; return Promise.resolve(); }
    const r = el.getBoundingClientRect();
    const c = color || ink(el), a = accent();
    const list = [];
    for (let i = 0; i < count; i++) {
      const x = r.left + Math.random() * r.width, y = r.top + Math.random() * r.height;
      const lean = (x - (r.left + r.width / 2)) / (r.width || 1);
      list.push({ x, y, vx: lean * 2 + (Math.random() - 0.5) * 2.2, vy: -Math.random() * 2.6 - 0.4, g: 0.035,
        r: 0.8 + Math.random() * 1.8, life: 1, decay: 0.012 + Math.random() * 0.014,
        color: i % 7 ? c : a, shape: i % 5 ? "dot" : "diamond", spin: Math.random() * 6 });
    }
    launch(list);
    el.classList.add("scattering");
    return new Promise(res => setTimeout(res, 520));
  }

  /** A small celebratory burst at a point on screen. */
  function burst(x, y, { color, count = 26 } = {}) {
    if (calm()) return;
    const c = color || accent();
    launch(Array.from({ length: count }, (_, i) => {
      const t = (i / count) * Math.PI * 2, s = 1.6 + Math.random() * 2.4;
      return { x, y, vx: Math.cos(t) * s, vy: Math.sin(t) * s - 1, g: 0.06, r: 1 + Math.random() * 1.6,
        life: 1, decay: 0.022 + Math.random() * 0.02, color: c, shape: i % 3 ? "dot" : "diamond", spin: 4 };
    }));
  }


  /* ---------------------------------------------------------------------------
     Liquid heart: a heart that fills with a rising, sloshing liquid when you
     press it, and bursts. Emits "fx:heart" with { on }.
  --------------------------------------------------------------------------- */
  const HEART = "M12 21s-7.6-4.6-9.6-9.2C.9 8.3 3 4.5 6.6 4.5c2.1 0 3.6 1.2 4.4 2.6.8-1.4 2.3-2.6 4.4-2.6 3.6 0 5.7 3.8 4.2 7.3C19.6 16.4 12 21 12 21z";
  let heartId = 0;
  /** Markup for a liquid heart button. */
  function heartHTML(on, label, attrs = "") {
    const id = "hc" + (++heartId);
    return `<button class="heart" type="button" aria-pressed="${!!on}" aria-label="${label}" ${attrs}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><defs><clipPath id="${id}"><path d="${HEART}"/></clipPath></defs>
      <g clip-path="url(#${id})"><g class="liquid"><path class="wave" d="M-24 14 q6 -3 12 0 t12 0 t12 0 t12 0 t12 0 V30 H-24z"/></g></g>
      <path class="outline" d="${HEART}"/></svg></button>`;
  }
  document.addEventListener("click", e => {
    const h = e.target.closest?.(".heart");
    if (!h) return;
    const on = h.getAttribute("aria-pressed") !== "true";
    h.setAttribute("aria-pressed", on);
    if (on) {
      const r = h.getBoundingClientRect();
      setTimeout(() => burst(r.left + r.width / 2, r.top + r.height / 2), 380);
    }
    emit(h, "fx:heart", { on });
  });


  /* ---------------------------------------------------------------------------
     Button to progress: the button itself becomes the progress bar for the
     work it started, then shows it is done.
       const p = FX.progress(btn); p.set(0.4, "Finding rivals"); await p.done();
  --------------------------------------------------------------------------- */
  function progress(btn) {
    const width = btn.getBoundingClientRect().width;
    btn.style.width = width + "px";
    btn.disabled = true;
    btn.classList.add("to-progress");
    btn.setAttribute("aria-busy", "true");
    const original = btn.innerHTML;
    btn.innerHTML = `<span class="pb-fill"></span><span class="pb-label"></span>`;
    const fill = btn.firstChild, label = btn.lastChild;
    return {
      set(fraction, text) {
        fill.style.transform = `scaleX(${clamp(fraction, 0, 1)})`;
        if (text != null) label.textContent = text;
      },
      done(text = "Done") {
        fill.style.transform = "scaleX(1)";
        label.textContent = text;
        btn.classList.add("complete");
        return new Promise(res => setTimeout(res, calm() ? 0 : 380));
      },
      restore() {
        btn.classList.remove("to-progress", "complete");
        btn.innerHTML = original; btn.disabled = false; btn.style.width = "";
        btn.removeAttribute("aria-busy");
      },
    };
  }


  /* ---------------------------------------------------------------------------
     Skeleton handoff: the skeleton already on screen fades out as the real
     content fades in, so loading hands over rather than jumps.
  --------------------------------------------------------------------------- */
  function handoff(el, render) {
    if (calm()) { render(); return Promise.resolve(); }
    el.classList.add("handing");
    return new Promise(res => setTimeout(() => {
      render();
      el.classList.remove("handing");
      el.classList.add("handed");
      setTimeout(() => el.classList.remove("handed"), 900);
      res();
    }, 260));
  }


  /* ---------------------------------------------------------------------------
     Page road: a winding road down the left of a list, passing a milestone at
     each item, that draws itself as you scroll down the page.
  --------------------------------------------------------------------------- */
  let roads = [];
  // Redraw a road when its list changes height (a section opens, fonts load).
  const roadWatch = new ResizeObserver(entries => {
    for (const e of entries) {
      const h = Math.round(e.contentRect.height);
      if (e.target._roadH !== h) { e.target._roadH = h; clearTimeout(e.target._roadT); e.target._roadT = setTimeout(() => road(e.target), 120); }
    }
  });
  function road(list) {
    if (!list._roadWatched) { list._roadWatched = true; list._roadH = Math.round(list.getBoundingClientRect().height); roadWatch.observe(list); }
    list.querySelector(":scope > .road")?.remove();
    const items = [...list.children].filter(n => n.tagName === "LI");
    if (items.length < 2) return;
    const box = list.getBoundingClientRect();
    const gutter = parseFloat(getComputedStyle(list).paddingLeft) || 40;
    const x0 = gutter * 0.42, swing = Math.min(10, gutter * 0.22);
    const stops = items.map(li => {
      const r = (li.querySelector(".num") || li).getBoundingClientRect();
      return r.top - box.top + Math.min(r.height, 60) / 2;
    });
    const end = box.height - 30;
    let d = `M ${x0} ${stops[0] - 40}`;
    const points = [...stops, end];
    for (let i = 0; i < points.length - 1; i++) {
      const y0 = i ? points[i] : stops[0] - 40, y1 = points[i + 1], side = i % 2 ? -1 : 1;
      d += ` C ${x0 + swing * side} ${y0 + (y1 - y0) * 0.35}, ${x0 - swing * side} ${y0 + (y1 - y0) * 0.65}, ${x0} ${y1}`;
    }
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "road");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("width", gutter); svg.setAttribute("height", box.height);
    const maskId = "rm" + Math.random().toString(36).slice(2, 7);
    svg.innerHTML = `<defs><mask id="${maskId}" maskUnits="userSpaceOnUse"><path class="road-draw" d="${d}" pathLength="1" stroke="#fff" stroke-width="22" fill="none"/></mask></defs>
      <g mask="url(#${maskId})"><path d="${d}" class="road-bed"/><path d="${d}" class="road-edge"/><path d="${d}" class="road-line"/></g>
      ${stops.map((y, i) => `<g class="mile" style="--i:${i}"><circle cx="${x0}" cy="${y}" r="7"/><circle cx="${x0}" cy="${y}" r="2.6" class="mile-dot"/></g>`).join("")}`;
    list.prepend(svg);
    roads = roads.filter(r => r.list.isConnected && r.list !== list);
    roads.push({ list, draw: svg.querySelector(".road-draw"), miles: [...svg.querySelectorAll(".mile")], stops });
    paveRoads();
  }
  function paveRoads() {
    for (const r of roads) {
      if (!r.list.isConnected) continue;
      const box = r.list.getBoundingClientRect();
      // how far the reading line (60% down the screen) has travelled through the list
      const reach = innerHeight * 0.6 - box.top;
      const p = calm() ? 1 : clamp(reach / box.height, 0, 1);
      r.draw.style.strokeDasharray = "1";
      r.draw.style.strokeDashoffset = String(1 - p);
      r.miles.forEach((m, i) => m.classList.toggle("on", calm() || reach >= r.stops[i]));
    }
  }
  addEventListener("scroll", () => requestAnimationFrame(paveRoads), { passive: true });

  return { calm, closeMenu, scatter, burst, heartHTML, progress, handoff, road, pills, pillsBefore, settlePills, spin };
})();
