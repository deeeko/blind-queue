"use strict";

// Set up the small header before the first paint. The unenhanced page
// keeps navigation, the sample and savings example in view.
document.documentElement.classList.add("enhanced");
// Let the stylesheet handle fallback if the local font is unavailable.
document.fonts.load('500 16px "Rethink Sans"').catch(() => {});
document.addEventListener("DOMContentLoaded", () => {
  setupSignature();
  // The legal pages share this file but have none of the parts below.
  if (!document.getElementById("compare")) return;
  setupMenu();
  setupPace();
  setupSavings();
  setupHero();
  setupGlass();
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

function setupPace() {
  const buttons = document.querySelectorAll(".personal-example button");
  buttons.forEach((button, i) => button.addEventListener("click", () => {
    const weekly = [25, 50, 75][i];
    const saved = weekly * 4;
    buttons.forEach(item => item.setAttribute("aria-pressed", String(item === button)));
    document.getElementById("pace-result").textContent = 600 / weekly + " weekly contributions from zero";
    document.getElementById("pace-total").textContent = saved.toFixed(2);
    document.getElementById("pace-left").textContent = (600 - saved).toFixed(2);
    document.querySelector(".personal-example .saving-track div").style.width = saved / 6 + "%";
  }));
}

function setupSavings() {
  const buttons = document.querySelectorAll("#compare .saving-switch button");
  const screens = [
    ["100.000000", "You have 100 in flexible savings. A separate goal holds 400.", [["Other goal", "400.000000"], ["Planned request", "40.000000"]]],
    ["60.000000", "40 is set aside for settlement. Nothing has reached your wallet yet.", [["Other goal", "400.000000"], ["Pending", "40.000000"]]],
    ["60.000000", "Collect the payout into your confidential wallet. Converting to public tokens is a separate step.", [["Other goal", "400.000000"], ["Ready to collect", "39.843750"], ["Exit fee", "0.156250"]]]
  ];
  buttons.forEach((button, index) => button.addEventListener("click", () => {
    const [total, explanation, rows] = screens[index];
    buttons.forEach(item => item.setAttribute("aria-pressed", String(item === button)));
    document.getElementById("saved-total").textContent = total;
    document.getElementById("saved-explain").textContent = explanation;
    document.querySelector("#compare .saving-track div").style.width = Number(total) / 100 * 100 + "%";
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
document.addEventListener('DOMContentLoaded', () => {
  if (!('IntersectionObserver' in window)) return
  const steps = new IntersectionObserver(entries => {
    for (const {target,isIntersecting} of entries) if (isIntersecting) {
      target.classList.add('draw')
      steps.unobserve(target)
    }
  }, {threshold:0.25})
  document.querySelectorAll('.personal-steps li').forEach(step => steps.observe(step))
})
