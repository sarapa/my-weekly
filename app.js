"use strict";

const STORAGE_KEY = "my-weekly";
const SCHEMA_VERSION = 1;

let state = null;
let storageError = null;
let currentScreen = "week";
let currentWeek = 1;
let pendingProgram = null;

const app = document.getElementById("app");
const bottomNav = document.getElementById("bottom-nav");

function esc(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function icon(name) {
  const paths = {
    week: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
    progress: '<path d="M4 19V5m0 14h17M8 15l3-4 3 2 5-6"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M10.5 2.6h3l.3 2.6 1.7.7 2.1-1.6 2.1 2.1-1.6 2.1.7 1.7 2.6.3v3l-2.6.3-.7 1.7 1.6 2.1-2.1 2.1-2.1-1.6-1.7.7-.3 2.6h-3l-.3-2.6-1.7-.7-2.1 1.6-2.1-2.1 1.6-2.1-.7-1.7-2.6-.3v-3l2.6-.3.7-1.7-1.6-2.1 2.1-2.1 2.1 1.6 1.7-.7Z"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/>'
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths[name]}</svg>`;
}

function appIcon() {
  return `<img class="app-icon" src="icons/icon.svg" alt="My Weekly">`;
}

function mascot() {
  return `<div class="mascot"><div class="mascot-bubble">${appIcon()}</div></div>`;
}

function closeDialog() {
  const dialog = document.getElementById("app-dialog");
  if (!dialog) return;
  dialog.remove();
  if (history.state?.overlay === "dialog") history.back();
}

// A dialog with onConfirm is a destructive confirmation; without it, a plain notice.
function showDialog({ title, body, action = "OK", onConfirm }) {
  document.getElementById("app-dialog")?.remove();
  history.pushState({ overlay: "dialog" }, "");
  const dialog = document.createElement("div");
  dialog.id = "app-dialog";
  dialog.className = "dialog-scrim";
  dialog.innerHTML = `<section class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
    <div class="dialog-icon">${appIcon()}</div>
    <h2 id="dialog-title">${title}</h2>
    <div class="dialog-body">${body}</div>
    <div class="dialog-actions">${onConfirm ? '<button type="button" class="text-button" data-dialog-cancel>Abbrechen</button>' : ""}<button type="button" class="${onConfirm ? "danger" : "primary"}" data-dialog-confirm>${action}</button></div>
  </section>`;
  dialog.addEventListener("click", event => {
    if (event.target === dialog || event.target.closest("[data-dialog-cancel]")) closeDialog();
    if (event.target.closest("[data-dialog-confirm]")) {
      closeDialog();
      onConfirm?.();
    }
  });
  document.body.append(dialog);
  dialog.querySelector("[data-dialog-confirm]").focus();
}

function parseLocalDate(iso) {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(iso);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  if (date.getFullYear() !== Number(match[1]) || date.getMonth() !== Number(match[2]) - 1 || date.getDate() !== Number(match[3])) return null;
  return date;
}

function toIso(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function addDays(date, days) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

// The current week's Monday and the four following ones.
function mondayOptions() {
  const today = new Date();
  const monday = addDays(today, -((today.getDay() + 6) % 7));
  return Array.from({ length: 5 }, (_, i) => addDays(monday, i * 7));
}

function formatDate(date, options) {
  return new Intl.DateTimeFormat("de-DE", options).format(date);
}

function formatWeekRange(weekNumber) {
  const start = addDays(parseLocalDate(state.startDate), (weekNumber - 1) * 7);
  const end = addDays(start, 6);
  const startMonth = start.getMonth() === end.getMonth() ? "" : ` ${formatDate(start, { month: "short" })}`;
  return `${start.getDate()}.${startMonth}–${end.getDate()}. ${formatDate(end, { month: "short" })}`;
}

function validateProgram(program) {
  if (!program || typeof program !== "object") return "Die Datei enthält kein Programm.";
  if (program.formatVersion !== 1) return "Die Formatversion wird nicht unterstützt. Erforderlich ist 1.";
  if (typeof program.name !== "string" || !program.name.trim()) return "Der Programmname fehlt oder ist leer.";
  if (!Array.isArray(program.weeks) || program.weeks.length !== 10) return "Das Programm muss genau 10 Wochen enthalten.";

  for (let i = 0; i < 10; i++) {
    const week = program.weeks[i];
    if (!week || week.week !== i + 1) return `Woche ${i + 1} fehlt oder ist nicht korrekt nummeriert.`;
    if (!week.dailies || !Array.isArray(week.dailies.exercises) || week.dailies.exercises.length < 1 || week.dailies.exercises.length > 2) {
      return `Woche ${i + 1}: 1 oder 2 Daily-Übungen sind erforderlich.`;
    }
    if (!week.core || !Number.isInteger(week.core.rounds) || week.core.rounds < 1 || week.core.rounds > 5) {
      return `Woche ${i + 1}: Core-Runden müssen eine ganze Zahl von 1 bis 5 sein.`;
    }
    if (!Array.isArray(week.core.exercises) || week.core.exercises.length < 1) {
      return `Woche ${i + 1}: mindestens eine Core-Übung ist erforderlich.`;
    }
    for (const exercise of [...week.dailies.exercises, ...week.core.exercises]) {
      if (!exercise || typeof exercise.name !== "string" || !exercise.name.trim()) return `Woche ${i + 1}: ein Übungsname ist leer.`;
      if (typeof exercise.target !== "string" || !exercise.target.trim()) return `Woche ${i + 1}: ein Ziel fehlt oder ist leer.`;
    }
  }
  return null;
}

// Returns undefined for invalid JSON.
function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch (_) {
    return undefined;
  }
}

function validateStoredState(data) {
  if (!data || data.schemaVersion !== SCHEMA_VERSION) {
    return "Ungültige gespeicherte Datenstruktur.";
  }
  if (typeof data.startDate !== "string" || !parseLocalDate(data.startDate)) {
    return "Das gespeicherte Startdatum ist ungültig.";
  }
  if (parseLocalDate(data.startDate).getDay() !== 1) {
    return "Das gespeicherte Startdatum ist kein Montag.";
  }
  const programError = validateProgram(data.program);
  if (programError) return `Das gespeicherte Programm ist ungültig: ${programError}`;
  if (!data.progress || typeof data.progress !== "object") {
    return "Die gespeicherten Fortschrittsdaten sind ungültig.";
  }
  return null;
}

function readStoredState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === null) return null;
  const data = parseJson(raw);
  storageError = data === undefined ? "Die gespeicherten Daten sind nicht lesbar." : validateStoredState(data);
  return storageError ? null : data;
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function ensureWeekProgress(weekNumber) {
  if (!state.progress[weekNumber]) {
    state.progress[weekNumber] = {
      dailies: Array(6).fill(null),
      core: [
        { completedRounds: 0, loggedOn: null },
        { completedRounds: 0, loggedOn: null }
      ]
    };
  }
}

function daysSinceStart() {
  // Rounding absorbs the 23- and 25-hour days around DST changes.
  return Math.round((new Date().setHours(12, 0, 0, 0) - parseLocalDate(state.startDate)) / 86400000);
}

function getCurrentWeek() {
  return Math.min(10, Math.max(1, Math.floor(daysSinceStart() / 7) + 1));
}

function isFutureWeek(weekNumber) {
  return daysSinceStart() < (weekNumber - 1) * 7;
}

function countWeek(weekNumber) {
  const progress = state.progress[weekNumber];
  const { rounds } = state.program.weeks[weekNumber - 1].core;
  return {
    dailies: progress ? progress.dailies.filter(Boolean).length : 0,
    cores: progress ? progress.core.filter(core => core.completedRounds === rounds).length : 0
  };
}

function screenFromHash() {
  const screen = location.hash.slice(1);
  return ["week", "progress", "settings"].includes(screen) ? screen : "week";
}

function render() {
  document.querySelectorAll(".bottom-nav button").forEach(button => button.classList.toggle("active", button.id === `nav-${currentScreen}`));
  bottomNav.hidden = !state || !!storageError;
  if (storageError) {
    renderStorageError();
    return;
  }
  if (!state) {
    renderSetup();
    return;
  }
  if (currentScreen === "week") renderWeek();
  if (currentScreen === "progress") renderProgress();
  if (currentScreen === "settings") renderSettings();
}

function renderSetup() {
  app.innerHTML = `
    <section class="panel">
      ${mascot()}
      <h2 class="screen-title">Programm laden</h2>
      <label class="file-picker card">
        <span class="file-picker-title">Programmdatei</span>
        <input id="program-file" type="file" accept="application/json,.json">
      </label>
      ${pendingProgram ? `
        <label class="field card"><span>Start</span>
          <select id="start-monday">${mondayOptions().map(monday => `<option value="${toIso(monday)}">${formatDate(monday, { day: "numeric", month: "short", year: "numeric" })}</option>`).join("")}</select>
        </label>
      ` : ""}
      <button id="start-program" type="button" class="primary full" ${pendingProgram ? "" : "disabled"}>Start</button>
    </section>`;

  document.getElementById("program-file").addEventListener("change", event => loadProgramFile(event.target.files[0]));
  document.getElementById("start-program").addEventListener("click", startProgram);
}

function renderStorageError() {
  app.innerHTML = `
    <section class="panel">
      ${mascot()}
      <h2 class="screen-title">Gespeicherte Daten unlesbar</h2>
      <div class="error-list"><ul><li>${esc(storageError)}</li></ul></div>
      <p class="reassurance">Dein aktuelles Programm bleibt unverändert.</p>
      <button id="reset-storage" type="button" class="danger full">Zurücksetzen</button>
    </section>`;
  document.getElementById("reset-storage").addEventListener("click", confirmReset);
}

function showFileError(message) {
  showDialog({
    title: "Datei nicht geladen",
    body: `<p>Diese Datei ist kein gültiges Programm:</p><div class="error-list"><ul><li>${esc(message)}</li></ul></div><p class="reassurance">Dein aktuelles Programm bleibt unverändert.</p>`
  });
}

async function loadProgramFile(file) {
  if (!file) return;
  let text;
  try {
    text = await file.text();
  } catch (_) {
    showFileError("Die Datei konnte nicht gelesen werden.");
    return;
  }
  const program = parseJson(text);
  const error = program === undefined ? "Die Datei enthält kein gültiges JSON." : validateProgram(program);
  if (error) {
    showFileError(error);
    return;
  }
  pendingProgram = program;
  renderSetup();
}

function startProgram() {
  const startDate = document.getElementById("start-monday").value;
  state = { schemaVersion: SCHEMA_VERSION, program: pendingProgram, startDate, progress: {} };
  saveState();
  pendingProgram = null;
  currentWeek = getCurrentWeek();
  currentScreen = "week";
  render();
}

function renderWeek() {
  ensureWeekProgress(currentWeek);
  const week = state.program.weeks[currentWeek - 1];
  const progress = state.progress[currentWeek];
  const readOnly = isFutureWeek(currentWeek);
  const dayNames = ["Mo", "Di", "Mi", "Do", "Fr", "Sa"];
  let dailyHtml = "";
  progress.dailies.forEach((date, index) => {
    const done = date !== null;
    const dailyLabel = readOnly ? `${dayNames[index]} · Gesperrt` : done ? `${dayNames[index]} · Erledigt` : dayNames[index];
    dailyHtml += `<div class="daily-toggle-wrap"><button type="button" class="daily-toggle ${done ? "done" : ""} ${readOnly ? "locked" : ""}" data-daily="${index}" aria-label="${dailyLabel}" ${readOnly ? "disabled" : ""}>${readOnly ? icon("lock") : done ? icon("check") : ""}</button><span>${dayNames[index]}</span></div>`;
  });

  let coreHtml = "";
  for (let index = 0; index < 2; index++) {
    const core = progress.core[index];
    const complete = core.completedRounds === week.core.rounds;
    coreHtml += `
      <div class="core-row ${complete ? "complete" : ""} ${readOnly ? "locked" : ""}">
        <strong>Core ${index + 1}</strong>
        <div class="core-controls">
          ${readOnly ? `<button type="button" class="round-button" aria-label="Runde abziehen" disabled>−</button><span class="round-count">${core.completedRounds} / ${week.core.rounds}<small>Runden</small></span><button type="button" class="round-button add-round" aria-label="Runde mehr" disabled>+</button><span class="locked-caption">${icon("lock")} Gesperrt</span>` : complete ? `<span class="core-complete-count">${core.completedRounds} / ${week.core.rounds} ${icon("check")} Erledigt</span><button type="button" class="round-button undo-round" data-core-minus="${index}" aria-label="Runde abziehen">−</button>` : `<button type="button" class="round-button" data-core-minus="${index}" aria-label="Runde abziehen" ${core.completedRounds === 0 ? "disabled" : ""}>−</button><span class="round-count">${core.completedRounds} / ${week.core.rounds}<small>Runden</small></span><button type="button" class="round-button add-round" data-core-plus="${index}" aria-label="Runde mehr" ${core.completedRounds >= week.core.rounds ? "disabled" : ""}>+</button>`}
        </div>
      </div>`;
  }

  const counts = countWeek(currentWeek);
  app.innerHTML = `
    <section class="panel">
      ${mascot()}
      <div class="week-head">
        <button id="week-prev" class="round-button" type="button" aria-label="Vorherige Woche" ${currentWeek === 1 ? "disabled" : ""}>‹</button>
        <div class="week-title"><h2>Woche ${currentWeek}</h2><span>${formatWeekRange(currentWeek)}</span></div>
        <button id="week-next" class="round-button" type="button" aria-label="Nächste Woche" ${currentWeek === 10 ? "disabled" : ""}>›</button>
      </div>
      <section class="card">
        <div class="card-heading"><h2>Daily</h2><span class="count mint-count">${counts.dailies} / 6</span></div>
        <div class="exercise-list">${week.dailies.exercises.map(exercise => `<div class="exercise-row"><span>${esc(exercise.name)}</span><span class="target">${esc(exercise.target)}</span></div>`).join("")}</div>
        <div class="session-grid">${dailyHtml}</div>
      </section>
      <section class="card core-card">
        <div class="card-heading"><h2>Core · ${week.core.rounds} Runden</h2><span class="count blue-count">${counts.cores} / 2</span></div>
        <div class="exercise-list">${week.core.exercises.map(exercise => `<div class="exercise-row"><span>${esc(exercise.name)}</span><span class="target">${esc(exercise.target)}</span></div>`).join("")}</div>
        <div class="core-list">${coreHtml}</div>
      </section>
    </section>`;

  document.getElementById("week-prev").addEventListener("click", () => { currentWeek--; render(); });
  document.getElementById("week-next").addEventListener("click", () => { currentWeek++; render(); });
  document.querySelectorAll("[data-daily]").forEach(button => button.addEventListener("click", () => toggleDaily(Number(button.dataset.daily))));
  document.querySelectorAll("[data-core-plus]").forEach(button => button.addEventListener("click", () => changeCore(Number(button.dataset.corePlus), 1)));
  document.querySelectorAll("[data-core-minus]").forEach(button => button.addEventListener("click", () => changeCore(Number(button.dataset.coreMinus), -1)));
}

function toggleDaily(index) {
  const { dailies } = state.progress[currentWeek];
  dailies[index] = dailies[index] ? null : toIso(new Date());
  saveState();
  render();
}

function changeCore(index, amount) {
  const { rounds } = state.program.weeks[currentWeek - 1].core;
  const core = state.progress[currentWeek].core[index];
  core.completedRounds += amount;
  core.loggedOn = core.completedRounds === rounds ? toIso(new Date()) : null;
  saveState();
  render();
}

function renderProgress() {
  const actualWeek = getCurrentWeek();
  let dailyTotal = 0;
  let coreTotal = 0;
  let weekList = "";
  for (let weekNumber = 1; weekNumber <= 10; weekNumber++) {
    const { dailies, cores } = countWeek(weekNumber);
    dailyTotal += dailies;
    coreTotal += cores;
    const complete = dailies === 6 && cores === 2;
    const locked = isFutureWeek(weekNumber);
    weekList += `<button type="button" class="week-list-row ${complete ? "done" : ""}" data-progress-week="${weekNumber}"><span class="week-row-title">Woche ${weekNumber} · ${formatWeekRange(weekNumber)}${weekNumber === actualWeek ? '<small class="current-tag">Aktuelle Woche</small>' : ""}</span><span class="week-row-count">${locked ? `${icon("lock")} Gesperrt` : complete ? `8 / 8 ${icon("check")}` : `${dailies + cores} / 8`}</span></button>`;
  }
  const completed = dailyTotal + coreTotal;
  const ratio = completed / 80;
  const percent = Math.round(ratio * 100);
  const fillPercent = `${(Math.pow(ratio, 0.7) * 100).toFixed(1)}%`;
  app.innerHTML = `
    <section class="panel">
      <h2 class="screen-title">Fortschritt</h2>
      <div class="progress-ring-wrap"><div class="progress-ring" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}" aria-label="Fortschritt" style="--fill-pct:${fillPercent}">
        <svg class="progress-ring-svg" viewBox="0 0 160 160" aria-hidden="true"><circle class="progress-ring-track" cx="80" cy="80" r="73"></circle><circle class="progress-ring-progress" cx="80" cy="80" r="73" pathLength="100" stroke-dasharray="100 100" stroke-dashoffset="${100 - ratio * 100}" transform="rotate(-90 80 80)"></circle></svg>
        <div class="progress-disc"><span>${percent}%</span></div>${appIcon()}
      </div></div>
      <div class="progress-stats">
        <div class="stat-tile daily-stat"><strong>Daily</strong><span>${dailyTotal} / 60</span></div>
        <div class="stat-tile core-stat"><strong>Core</strong><span>${coreTotal} / 20</span></div>
      </div>
      <p class="overall-total">${completed} von 80 erledigt</p>
      <section class="card">
        <h2>Wochen</h2>
        <div class="week-list">${weekList}</div>
      </section>
    </section>`;
  document.querySelectorAll("[data-progress-week]").forEach(button => button.addEventListener("click", () => {
    currentWeek = Number(button.dataset.progressWeek);
    currentScreen = "week";
    render();
  }));
}

function renderSettings() {
  app.innerHTML = `
    <section class="panel">
      <h2 class="screen-title">Einstellungen</h2>
      <section class="card settings-list">
        <div class="settings-row"><span>Programm</span><strong>${esc(state.program.name)}</strong></div>
        <button id="reset" type="button" class="settings-row danger-row"><span><strong>Zurücksetzen</strong><small>Löscht Programm und Fortschritt</small></span><span aria-hidden="true">›</span></button>
      </section>
      <div class="settings-icon">${appIcon()}</div>
    </section>`;
  document.getElementById("reset").addEventListener("click", confirmReset);
}

function confirmReset() {
  showDialog({
    title: "Alles zurücksetzen?",
    body: "<p>Programm und Fortschritt werden auf diesem Gerät gelöscht. Das kann nicht rückgängig gemacht werden.</p>",
    action: "Zurücksetzen",
    onConfirm: () => {
      localStorage.removeItem(STORAGE_KEY);
      state = null;
      storageError = null;
      pendingProgram = null;
      currentScreen = "week";
      currentWeek = 1;
      render();
    }
  });
}

for (const screen of ["week", "progress", "settings"]) {
  const button = document.getElementById(`nav-${screen}`);
  button.innerHTML = icon(screen);
  button.addEventListener("click", () => {
    history.pushState(null, "", `#${screen}`);
    currentScreen = screen;
    render();
  });
}

window.addEventListener("popstate", () => {
  if (document.getElementById("app-dialog")) {
    closeDialog();
    return;
  }
  currentScreen = screenFromHash();
  render();
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape") closeDialog();
});

navigator.storage?.persist?.().catch(() => {});
navigator.serviceWorker?.register("sw.js").catch(() => {});
state = readStoredState();
if (state) {
  currentWeek = getCurrentWeek();
  currentScreen = screenFromHash();
}
render();
