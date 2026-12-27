"use strict";

// Set up the small header before the first paint. The unenhanced page
// keeps navigation, the sample and both complete comparisons in view.
document.documentElement.classList.add("enhanced");
// Let the stylesheet handle fallback if the local font is unavailable.
document.fonts.load('500 16px "Rethink Sans"').catch(() => {});
document.addEventListener("DOMContentLoaded", () => {
  setupSignature();
  // The legal pages share this file but have none of the parts below.
  if (!document.getElementById("compare")) return;
  setupMenu();
  setupSample();
  setupSavings();
  setupRush();
  setupJourney();
  setupHero();
  setupGlass();
  setupCipher();
  setupSealing();
});

const still = matchMedia("(prefers-reduced-motion: reduce)");

function whenSeen(elements, amount, seen, left) {
  const watcher = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        seen(entry.target);
        if (!left) watcher.unobserve(entry.target);
      } else if (left) left(entry.target);
    }
  }, { threshold: amount });
  elements.forEach(element => watcher.observe(element));
}

function setupSignature() {
  whenSeen(document.querySelectorAll(".signature"), .4, element => element.classList.add("seen"));
}


// The queue leans a little towards the pointer, and rests when out of view.
function setupHero() {
  const hero = document.querySelector(".hero");
  const vaults = hero.querySelector(".vaults");
  whenSeen([hero], .1, () => hero.classList.add("live"), () => hero.classList.remove("live"));
  // A small tilt follows one finger. Leave vertical scrolling and pinch zoom to the browser.
  let finger = null;
  const loadedAt = performance.now() + 1800;
  function rest() {
    finger = null;
    vaults.style.setProperty("--lean-x", 0);
    vaults.style.setProperty("--lean-y", 0);
  }
  vaults.addEventListener("pointerdown", e => {
    if (e.pointerType !== "touch" || still.matches || performance.now() < loadedAt) return;
    if (!e.isPrimary) return rest();
    finger = { id: e.pointerId, x: e.clientX, y: e.clientY };
    vaults.setPointerCapture(e.pointerId);
  });
  vaults.addEventListener("pointermove", e => {
    if (finger?.id !== e.pointerId || still.matches) return;
    const dx = e.clientX - finger.x;
    const dy = e.clientY - finger.y;
    if (Math.abs(dy) > Math.abs(dx) || Math.abs(dx) < 4) return;
    const tilt = Math.max(-.7, Math.min(.7, dx / 100));
    vaults.style.setProperty("--lean-x", tilt);
    vaults.style.setProperty("--lean-y", tilt * .35);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    vaults.addEventListener(type, e => { if (e.pointerId === finger?.id) rest(); });
  }
  still.addEventListener("change", rest);
  hero.addEventListener("pointermove", event => {
    if (event.pointerType === "touch" || still.matches) return;
    vaults.style.setProperty("--lean-x", (event.clientX / innerWidth * 2 - 1).toFixed(3));
    vaults.style.setProperty("--lean-y", (event.clientY / innerHeight * 2 - 1).toFixed(3));
  });
  hero.addEventListener("pointerleave", () => {
    vaults.style.setProperty("--lean-x", 0);
    vaults.style.setProperty("--lean-y", 0);
  });
}

function setupGlass() {
  const panels = document.querySelectorAll(".glass");
  whenSeen(panels, .35, panel => panel.classList.add("seen"));
  panels.forEach(panel => panel.addEventListener("pointermove", event => {
    const box = panel.getBoundingClientRect();
    panel.style.setProperty("--x", event.clientX - box.left + "px");
    panel.style.setProperty("--y", event.clientY - box.top + "px");
  }));
}

const hex = () => "0123456789abcdef"[Math.floor(Math.random() * 16)];

// Hidden amounts keep changing a few characters at a time while they are in view.
function setupCipher() {
  const lines = document.querySelectorAll(".encryption div, .cipher");
  let visible = false;
  whenSeen([document.querySelector(".collection")], .05, () => { visible = true; }, () => { visible = false; });
  setInterval(() => {
    if (!visible || still.matches || document.hidden) return;
    for (const line of lines) {
      const text = Array.from(line.textContent);
      // Leave the 0x at the front of every value alone.
      const places = text.flatMap((c, i) => /[0-9a-f]/.test(c) && text[i + 1] !== "x" ? i : []);
      for (let n = 0; n < Math.ceil(places.length / 12); n++) text[places[Math.floor(Math.random() * places.length)]] = hex();
      line.textContent = text.join("");
    }
  }, 160);
}

// One sample amount is locked, used while locked, and opened again.
// Everything is already on the page, so stopping early only shows the end.
function setupSealing() {
  const panel = document.getElementById("sealing");
  const find = selector => panel.querySelector(selector);
  const [ask, sent, times, answer, paid] = ["#ask", "#sent", "#times", "#answer", "#paid"].map(find);
  const wall = find(".public-side"), rule = find(".rule"), traveller = find(".traveller");
  const parts = [...panel.querySelectorAll(".amount > *, .row"), rule];
  const codes = Array.from(panel.querySelectorAll(".zones .code"), element => [element, element.textContent]);
  let run = 0, played = false;

  const show = (...elements) => elements.forEach(element => element.classList.remove("waiting"));
  const pause = ms => new Promise(done => setTimeout(done, ms));
  // On a phone the steps are stacked, so each one waits until it is on screen,
  // but never for so long that an amount stays hidden.
  const reached = element => Promise.race([new Promise(done => whenSeen([element], .6, done)), pause(12000)]);

  // Characters settle from left to right until the real code is showing.
  async function settle(element, ms, mine) {
    const final = codes.find(([one]) => one === element)[1];
    const start = performance.now();
    for (let part = 0; part < 1 && mine === run;) {
      part = Math.min(1, (performance.now() - start) / ms);
      const fixed = 2 + Math.floor(part * (final.length - 2));
      element.textContent = Array.from(final, (c, i) => i < fixed || c === "…" ? c : hex()).join("");
      await pause(45);
    }
    if (mine === run) element.textContent = final;
  }

  async function travel(from, to, side) {
    const origin = panel.getBoundingClientRect(), a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    const at = box => `translate(${box.left - origin.left - 15}px, ${box.top - origin.top - 9}px)`;
    traveller.textContent = from.textContent;
    const trip = traveller.animate([{ transform: at(a), visibility: "visible" }, { transform: at(b), visibility: "visible" }], { duration: 1100, easing: "cubic-bezier(.5,0,.2,1)" });
    setTimeout(() => wall.classList.add(side), 430);
    setTimeout(() => wall.classList.remove(side), 640);
    await trip.finished.catch(() => {});
  }

  function finish() {
    run++;
    traveller.getAnimations().forEach(trip => trip.cancel());
    codes.forEach(([element, text]) => { element.textContent = text; });
    show(...parts);
    panel.classList.remove("playing");
  }

  async function play() {
    finish();
    const mine = run;
    const steps = [
      () => { show(find("#ask .plain")); return pause(900); },
      () => { show(find("#ask .code"), find("#ask .icon")); return settle(find("#ask .code"), 850, mine); },
      () => Promise.all([pause(350), reached(sent)]),
      () => travel(find("#ask .code"), find("#sent .code"), "crossing-in"),
      () => { show(sent); return pause(450); },
      () => { show(times); return pause(650); },
      () => { show(rule); return pause(450); },
      () => reached(answer),
      () => { show(answer); return settle(find("#answer .code"), 1300, mine); },
      () => Promise.all([pause(400), reached(find("#paid .code"))]),
      () => travel(find("#answer .code"), find("#paid .code"), "crossing-out"),
      () => { show(find("#paid .code")); return pause(600); },
      () => { show(find("#paid .plain"), find("#paid .icon")); return pause(400); }
    ];
    panel.classList.add("playing");
    parts.forEach(part => part.classList.add("waiting"));
    for (const step of steps) {
      await step();
      if (mine !== run) return;
    }
    finish();
  }

  whenSeen([ask], .9, () => { if (!played && !still.matches) { played = true; play(); } });
  whenSeen([panel], 0, () => {}, finish);
  find("#replay").addEventListener("click", async () => {
    played = true;
    // The button can be far below the first step, so go back there first.
    const box = ask.getBoundingClientRect(), header = document.querySelector("header").offsetHeight;
    if (box.top < header || box.bottom > innerHeight) ask.scrollIntoView({ block: "center" });
    await reached(ask);
    play();
  });
  still.addEventListener("change", () => { if (still.matches) finish(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) finish(); });
}

// One round travels from block to block as the visitor scrolls. The arrows are
// measured from the blocks, so they stay joined at every width.
function setupJourney() {
  const journey = document.querySelector(".journey");
  const steps = Array.from(journey.querySelectorAll(".step"));
  const box = journey.querySelector(".cancelled");
  const make = (name, attributes, parent) => {
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const key in attributes) element.setAttribute(key, attributes[key]);
    parent.append(element);
    return element;
  };
  const flow = make("svg", { class: "flow", "aria-hidden": "true" }, journey);
  const links = steps.slice(1).map(() => ({
    track: make("path", { class: "track" }, flow),
    trace: make("path", { class: "trace" }, flow),
    head: make("path", { class: "head" }, flow)
  }));
  const branch = make("path", { class: "branch" }, flow);
  const branchHead = make("path", { class: "branch-head" }, flow);
  const token = make("g", { class: "token" }, flow);
  make("circle", { r: 7 }, token);
  make("circle", { r: 2.5 }, token);
  let first, last, down, shown = 0, frame;

  function measure() {
    const origin = journey.getBoundingClientRect();
    down = getComputedStyle(journey).flexDirection === "column";
    const blocks = steps.map(step => {
      // offset sizes ignore the small lift of a block that is not lit yet.
      const cube = step.querySelector(".cube"), place = step.getBoundingClientRect();
      const width = parseFloat(getComputedStyle(cube).width), height = width * 136 / 96;
      const x = place.left - origin.left, y = place.top - origin.top + (down ? -14 : 0);
      return { x, y, width, height, middle: x + width / 2, level: y + height * .62 };
    });
    links.forEach((link, i) => {
      const from = blocks[i], to = blocks[i + 1];
      let path, head;
      if (down) {
        const end = to.y + to.height * .1;
        path = `M${from.middle} ${from.y + from.height * .9}V${end}`;
        head = `M${from.middle - 5} ${end - 6}l5 6 5-6`;
      } else {
        const start = from.x + from.width + 8, end = to.x - 10, rise = from.level - to.level;
        const run = Math.min(rise * 2, (end - start) * .6), bend = start + (end - start - run) / 2;
        path = `M${start} ${from.level}H${bend}L${bend + run} ${to.level}H${end}`;
        head = `M${end - 6} ${to.level - 5}l6 5-6 5`;
      }
      link.track.setAttribute("d", path);
      link.trace.setAttribute("d", path);
      link.head.setAttribute("d", head);
      link.length = link.trace.getTotalLength();
      link.trace.style.strokeDasharray = link.length + " " + (link.length + 4);
    });
    const closed = blocks[1], target = box.getBoundingClientRect();
    const left = target.left - origin.left, middle = target.top - origin.top + 34;
    if (down) branch.setAttribute("d", `M${closed.middle} ${middle}H${left - 7}`);
    else {
      const gutter = closed.x - 13, leave = closed.y + closed.height * .8;
      branch.setAttribute("d", `M${closed.x + closed.width * .06} ${leave}L${gutter + 4} ${leave + 6}Q${gutter} ${leave + 8} ${gutter} ${leave + 13}V${middle - 8}Q${gutter} ${middle} ${gutter + 8} ${middle}H${left - 7}`);
    }
    branchHead.setAttribute("d", `M${left - 13} ${middle - 5}l6 5-6 5`);
    first = blocks[0].level;
    last = blocks[3].level;
    draw(shown);
  }

  function draw(progress) {
    steps.forEach((step, i) => step.classList.toggle("on", progress > 0 && progress >= i / 3 - .004));
    links.forEach((link, i) => {
      const part = Math.min(1, Math.max(0, progress * 3 - i));
      link.trace.style.strokeDashoffset = link.length * (1 - part);
      link.trace.style.opacity = part ? 1 : 0;
      link.head.classList.toggle("lit", part > .98);
    });
    const at = Math.min(2, Math.floor(progress * 3)), part = progress * 3 - at;
    const point = links[at].trace.getPointAtLength(links[at].length * part);
    token.setAttribute("transform", `translate(${point.x} ${point.y})`);
    // The round passes behind each block instead of jumping over it.
    token.style.opacity = Math.max(0, Math.min(1, part * 9, (1 - part) * 9));
  }

  function wanted() {
    if (still.matches) return 1;
    const top = journey.getBoundingClientRect().top;
    const travelled = down ? innerHeight * .62 - top - first : innerHeight * .74 - top - last;
    return Math.min(1, Math.max(0, travelled / (down ? last - first : innerHeight * .42)));
  }

  function follow() {
    frame = 0;
    const goal = wanted(), gap = goal - shown;
    shown = Math.abs(gap) < .002 || still.matches ? goal : shown + gap * .14;
    draw(shown);
    if (shown !== goal) frame = requestAnimationFrame(follow);
  }
  const wake = () => { if (!frame) frame = requestAnimationFrame(follow); };

  measure();
  new ResizeObserver(() => { measure(); wake(); }).observe(journey);
  addEventListener("scroll", wake, { passive: true });
  still.addEventListener("change", wake);
  wake();
}

function setupSavings() {
  const buttons = document.querySelectorAll(".saving-switch button");
  const screens = [
    ["140.000000", "Chen has saved 140 test dollars. Follow a request for 40 to see what happens to the other 100.", [["Untouched savings", "100.000000"], ["Planned request", "40.000000"]]],
    ["100.000000", "Only the requested 40 is set aside. The rest stays available in the pool while the round runs.", [["Untouched savings", "100.000000"], ["Waiting for settlement", "40.000000"]]],
    ["122.968750", "The pool is short of cash. The unused part of the request rejoins the untouched 100. Chen can request it again.", [["Returned to savings", "22.968750"], ["Ready to collect", "16.964722"], ["Exit fee", "0.066528"]]]
  ];
  buttons.forEach((button, index) => button.addEventListener("click", () => {
    const [total, explanation, rows] = screens[index];
    buttons.forEach(item => item.setAttribute("aria-pressed", String(item === button)));
    document.getElementById("saved-total").textContent = total;
    document.getElementById("saved-explain").textContent = explanation;
    document.querySelector(".saving-track div").style.width = Number(total) / 140 * 100 + "%";
    document.getElementById("saved-split").replaceChildren(...rows.map(([title, amount]) => {
      const row = document.createElement("div");
      const term = document.createElement("dt");
      const value = document.createElement("dd");
      term.textContent = title;
      value.textContent = amount;
      row.append(term, value);
      return row;
    }));
  }));
}

function setupMenu() {
  const menu = document.querySelector(".menu");
  const navigation = document.getElementById("navigation");
  const start = document.querySelector("header [data-dashboard]");
  const smallScreen = matchMedia("(max-width: 940px)");

  function closeMenu() {
    menu.setAttribute("aria-expanded", "false");
  }

  function arrangeLinks() {
    closeMenu();
    // Keep the tab order consistent with the visible order on each screen.
    if (smallScreen.matches) menu.after(navigation);
    else start.before(navigation);
  }

  arrangeLinks();
  smallScreen.addEventListener("change", arrangeLinks);
  menu.addEventListener("click", () => {
    menu.setAttribute("aria-expanded", String(menu.getAttribute("aria-expanded") !== "true"));
  });
  document.addEventListener("click", event => {
    if (!menu.contains(event.target)) closeMenu();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
      closeMenu();
      menu.focus();
    }
  });
}

function setupSample() {
  const toggle = document.getElementById("toggle");
  const amounts = document.getElementById("amounts");
  toggle.addEventListener("click", () => {
    const covered = amounts.classList.toggle("covered");
    if (!covered) amounts.querySelectorAll(".value").forEach(reveal);
    toggle.setAttribute("aria-expanded", String(!covered));
    toggle.querySelector("span").textContent = covered ? "Show my numbers" : "Hide my numbers";
    toggle.querySelector("use").setAttribute("href", covered ? "#unlock" : "#lock");
  });
}

// Cipher text settles into the number from left to right.
function reveal(value) {
  const final = value.dataset.final || (value.dataset.final = value.textContent);
  if (still.matches) return;
  const start = performance.now();
  (function step(now) {
    const settled = Math.floor((now - start) / 420 * (final.length + 1));
    value.textContent = Array.from(final, (c, i) => i < settled || c === "." ? c : hex()).join("");
    if (settled < final.length) requestAnimationFrame(step);
    else value.textContent = final;
  })(start);
}

function setupRush() {
  const compare = document.getElementById("compare");
  const charts = compare.querySelector(".charts");
  const run = document.getElementById("run");
  const result = document.getElementById("result");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  // Amounts and shares that count up with the level of their own vault.
  const counters = Array.from(charts.querySelectorAll("li"), item => {
    const paid = item.querySelector(".paid"), share = item.querySelector(".percentage");
    return { item, fill: item.querySelector(".fill"), parts: [paid, share].map(element => {
      const node = element.lastChild;
      return { element, node, text: node.data, number: parseFloat(node.data) };
    }) };
  }).filter(counter => counter.parts[0].number > 0);
  const head = () => {
    const header = document.querySelector("header");
    return getComputedStyle(header).position === "sticky" ? header.offsetHeight : 0;
  };
  let running = false;
  let asked = false;
  let ran = false;
  let timer;
  let lastStart = -Infinity;
  if (reduced.matches) charts.classList.remove("idle");

  function showBothPools() {
    const top = document.getElementById("rush-title").getBoundingClientRect().top;
    const bottom = charts.getBoundingClientRect().bottom;
    const buttonTop = run.getBoundingClientRect().top;
    const cover = head();
    if (bottom + 12 <= innerHeight && buttonTop >= cover) return false;
    // Align to a complete heading or, on a short screen, the whole control.
    const spare = innerHeight - cover - (bottom - top);
    const distance = Math.round((spare >= 32 ? top - Math.min(40, spare - 16) : buttonTop - 12) - cover);
    const before = scrollY;
    window.scrollBy(0, distance);
    // True only while a smooth scroll is still on its way.
    return Math.abs(distance) > 1 && scrollY === before && !still.matches;
  }

  function count() {
    if (!running) return;
    for (const { fill, parts } of counters) {
      const full = parseFloat(getComputedStyle(fill.parentElement).height) * parts[1].number / 100;
      const reached = Math.min(1, parseFloat(getComputedStyle(fill).height) / full);
      for (const part of parts) {
        const places = (part.text.split(".")[1] || "").replace(/\D/g, "").length;
        part.node.data = reached > .995 ? part.text : (part.number * reached).toFixed(places) + (part.text.endsWith("%") ? "%" : "");
      }
    }
    requestAnimationFrame(count);
  }

  function finishRush() {
    if (!running) return;
    clearTimeout(timer);
    for (const { parts } of counters) for (const part of parts) {
      part.node.data = part.text;
      part.element.classList.remove("counting");
    }
    charts.classList.remove("idle", "running");
    run.removeAttribute("aria-disabled");
    run.classList.add("again");
    run.querySelector("use").setAttribute("href", "#retry");
    run.querySelector("span").textContent = "Run it again";
    // Read the outcome aloud only when the visitor asked for it.
    if (asked) result.textContent = Array.from(charts.children, chart =>
      chart.querySelector("h3").textContent + ". " + chart.querySelector(".gap").textContent
    ).join(". ");
    running = false;
  }

  function startRush(byVisitor = true) {
    if (running) asked = asked || byVisitor;
    if (running || performance.now() - lastStart < 350) return;
    asked = byVisitor;
    if (byVisitor) showBothPools();
    running = ran = true;
    lastStart = performance.now();
    run.setAttribute("aria-disabled", "true");
    result.textContent = "";
    if (reduced.matches) {
      finishRush();
      return;
    }

    // Commit empty meters before starting both sides on the same frame.
    charts.classList.add("idle");
    charts.getBoundingClientRect();
    for (const { parts } of counters) for (const part of parts) part.element.classList.add("counting");
    charts.classList.replace("idle", "running");
    requestAnimationFrame(count);
    // Bound the wait if the browser cancels an animation.
    timer = setTimeout(finishRush, 3800);
  }

  charts.querySelector(".blind .gap strong").addEventListener("animationend", finishRush);
  run.addEventListener("click", () => startRush());
  // Someone who only scrolls past still sees the rush play once.
  // A short screen can never show most of the charts, so ask for less there.
  whenSeen([charts], Math.min(.7, innerHeight / charts.offsetHeight * .6), () => { if (!ran && !still.matches) startRush(false); });
  document.querySelectorAll("[data-start]").forEach(link => {
    link.addEventListener("click", event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      link.closest("dialog")?.close();
      if (location.hash !== link.hash) history.pushState(null, "", link.hash);
      run.focus({ preventScroll: true });
      ran = true;
      const travelling = showBothPools();
      // Arrive first, then play. The timer covers a scroll that never ends.
      let started = false;
      const play = () => { if (!started) { started = true; startRush(); } };
      if (!travelling) return play();
      addEventListener("scrollend", play, { once: true });
      setTimeout(play, 1400);
    });
  });
  reduced.addEventListener("change", () => {
    if (reduced.matches) {
      charts.classList.remove("idle");
      finishRush();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) finishRush();
  });
}
