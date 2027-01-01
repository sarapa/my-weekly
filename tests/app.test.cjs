const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const weekdays = ["Mo", "Di", "Mi", "Do", "Fr", "Sa"];

function renderApp() {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const startDate = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, "0")}-${String(monday.getDate()).padStart(2, "0")}`;
  const appState = {
    schemaVersion: 1,
    program: {
      formatVersion: 1,
      name: "Testprogramm",
      weeks: Array.from({ length: 10 }, (_, index) => ({
        week: index + 1,
        dailies: { exercises: [{ name: "Daily", target: "1" }] },
        core: { rounds: 1, exercises: [{ name: "Core", target: "1" }] }
      }))
    },
    startDate,
    progress: {}
  };
  const elements = new Map();
  const getElementById = id => {
    if (!elements.has(id)) {
      elements.set(id, {
        hidden: false,
        innerHTML: "",
        classList: { add() {}, remove() {} },
        listeners: new Map(),
        addEventListener(event, listener) {
          this.listeners.set(event, listener);
        }
      });
    }
    return elements.get(id);
  };
  const dailyListeners = new Map();
  const document = {
    getElementById(id) {
      return id === "app-dialog" ? null : getElementById(id);
    },
    querySelectorAll(selector) {
      if (selector !== "[data-daily]") return [];
      return [...getElementById("app").innerHTML.matchAll(/<button type="button" class="daily-toggle[^\"]*" data-daily="(\d+)"[^>]*>/g)]
        .map(([, index]) => ({
          dataset: { daily: index },
          addEventListener(event, listener) {
            if (event === "click") dailyListeners.set(Number(index), listener);
          }
        }));
    },
    createElement() {
      throw new Error("Unexpected confirmation dialog");
    },
    addEventListener() {}
  };
  const RealDate = Date;
  class FixedDate extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [now]));
    }

    static now() {
      return now.getTime();
    }
  }
  const context = {
    Date: FixedDate,
    document,
    history: { pushState() {} },
    localStorage: { getItem: () => JSON.stringify(appState), setItem() {} },
    location: { hash: "" },
    navigator: {
      storage: { persist: async () => {} },
      serviceWorker: { register: async () => {} }
    },
    window: { addEventListener() {} }
  };

  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8"), context);
  return {
    app: getElementById("app"),
    elements,
    clickDaily(index) {
      const listener = dailyListeners.get(index);
      assert.ok(listener, `Daily ${index} should have a click handler`);
      listener();
    }
  };
}

function visibleDailyLabels(html) {
  return [...html.matchAll(/<div class="daily-toggle-wrap">[\s\S]*?<span>(.*?)<\/span><\/div>/g)]
    .map(([, label]) => label);
}

test("current-week Daily slots use weekday abbreviations", () => {
  const { app } = renderApp();

  assert.deepEqual(visibleDailyLabels(app.innerHTML), weekdays);
  for (const weekday of weekdays) {
    assert.match(app.innerHTML, new RegExp(`aria-label="${weekday}"`));
  }
});

test("app screens use the updated icon instead of inline kitten artwork", () => {
  const { app, elements } = renderApp();
  const assertUpdatedIcon = () => {
    assert.match(app.innerHTML, /<img\b[^>]*src="icons\/icon\.svg"/);
    assert.doesNotMatch(app.innerHTML, /<svg class="kitten-art/);
  };

  assertUpdatedIcon();
  elements.get("nav-progress").listeners.get("click")();
  assertUpdatedIcon();
  elements.get("nav-settings").listeners.get("click")();
  assertUpdatedIcon();
});

test("Dailies can be marked multiple times and toggled off without confirmation", () => {
  const { app, clickDaily } = renderApp();

  clickDaily(0);
  clickDaily(1);

  assert.match(app.innerHTML, /<span class="count mint-count">2 \/ 6<\/span>/);
  assert.deepEqual(visibleDailyLabels(app.innerHTML), weekdays);

  clickDaily(0);

  assert.match(app.innerHTML, /<span class="count mint-count">1 \/ 6<\/span>/);
  assert.deepEqual(visibleDailyLabels(app.innerHTML), weekdays);
});

test("future week hides the three indicators and keeps Daily slots locked", () => {
  const { app, elements } = renderApp();
  elements.get("week-next").listeners.get("click")();

  assert.doesNotMatch(app.innerHTML, /Vorschau|Aktuelle Woche|Nur ansehen|current-week-pill|week-notice/);
  assert.deepEqual(visibleDailyLabels(app.innerHTML), weekdays);
  const dailyButtons = [...app.innerHTML.matchAll(/<button\b[^>]*class="daily-toggle[^"]*"[^>]*>/g)];
  assert.equal(dailyButtons.length, 6);
  assert.ok(dailyButtons.every(([button]) => /\sdisabled(?:\s|>)/.test(button)));
});
