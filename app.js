"use strict";

const STORAGE_KEY = "sticky-dailies";
const SCHEMA_VERSION = 1;

let state = null;
let storageError = null;
let currentScreen = "week";
let currentWeek = 1;
let pendingProgram = null;

const app = document.getElementById("app");
const bottomNav = document.getElementById("bottom-nav");
const sampleBanner = document.getElementById("sample-banner");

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
    settings: '<path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.5.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.5-.9l-1.7.6-1.4-2.4 1.4-1.1a7 7 0 0 1 0-1.8l-1.4-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.5-.9l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.5.9l1.7-.6 1.4 2.4-1.4 1.1a7 7 0 0 1 0 1.8Z"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/>',
    alert: '<path d="M12 3 2.8 19h18.4L12 3Z"/><path d="M12 9v4m0 3h.01"/>'
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths[name] || ""}</svg>`;
}

function kitten(pose = "sitting") {
  return `<svg class="kitten-art kitten-${pose}" viewBox="0 0 96 96" role="img" aria-label="Kätzchen">
    <path class="kitten-line" d="M22 66c-8 3-10 11-5 15 5 4 12 0 13-5M28 37 24 19l17 10m27 8 4-18-17 10"/>
    <path class="kitten-face" d="M25 42c0-14 10-24 23-24s23 10 23 24v11c0 15-10 25-23 25S25 68 25 53V42Z"/>
    <path class="kitten-line" d="M36 48h.1m23 0h.1m-13 8 2 2 2-2m-4 2c-2 4-6 5-9 3m13-3c2 4 6 5 9 3M26 54l-12-2m12 7-12 2m58-7 12-2m-12 7 12 2"/>
    <path class="kitten-line kitten-body" d="M31 75c2 9 8 13 17 13s15-4 17-13"/>
  </svg>`;
}

function mascot(status = "", pose = "sitting") {
  return `<div class="mascot"><div class="mascot-bubble">${kitten(pose)}</div>${status ? `<div class="status-pill">${status}</div>` : ""}</div>`;
}

function closeDialog() {
  const dialog = document.getElementById("app-dialog");
  if (!dialog) return;
  dialog.remove();
  if (history.state?.overlay === "dialog") history.back();
}

function showDialog({ title, body, action = "OK", danger = false, pose = "sitting", cancel = true, onConfirm }) {
  document.getElementById("app-dialog")?.remove();
  history.pushState({ ...history.state, screen: currentScreen, overlay: "dialog" }, "", location.href);
  const dialog = document.createElement("div");
  dialog.id = "app-dialog";
  dialog.className = "dialog-scrim";
  dialog.innerHTML = `<section class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
    <div class="dialog-kitten">${kitten(pose)}</div>
    <h2 id="dialog-title">${title}</h2>
    <div class="dialog-body">${body}</div>
    <div class="dialog-actions">${cancel ? '<button type="button" class="text-button" data-dialog-cancel>Abbrechen</button>' : ""}<button type="button" class="${danger ? "danger" : "primary"}" data-dialog-confirm>${action}</button></div>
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

function isoFromParts(year, month, day) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function todayParts(date = new Date()) {
  return isoFromParts(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

function dateSerial(iso) {
  const date = parseLocalDate(iso);
  if (!date) return NaN;
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}

function addDaysIso(iso, days) {
  const date = parseLocalDate(iso);
  date.setDate(date.getDate() + days);
  return isoFromParts(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

function mondayForDate(date) {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  const offset = (copy.getDay() + 6) % 7;
  copy.setDate(copy.getDate() - offset);
  return isoFromParts(copy.getFullYear(), copy.getMonth() + 1, copy.getDate());
}

function mondayOptions() {
  const now = new Date();
  const todayMonday = isoFromParts(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const weekMonday = mondayForDate(now);
  const first = addDaysIso(weekMonday, -63);
  const options = [];
  let start = first;
  for (let i = 0; i < 18; i++) {
    options.push(start);
    start = addDaysIso(start, 7);
  }
  if (now.getDay() === 1) {
    const firstMonday = addDaysIso(weekMonday, -63);
    options.length = 0;
    for (let i = 0; i < 18; i++) {
      options.push(addDaysIso(firstMonday, i * 7));
    }
  }
  return options;
}

function defaultMonday() {
  const now = new Date();
  if (now.getDay() === 1) return todayParts(now);
  return mondayForDate(now);
}

function formatMondayIso(iso) {
  const date = parseLocalDate(iso);
  return new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function formatWeekRange(startIso, weekNumber) {
  const start = parseLocalDate(startIso);
  const serial = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate()) / 86400000;
  const weekStart = new Date((serial + (weekNumber - 1) * 7) * 86400000);
  const weekEnd = new Date(weekStart.getTime() + 6 * 86400000);
  const startDay = weekStart.getUTCDate();
  const endDay = weekEnd.getUTCDate();
  const startMonth = new Intl.DateTimeFormat("de-DE", { month: "short" }).format(new Date(Date.UTC(weekStart.getUTCFullYear(), weekStart.getUTCMonth(), weekStart.getUTCDate(), 12)));
  const endMonth = new Intl.DateTimeFormat("de-DE", { month: "short" }).format(new Date(Date.UTC(weekEnd.getUTCFullYear(), weekEnd.getUTCMonth(), weekEnd.getUTCDate(), 12)));
  if (weekStart.getUTCMonth() === weekEnd.getUTCMonth()) {
    return `Woche ${weekNumber} · ${startDay}.–${endDay}. ${endMonth}`;
  }
  return `Woche ${weekNumber} · ${startDay}. ${startMonth}–${endDay}. ${endMonth}`;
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

function readStoredState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.schemaVersion !== SCHEMA_VERSION || typeof parsed.program !== "object" || parsed.program === null) {
      throw new Error("Ungültige gespeicherte Datenstruktur.");
    }
    if (typeof parsed.startDate !== "string" || !parseLocalDate(parsed.startDate)) {
      throw new Error("Das gespeicherte Startdatum ist ungültig.");
    }
    if (parseLocalDate(parsed.startDate).getDay() !== 1) {
      throw new Error("Das gespeicherte Startdatum ist kein Montag.");
    }
    const storedProgramError = validateProgram(parsed.program);
    if (storedProgramError) throw new Error(`Das gespeicherte Programm ist ungültig: ${storedProgramError}`);
    if (!parsed.progress || typeof parsed.progress !== "object") {
      throw new Error("Die gespeicherten Fortschrittsdaten sind ungültig.");
    }
    return parsed;
  } catch (error) {
    storageError = error instanceof Error ? error.message : "Die gespeicherten Daten sind nicht lesbar.";
    return null;
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function ensureWeekProgress(weekNumber) {
  if (!state.progress[weekNumber]) {
    const week = state.program.weeks[weekNumber - 1];
    state.progress[weekNumber] = {
      dailies: Array(6).fill(null),
      core: [
        { completedRounds: 0, loggedOn: null },
        { completedRounds: 0, loggedOn: null }
      ]
    };
  }
}

function getCurrentWeek() {
  if (!state) return 1;
  const today = todayParts();
  const difference = dateSerial(today) - dateSerial(state.startDate);
  if (difference < 0) return 1;
  const elapsed = Math.floor(difference / 7) + 1;
  return Math.min(10, elapsed);
}

function isBeforeStart() {
  if (!state) return false;
  return dateSerial(todayParts()) < dateSerial(state.startDate);
}

function isFutureWeek(weekNumber) {
  if (!state) return false;
  const todaySerial = dateSerial(todayParts());
  const startSerial = dateSerial(state.startDate);
  const weekStartSerial = startSerial + (weekNumber - 1) * 7;
  return todaySerial < weekStartSerial;
}

function canLogWeek(weekNumber) {
  if (!state) return false;
  if (isBeforeStart()) return false;
  if (getCurrentWeek() === 10 && dateSerial(todayParts()) >= dateSerial(state.startDate) + 63) return true;
  return !isFutureWeek(weekNumber) && weekNumber <= getCurrentWeek();
}

function setScreen(screen) {
  currentScreen = screen;
  document.querySelectorAll(".bottom-nav button").forEach(button => button.classList.remove("active"));
  const active = document.getElementById(`nav-${screen}`);
  if (active) active.classList.add("active");
  render();
}

function setSampleBanner() {
  sampleBanner.hidden = !state || state.program.sample !== true;
}

function render() {
  setSampleBanner();
  document.querySelectorAll(".bottom-nav button").forEach(button => button.classList.toggle("active", button.id === `nav-${currentScreen}`));
  bottomNav.hidden = !state || !!storageError;
  if (storageError) {
    renderStorageError();
    return;
  }
  if (!state) {
    renderSetup(false);
    return;
  }
  if (currentScreen === "week") renderWeek();
  if (currentScreen === "progress") renderProgress();
  if (currentScreen === "settings") renderSettings();
}

function renderSetup(isNewProgramLoading = false) {
  bottomNav.hidden = true;
  app.innerHTML = `
    <section class="panel">
      ${mascot(pendingProgram ? "Programm bereit" : "Lade dein Programm", "waving")}
      <h2 class="screen-title">Programm laden</h2>
      <label class="file-picker card">
        <span class="file-picker-title">Programmdatei</span>
        <input id="program-file" type="file" accept="application/json,.json">
        ${pendingProgram ? `<span class="program-name">${esc(pendingProgram.name)}</span>` : '<span class="muted">JSON-Datei auswählen</span>'}
      </label>
      ${pendingProgram ? `
        <label class="field card"><span>Start</span><select id="start-monday">${mondayOptions().map(iso => `<option value="${iso}" ${iso === defaultMonday() ? "selected" : ""}>${esc(formatMondayIso(iso))}</option>`).join("")}</select></label>
      ` : ""}
      <a class="sample-download" href="sample-program.json" download="sample-program.json">Beispielprogramm herunterladen</a>
      ${pendingProgram ? '<button id="start-program" type="button" class="primary full">Start</button>' : '<button type="button" class="primary full" disabled>Start</button>'}
    </section>`;

  document.getElementById("program-file").addEventListener("change", event => loadProgramFile(event.target.files[0], false));
  const startButton = document.getElementById("start-program");
  if (startButton) startButton.addEventListener("click", startProgram);
}

function renderStorageError() {
  app.innerHTML = `
    <section class="panel">
      ${mascot("Die Daten machen mir Sorgen", "worried")}
      <h2 class="screen-title">Gespeicherte Daten unlesbar</h2>
      <div class="error-list"><ul><li>${esc(storageError)}</li></ul></div>
      <p class="reassurance">Dein aktuelles Programm bleibt unverändert.</p>
      <button id="reset-storage" type="button" class="danger full">Zurücksetzen</button>
    </section>`;
  document.getElementById("reset-storage").addEventListener("click", confirmReset);
}

async function loadProgramFile(file, replacing) {
  if (!file) return;
  try {
    const text = await file.text();
    let program;
    try { program = JSON.parse(text); }
    catch (error) { throw new Error("Die Datei enthält kein gültiges JSON."); }
    const validationError = validateProgram(program);
    if (validationError) throw new Error(validationError);

    pendingProgram = program;
    pendingProgram.replacing = replacing;
    if (replacing) {
      renderReplaceProgramChoice();
    } else {
      renderSetup(false);
    }
  } catch (error) {
    showDialog({
      title: "Datei nicht geladen",
      body: `<p>Diese Datei ist kein gültiges Programm:</p><div class="error-list"><ul><li>${esc(error.message)}</li></ul></div><p class="reassurance">Dein aktuelles Programm bleibt unverändert.</p>`,
      pose: "confused",
      cancel: false
    });
  }
}

function renderReplaceProgramChoice() {
  history.pushState({ ...history.state, screen: "settings", overlay: "replace" }, "", location.href);
  app.innerHTML = `
    <div class="sheet-scrim">
      <section class="bottom-sheet" role="dialog" aria-modal="true" aria-labelledby="replace-title">
        <h2 id="replace-title">Programm ersetzen?</h2>
        <div class="summary-well"><strong>${esc(pendingProgram.name)}</strong><span>Start: <select id="replace-monday">${mondayOptions().map(iso => `<option value="${iso}" ${iso === defaultMonday() ? "selected" : ""}>${esc(formatMondayIso(iso))}</option>`).join("")}</select></span></div>
        <p class="warning-line">${icon("alert")} Dein aktuelles Programm und dein gesamter Fortschritt werden gelöscht.</p>
        <button id="confirm-replace" type="button" class="primary full">Ersetzen</button>
        <button id="cancel-replace" type="button" class="text-button full">Abbrechen</button>
      </section>
    </div>`;
  bottomNav.hidden = true;
  document.getElementById("confirm-replace").addEventListener("click", () => {
    const monday = document.getElementById("replace-monday").value;
    state = { schemaVersion: SCHEMA_VERSION, program: pendingProgram, startDate: monday, progress: {} };
    delete pendingProgram.replacing;
    saveState();
    pendingProgram = null;
    currentWeek = 1;
    currentScreen = "week";
    bottomNav.hidden = false;
    render();
  });
  document.getElementById("cancel-replace").addEventListener("click", () => {
    history.back();
    pendingProgram = null;
    bottomNav.hidden = false;
    currentScreen = "settings";
    render();
  });
}

function startProgram() {
  if (!pendingProgram) return;
  const monday = document.getElementById("start-monday").value;
  state = { schemaVersion: SCHEMA_VERSION, program: pendingProgram, startDate: monday, progress: {} };
  delete pendingProgram.replacing;
  saveState();
  pendingProgram = null;
  currentWeek = getCurrentWeek();
  currentScreen = "week";
  bottomNav.hidden = false;
  render();
}

function renderWeek() {
  if (currentWeek < 1) currentWeek = 1;
  if (currentWeek > 10) currentWeek = 10;
  ensureWeekProgress(currentWeek);
  const week = state.program.weeks[currentWeek - 1];
  const progress = state.progress[currentWeek];
  const readOnly = !canLogWeek(currentWeek);
  const today = todayParts();
  const actualWeek = getCurrentWeek();
  const isCurrent = currentWeek === actualWeek;
  const beforeStart = isBeforeStart();
  const future = isFutureWeek(currentWeek);
  const finished = dateSerial(today) >= dateSerial(state.startDate) + 70;
  const weekStart = addDaysIso(state.startDate, (currentWeek - 1) * 7);
  const dailiesDoneToday = isCurrent && progress.dailies.some(date => date === today);
  const weekTitle = formatWeekRange(state.startDate, currentWeek).split(" · ")[1];
  let dailyHtml = "";
  progress.dailies.forEach((date, index) => {
    const done = date !== null;
    dailyHtml += `<div class="daily-toggle-wrap"><button type="button" class="daily-toggle ${done ? "done" : ""} ${readOnly ? "locked" : ""}" data-daily="${index}" aria-label="${readOnly ? "Gesperrt" : done ? `Tag ${index + 1} erledigt` : `Tag ${index + 1}`}" ${readOnly ? "disabled" : ""}>${readOnly ? icon("lock") : done ? icon("check") : ""}</button><span>${readOnly ? "Gesperrt" : done ? `Tag ${index + 1} · Erledigt` : `Tag ${index + 1}`}</span></div>`;
  });

  let coreHtml = "";
  for (let index = 0; index < 2; index++) {
    const exercise = week.core.exercises[index % week.core.exercises.length];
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

  const dailyCount = progress.dailies.filter(Boolean).length;
  const coreCount = progress.core.filter(core => core.completedRounds === week.core.rounds).length;
  const daysUntilStart = Math.max(0, dateSerial(state.startDate) - dateSerial(today));
  const mascotStatus = beforeStart
    ? `Los geht's am ${esc(formatMondayIso(state.startDate))} · noch ${daysUntilStart} Tage`
    : future
      ? `Vorschau · ab ${esc(formatMondayIso(weekStart))}`
      : dailiesDoneToday
        ? "Daily heute erledigt ✓"
        : finished && currentWeek === 10 ? "Geschafft!" : "";
  const pose = beforeStart ? "stretching" : future ? "peeking" : finished && currentWeek === 10 ? "trophy" : "sitting";

  app.innerHTML = `
    <section class="panel">
      ${mascot(mascotStatus, pose)}
      <div class="week-head">
        <button id="week-prev" class="round-button" type="button" aria-label="Vorherige Woche" ${currentWeek === 1 ? "disabled" : ""}>‹</button>
        <div class="week-title"><h2>Woche ${currentWeek}</h2><span>${esc(weekTitle)}</span>${!isCurrent ? '<button id="current-week" class="current-week-pill" type="button">Aktuelle Woche</button>' : ""}</div>
        <button id="week-next" class="round-button" type="button" aria-label="Nächste Woche" ${currentWeek === 10 ? "disabled" : ""}>›</button>
      </div>
      ${future && !beforeStart ? `<p class="week-notice">${icon("lock")} Nur ansehen – diese Woche hat noch nicht begonnen.</p>` : ""}
      <section class="card">
        <div class="card-heading"><h2>Daily</h2><span class="count mint-count">${dailyCount} / 6</span></div>
        <div class="exercise-list">${week.dailies.exercises.map(exercise => `<div class="exercise-row"><span>${esc(exercise.name)}</span><span class="target">${esc(exercise.target)}</span></div>`).join("")}</div>
        <div class="session-grid">${dailyHtml}</div>
      </section>
      <section class="card core-card"><div class="card-heading"><h2>Core · ${week.core.rounds} Runden</h2><span class="count blue-count">${coreCount} / 2</span></div><div class="exercise-list">${week.core.exercises.map(exercise => `<div class="exercise-row"><span>${esc(exercise.name)}</span><span class="target">${esc(exercise.target)}</span></div>`).join("")}</div><div class="core-list">${coreHtml}</div></section>
      <p class="weekly-total">Diese Woche: <strong>${dailyCount + coreCount} von 8</strong> erledigt</p>
      ${finished && currentWeek === 10 ? '<button id="new-program" type="button" class="primary full">Neues Programm laden</button><p class="muted centered">Alle Wochen bleiben bearbeitbar.</p>' : ""}
    </section>`;

  document.getElementById("week-prev").addEventListener("click", () => { currentWeek--; render(); });
  document.getElementById("week-next").addEventListener("click", () => { currentWeek++; render(); });
  document.getElementById("current-week")?.addEventListener("click", () => { currentWeek = getCurrentWeek(); render(); });
  document.getElementById("new-program")?.addEventListener("click", () => { currentScreen = "settings"; render(); });
  document.querySelectorAll("[data-daily]").forEach(button => button.addEventListener("click", () => toggleDaily(Number(button.dataset.daily))));
  document.querySelectorAll("[data-core-plus]").forEach(button => button.addEventListener("click", () => changeCore(Number(button.dataset.corePlus), 1)));
  document.querySelectorAll("[data-core-minus]").forEach(button => button.addEventListener("click", () => changeCore(Number(button.dataset.coreMinus), -1)));
}

function toggleDaily(index) {
  if (!canLogWeek(currentWeek)) return;
  const progress = state.progress[currentWeek];
  if (progress.dailies[index]) {
    progress.dailies[index] = null;
  } else {
    const today = todayParts();
    const isCurrent = currentWeek === getCurrentWeek() && dateSerial(today) >= dateSerial(state.startDate);
    const alreadyToday = progress.dailies.some(date => date === today);
    if (isCurrent && alreadyToday) {
      showDialog({
        title: "Noch ein Daily heute?",
        body: "<p>Du hast heute schon ein Daily eingetragen. Trotzdem ein weiteres als erledigt markieren?</p>",
        action: "Erledigt",
        pose: "tilted",
        onConfirm: () => completeDaily(index)
      });
      return;
    }
    progress.dailies[index] = today;
  }
  saveState();
  render();
}

function completeDaily(index) {
  state.progress[currentWeek].dailies[index] = todayParts();
  saveState();
  render();
}

function changeCore(index, amount) {
  if (!canLogWeek(currentWeek)) return;
  const week = state.program.weeks[currentWeek - 1];
  const core = state.progress[currentWeek].core[index];
  const next = core.completedRounds + amount;
  if (next < 0 || next > week.core.rounds) return;
  core.completedRounds = next;
  core.loggedOn = next === week.core.rounds ? todayParts() : null;
  saveState();
  render();
}

function getTotals() {
  let dailies = 0;
  let cores = 0;
  if (state) {
    for (let weekNumber = 1; weekNumber <= 10; weekNumber++) {
      const item = state.progress[weekNumber];
      if (!item) continue;
      dailies += item.dailies.filter(Boolean).length;
      cores += item.core.filter((core, index) => core.completedRounds === state.program.weeks[weekNumber - 1].core.rounds).length;
    }
  }
  return { dailies, cores, completed: dailies + cores, percent: state ? Math.round(((dailies + cores) / 80) * 100) : 0 };
}

function renderProgress() {
  const totals = getTotals();
  const actualWeek = getCurrentWeek();
  let weekList = "";
  for (let weekNumber = 1; weekNumber <= 10; weekNumber++) {
    const item = state.progress[weekNumber];
    let dailies = 0;
    let cores = 0;
    if (item) {
      dailies = item.dailies.filter(Boolean).length;
      cores = item.core.filter((core, index) => core.completedRounds === state.program.weeks[weekNumber - 1].core.rounds).length;
    }
    const complete = dailies === 6 && cores === 2;
    const locked = isFutureWeek(weekNumber);
    weekList += `<button type="button" class="week-list-row ${complete ? "done" : ""}" data-progress-week="${weekNumber}"><span class="week-row-title">${esc(formatWeekRange(state.startDate, weekNumber))}${weekNumber === actualWeek ? '<small class="current-tag">Aktuelle Woche</small>' : ""}</span><span class="week-row-count">${locked ? `${icon("lock")} Gesperrt` : complete ? `8 / 8 ${icon("check")}` : `${dailies + cores} / 8`}</span></button>`;
  }
  app.innerHTML = `
    <section class="panel">
      <h2 class="screen-title">Fortschritt</h2>
      <div class="progress-ring-wrap"><div class="progress-ring" style="--progress:${totals.percent}%"><span>${totals.percent}%</span>${kitten("peeking")}</div></div>
      <div class="progress-stats">
        <div class="stat-tile daily-stat"><strong>Daily</strong><span>${totals.dailies} / 60</span></div>
        <div class="stat-tile core-stat"><strong>Core</strong><span>${totals.cores} / 20</span></div>
      </div>
      <p class="overall-total">${totals.completed} von 80 erledigt</p>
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
        <label class="settings-row file-setting"><span>Programmdatei</span><input id="new-program-file" type="file" accept="application/json,.json" aria-label="Programmdatei auswählen"><span aria-hidden="true">›</span></label>
        <button id="reset" type="button" class="settings-row danger-row"><span><strong>Zurücksetzen</strong><small>Löscht Programm und Fortschritt</small></span><span aria-hidden="true">›</span></button>
      </section>
      <p class="storage-note">Daten liegen nur auf diesem Gerät. Website-Daten löschen entfernt alles.</p>
      <div class="settings-mascot">${kitten("sleeping")}</div>
    </section>`;
  document.getElementById("new-program-file").addEventListener("change", event => loadProgramFile(event.target.files[0], true));
  document.getElementById("reset").addEventListener("click", confirmReset);
}

function resetData() {
  confirmReset();
}

function confirmReset() {
  showDialog({
    title: "Alles zurücksetzen?",
    body: "<p>Programm und Fortschritt werden auf diesem Gerät gelöscht. Das kann nicht rückgängig gemacht werden.</p>",
    action: "Zurücksetzen",
    danger: true,
    pose: "sad",
    onConfirm: () => {
      localStorage.removeItem(STORAGE_KEY);
      state = null;
      storageError = null;
      pendingProgram = null;
      currentScreen = "week";
      currentWeek = 1;
      bottomNav.hidden = true;
      render();
    }
  });
}

function pushRoute(screen) {
  history.pushState({ screen }, "", `#${screen}`);
  setScreen(screen);
}

document.getElementById("nav-week").innerHTML = `${icon("week")}<span>Woche</span>`;
document.getElementById("nav-progress").innerHTML = `${icon("progress")}<span>Fortschritt</span>`;
document.getElementById("nav-settings").innerHTML = `${icon("settings")}<span>Einstellungen</span>`;
document.getElementById("nav-week").addEventListener("click", () => pushRoute("week"));
document.getElementById("nav-progress").addEventListener("click", () => pushRoute("progress"));
document.getElementById("nav-settings").addEventListener("click", () => pushRoute("settings"));

window.addEventListener("popstate", event => {
  if (document.getElementById("app-dialog")) {
    closeDialog();
    return;
  }
  if (document.querySelector(".sheet-scrim")) {
    pendingProgram = null;
    bottomNav.hidden = false;
    currentScreen = "settings";
    render();
    return;
  }
  const screen = event.state?.screen || (location.hash.slice(1) === "progress" ? "progress" : location.hash.slice(1) === "settings" ? "settings" : "week");
  currentScreen = screen;
  render();
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape" && document.getElementById("app-dialog")) closeDialog();
});

async function persistStorage() {
  if (navigator.storage && typeof navigator.storage.persist === "function") {
    try { await navigator.storage.persist(); } catch (_) {}
  }
}

async function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    try { await navigator.serviceWorker.register("sw.js", { scope: "./" }); } catch (_) {}
  }
}

persistStorage();
registerServiceWorker();
state = readStoredState();
if (state) {
  currentWeek = getCurrentWeek();
  const hashScreen = location.hash.slice(1);
  currentScreen = ["week", "progress", "settings"].includes(hashScreen) ? hashScreen : "week";
}
render();
