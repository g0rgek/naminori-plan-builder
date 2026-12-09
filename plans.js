/* Naminori · конструктор учебных планов
   Без фреймворка и сборки: чистый JS, работает с file:// и любого статического сервера.
   Состояние: plan (недели → дни → задания) + strips (dataURL фонов недель).
   Хранение: localStorage, экспорт/импорт — JSON-файл. */

"use strict";

const STORE_KEY = "nm-plans-builder-v1";
const DEFAULT_DAYS = 7;
const SLICE_WIDTH = 2000;          // как в демо: полосы 2000 px wide
const $ = sel => document.querySelector(sel);

/* ---------------- state ---------------- */
let plan = null;
let strips = [];                   // dataURL фонов на каждую неделю
let imageName = "";
let imgFile = null;                // File в этой сессии (для перенарезки)
let sourceData = "";               // dataURL уменьшенного оригинала — для перенарезки после перезагрузки
let mode = "edit";                 // "edit" | "view"
let seededNow = false;             // план загружен из встроенного N5 → стартуем в просмотре
let allOpen = false;
let saveWarn = "";

const makeDay = kind => ({ kind: kind || "study", title: "", tasks: [] });
const makeWeek = days => ({
  theme: "Тема недели",
  vocab: "",
  kanji: "",
  days: Array.from({ length: days || DEFAULT_DAYS }, () => makeDay()),
});
const emptyPlan = () => ({
  name: "",
  weeks: Array.from({ length: 8 }, () => makeWeek()),
});

/* ---------------- utils ---------------- */
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/<</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const plural = (n, [one, few, many]) => {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
};
const dayTasks = d => (d.tasks || []).filter(t => (t.text || "").trim() || (t.url || "").trim());
const weekTasks = w => w.days.reduce((n, d) => n + dayTasks(d).length, 0);
const kanjiCount = w => (w.kanji || "").split(/\s+/).filter(Boolean).length;
const KIND = {
  study:  { label: "занятие",  chip: "" },
  review: { label: "повторение", chip: "accent" },
  final:  { label: "экзамен",  chip: "orange" },
};

/* ---------------- storage ---------------- */
const seedPayload = () => {
  const s = window.NM_SEED_PLAN;
  return s && s.plan && Array.isArray(s.plan.weeks) && s.plan.weeks.length ? s : null;
};
const isFiller = p => !p || !(p.name || "").trim() ||
  !(p.weeks || []).some(w => (w.days || []).some(d => (d.tasks || []).length));
function cloneSeed(s) {
  plan = JSON.parse(JSON.stringify(s.plan));
  strips = Array.isArray(s.strips) ? [...s.strips] : [];
  imageName = s.imageName || "";
  sourceData = s.source || "";
}

function saveState() {
  const payload = { app: "naminori-plans-builder", version: 1, plan, strips, imageName, source: sourceData };
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(payload));
    saveWarn = "";
    $("#save-badge").textContent = "Сохранено ✓";
  } catch {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ ...payload, strips: [], source: "" }));
      saveWarn = "Картинка не влезла в localStorage — план сохранён без фонов. Экспортируйте JSON, чтобы ничего не потерять.";
      $("#save-badge").textContent = "Сохранено (без фонов)";
    } catch {
      saveWarn = "localStorage недоступен — план живёт только до перезагрузки. Используйте «Экспорт JSON».";
    }
  }
  const warnEl = $("#save-warn");
  warnEl.hidden = !saveWarn;
  warnEl.textContent = saveWarn;
}
let saveTimer = 0;
const scheduleSave = () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveState, 400); };

function loadState() {
  const seed = seedPayload();
  const wantSeed = new URLSearchParams(location.search).get("plan") === "seed";
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || "null"); } catch { raw = null; }
  if (wantSeed && seed) { cloneSeed(seed); seededNow = true; return; }
  if (raw && raw.plan && Array.isArray(raw.plan.weeks) && raw.plan.weeks.length && !isFiller(raw.plan)) {
    plan = raw.plan;
    strips = Array.isArray(raw.strips) ? raw.strips : [];
    imageName = raw.imageName || "";
    sourceData = raw.source || "";
  } else if (seed) {
    cloneSeed(seed);          // пустое/чужое хранилище → встроенный план N5
    seededNow = true;
  } else {
    plan = emptyPlan();
  }
}

/* ---------------- image slicing ---------------- */
function sliceImage(img, count) {
  const w = Math.min(SLICE_WIDTH, img.naturalWidth || SLICE_WIDTH);
  const scale = w / (img.naturalWidth || w);
  const h = Math.max(count, Math.round((img.naturalHeight || w) * scale));
  const out = [];
  for (let i = 0; i < count; i++) {
    const y0 = Math.round((i * h) / count);
    const y1 = Math.round(((i + 1) * h) / count);
    const c = document.createElement("canvas");
    c.width = w; c.height = Math.max(1, y1 - y0);
    c.getContext("2d").drawImage(img, 0, y0, img.naturalWidth, y1 - y0, 0, 0, w, y1 - y0);
    out.push(c.toDataURL("image/jpeg", 0.82));
  }
  return out;
}

/* уменьшенный оригинал (≤2000 px по ширине) — храним, чтобы перенарезать без повторного выбора файла */
function makeSource(img) {
  const w = Math.min(SLICE_WIDTH, img.naturalWidth || SLICE_WIDTH);
  const h = Math.round((img.naturalHeight || w) * (w / (img.naturalWidth || w)));
  const c = document.createElement("canvas");
  c.width = w; c.height = Math.max(1, h);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.72);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("картинка не читается"));
    img.src = src;
  });
}

function handleImageFile(file) {
  if (!file) return;
  imgFile = file;
  imageName = file.name;
  const url = URL.createObjectURL(file);
  loadImage(url).then(img => {
    URL.revokeObjectURL(url);
    strips = sliceImage(img, plan.weeks.length);
    sourceData = makeSource(img);
    renderControls(); renderWeeks();
    scheduleSave();
  }).catch(() => {
    URL.revokeObjectURL(url);
    saveWarn = "Не удалось прочитать картинку «" + file.name + "».";
    $("#save-warn").hidden = false; $("#save-warn").textContent = saveWarn;
  });
}

/* перенарезка под текущее число недель: из файла сессии или из сохранённого оригинала */
function reslice() {
  const src = imgFile ? URL.createObjectURL(imgFile) : sourceData;
  if (!src) return;
  loadImage(src).then(img => {
    if (imgFile) URL.revokeObjectURL(src);
    strips = sliceImage(img, plan.weeks.length);
    renderControls(); renderWeeks();
    scheduleSave();
  }).catch(() => {
    saveWarn = "Не удалось перенарезать картинку — выберите файл заново.";
    $("#save-warn").hidden = false; $("#save-warn").textContent = saveWarn;
  });
}

/* ---------------- rendering: controls ---------------- */
function renderControls() {
  $("#plan-name").value = plan.name || "";
  $("#weeks-count").value = plan.weeks.length;
  const counts = [...new Set(plan.weeks.map(w => w.days.length))];
  $("#days-count").value = counts.length === 1 ? counts[0] : DEFAULT_DAYS;

  $("#reslice-btn").disabled = !(imgFile || sourceData) || !strips.length;
  $("#clear-img-btn").disabled = !strips.length && !imgFile && !sourceData;

  const preview = $("#slice-preview");
  if (strips.length) {
    preview.hidden = false;
    preview.innerHTML = strips.map((s, i) =>
      `<figure><img src="${s}" alt="Полоса недели ${i + 1}"><figcaption>неделя ${i + 1}</figcaption></figure>`).join("");
  } else {
    preview.hidden = true;
    preview.innerHTML = "";
  }

  const note = $("#img-note");
  const mismatch = strips.length && strips.length !== plan.weeks.length;
  note.innerHTML = imageName
    ? `Картинка: <b>${esc(imageName)}</b> · полос в нарезке: <b>${strips.length}</b> · недель в плане: <b>${plan.weeks.length}</b>. ${mismatch ? "Числа не совпали — нажмите «Перенарезать»." : "Каждая полоса — фон кнопки своей недели."}`
    : "Картинка не выбрана. Кнопки недель будут без фона. Выберите изображение — оно масштабируется до 2000 px по ширине и режется на <b>столько горизонтальных полос, сколько недель</b> в плане.";
}

/* ---------------- rendering: editor ---------------- */
function taskRowHtml(wi, di, ti, t) {
  return `<div class="task-row">
    <input type="text" data-week="${wi}" data-day="${di}" data-task="${ti}" data-field="text"
      value="${esc(t.text)}" placeholder="Задание дня — что делать">
    <input type="text" data-week="${wi}" data-day="${di}" data-task="${ti}" data-field="url"
      value="${esc(t.url)}" placeholder="Ссылка (необязательно): https://…">
    <button class="icon-btn" data-act="task-del" data-week="${wi}" data-day="${di}" data-task="${ti}" title="Удалить задание">✕</button>
  </div>`;
}

function dayEditorHtml(wi, di, day) {
  const tasks = (day.tasks || []).map((t, ti) => taskRowHtml(wi, di, ti, t)).join("");
  return `<div class="editor-day">
    <div class="row">
      <span class="chip">День ${di + 1}</span>
      <select data-week="${wi}" data-day="${di}" data-field="kind" title="Тип дня">
        ${Object.entries(KIND).map(([k, v]) =>
          `<option value="${k}"${day.kind === k ? " selected" : ""}>${v.label}</option>`).join("")}
      </select>
      <input type="text" data-week="${wi}" data-day="${di}" data-field="title"
        value="${esc(day.title)}" placeholder="Подпись дня (необязательно)" style="flex:1;min-width:160px">
      <button class="icon-btn" data-act="day-up" data-week="${wi}" data-day="${di}" title="Выше">↑</button>
      <button class="icon-btn" data-act="day-down" data-week="${wi}" data-day="${di}" title="Ниже">↓</button>
      <button class="icon-btn" data-act="day-del" data-week="${wi}" data-day="${di}" title="Удалить день">✕</button>
    </div>
    ${tasks}
    <div class="row">
      <button class="btn small ghost" data-act="task-add" data-week="${wi}" data-day="${di}">＋ задание</button>
      <span class="note">${dayTasks(day).length} ${plural(dayTasks(day).length, ["задание", "задания", "заданий"])}</span>
    </div>
  </div>`;
}

function weekEditorHtml(wi, week) {
  const days = week.days.map((d, di) => dayEditorHtml(wi, di, d)).join("");
  return `<section class="week card editor-week" data-week="${wi}">
    <div class="row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <span class="week-num">Неделя ${wi + 1}</span>
      <span class="note">${week.days.length} ${plural(week.days.length, ["день", "дня", "дней"])} · ${weekTasks(week)} ${plural(weekTasks(week), ["задание", "задания", "заданий"])}</span>
      <span class="spacer" style="flex:1"></span>
      <button class="icon-btn" data-act="week-up" data-week="${wi}" title="Неделя выше">↑</button>
      <button class="icon-btn" data-act="week-down" data-week="${wi}" title="Неделя ниже">↓</button>
      <button class="icon-btn" data-act="week-del" data-week="${wi}" title="Удалить неделю">✕</button>
    </div>
    <div class="grid">
      <label>Тема недели
        <input type="text" data-week="${wi}" data-field="theme" value="${esc(week.theme)}" placeholder="Например: Ядро предложения">
      </label>
      <label>Словарная тема
        <input type="text" data-week="${wi}" data-field="vocab" value="${esc(week.vocab)}" placeholder="Например: знакомство, семья">
      </label>
      <label style="grid-column:1/-1">Кандзи недели (через пробел)
        <input type="text" class="jp" data-week="${wi}" data-field="kanji" value="${esc(week.kanji)}" placeholder="一 人 二 十 日 月 …">
      </label>
    </div>
    <div class="week-days">${days}</div>
    <div><button class="btn small ghost" data-act="day-add" data-week="${wi}">＋ день</button></div>
  </section>`;
}

/* ---------------- rendering: preview (как в демо) ---------------- */
function taskItemHtml(t) {
  const hasUrl = (t.url || "").trim();
  const text = (t.text || "").trim() || (hasUrl ? t.url : "");
  const inner = hasUrl
    ? `<span class="f">${esc(text)}</span><span class="ext">↗</span>`
    : `<span class="f">${esc(text)}</span>`;
  return hasUrl
    ? `<a class="g-item" href="${esc(t.url)}" target="_blank" rel="noopener">${inner}</a>`
    : `<div class="g-item">${inner}</div>`;
}

function dayPreviewHtml(num, day) {
  const kind = KIND[day.kind] || KIND.study;
  const tasks = dayTasks(day);
  const cls = day.kind === "final" ? " final-day" : day.kind === "review" ? " review-day" : "";
  const badges = `<span class="chip ${kind.chip}">${kind.label}</span>` +
    (tasks.length ? `<span class="chip">${tasks.length} ${plural(tasks.length, ["задание", "задания", "заданий"])}</span>` : "");
  let body;
  if (day.kind === "final" && !tasks.length) {
    body = `<div class="final-body"><div class="test" style="border-color:var(--orange);background:color-mix(in srgb,var(--orange) 10%,transparent)">🏁 Финальный день недели — добавьте задания экзамена в редакторе.</div></div>`;
  } else {
    body = `<div class="day-body">
      ${tasks.length ? `<div class="g-list">${tasks.map(taskItemHtml).join("")}</div>` : `<div class="day-note">Заданий пока нет — добавьте их в режиме «Редактор».</div>`}
      ${day.title ? `<div class="day-note"><b>${esc(day.title)}</b></div>` : ""}
    </div>`;
  }
  return `<article class="day${cls}">
    <div class="day-top">
      <span class="day-state" aria-hidden="true" style="width:24px;height:24px;border-radius:999px;display:grid;place-items:center;font-size:11.5px;font-weight:800;border:1.6px solid var(--line-strong);color:var(--text-3);background:var(--tile)">${num}</span>
      <div class="day-title"><h4>День ${num}${day.title ? " · " + esc(day.title) : ""}</h4></div>
      <div class="day-badges">${badges}</div>
    </div>
    ${body}
  </article>`;
}

function weekPreviewHtml(wi, week, startDay) {
  /* одинарные кавычки внутри url(): строка встаёт в style="…" с двойными кавычками */
  const strip = strips[wi] ? `url('${strips[wi]}')` : "none";
  const days = week.days.map((d, di) => dayPreviewHtml(startDay + di, d)).join("");
  const tasks = weekTasks(week);
  const kj = kanjiCount(week);
  return `<section class="week${wi === 0 && !allOpen ? "" : " closed"}" data-week="${wi}" style="--week-img:${strip}">
    <button class="week-head-btn" data-toggle="${wi}">
      <span class="week-num">Неделя ${wi + 1}</span>
      <span class="week-title">
        <h3>${esc(week.theme) || "Без темы"}</h3>
        <span class="meta">
          <span class="chip">${week.days.length} ${plural(week.days.length, ["день", "дня", "дней"])}</span>
          <span class="chip">${tasks} ${plural(tasks, ["задание", "задания", "заданий"])}</span>
          ${kj ? `<span class="chip">${kj} кандзи</span>` : ""}
          ${week.vocab ? `<span class="chip">📚 ${esc(week.vocab)}</span>` : ""}
        </span>
      </span>
      <span class="week-right">
        ${strips[wi] ? `<span class="week-progress" title="Фон недели — полоса общей картинки">🖼</span>` : ""}
        <span class="week-progress">${tasks} ${plural(tasks, ["задание", "задания", "заданий"])}</span>
        <span class="chev">▾</span>
      </span>
    </button>
    <div class="week-days-wrap"><div class="week-days-clip"><div class="week-days">${days}</div></div></div>
  </section>`;
}

/* ---------------- render ---------------- */
function renderWeeks() {
  const root = $("#weeks");
  if (mode === "edit") {
    root.innerHTML = plan.weeks.map((w, wi) => weekEditorHtml(wi, w)).join("");
    $("#toggle-all").hidden = true;
    $("#add-week-btn").hidden = false;
    $("#plans-hint").textContent = "Редактор: тема недели, дни и задания. Кнопка «Режим: Просмотр» покажет план глазами ученика.";
    $("#plans-heading").textContent = plan.name ? plan.name : "Недели плана";
  } else {
    let dayNum = 0;
    root.innerHTML = plan.weeks.map((w, wi) => {
      const html = weekPreviewHtml(wi, w, dayNum + 1);
      dayNum += w.days.length;
      return html;
    }).join("");
    $("#toggle-all").hidden = false;
    $("#add-week-btn").hidden = true;
    const total = plan.weeks.reduce((n, w) => n + w.days.length, 0);
    $("#plans-hint").textContent = `${plan.weeks.length} ${plural(plan.weeks.length, ["неделя", "недели", "недель"])} · ${total} ${plural(total, ["день", "дня", "дней"])} · полоса картинки = фон кнопки недели`;
    $("#plans-heading").textContent = plan.name ? plan.name : "План по неделям";
    root.querySelectorAll(".week").forEach(el => el.classList.toggle("closed", !allOpen && Number(el.dataset.week) !== 0));
  }
}

function renderAll() { renderControls(); renderWeeks(); }

/* ---------------- state mutations ---------------- */
function move(arr, i, dir) {
  const j = i + dir;
  if (j < 0 || j >= arr.length) return false;
  [arr[i], arr[j]] = [arr[j], arr[i]];
  return true;
}

function applyWeeksCount() {
  const n = Math.max(1, Math.min(52, Number($("#weeks-count").value) || plan.weeks.length));
  while (plan.weeks.length < n) plan.weeks.push(makeWeek());
  if (plan.weeks.length > n) plan.weeks.length = n;
  allOpen = false;
  renderAll(); saveState();
}

function applyDaysCount() {
  const n = Math.max(1, Math.min(14, Number($("#days-count").value) || DEFAULT_DAYS));
  plan.weeks.forEach(w => {
    while (w.days.length < n) w.days.push(makeDay());
    if (w.days.length > n) w.days.length = n;
  });
  renderAll(); saveState();
}

/* ---------------- events ---------------- */
/* поля: обновляем состояние без перерисовки (иначе теряется фокус) */
document.addEventListener("input", e => {
  const el = e.target;
  if (el.id === "plan-name") { plan.name = el.value; scheduleSave(); return; }
  const f = el.dataset.field;
  if (!f) return;
  const wi = Number(el.dataset.week);
  const week = plan.weeks[wi];
  if (!week) return;
  if (el.dataset.day !== undefined) {
    const day = week.days[Number(el.dataset.day)];
    if (!day) return;
    if (el.dataset.task !== undefined) {
      const t = day.tasks[Number(el.dataset.task)];
      if (!t) return;
      t[f] = el.value;
    } else day[f] = el.value;
  } else week[f] = el.value;
  scheduleSave();
});
document.addEventListener("change", e => {
  const el = e.target;
  if (el.dataset.field === "kind") {
    const day = plan.weeks[Number(el.dataset.week)]?.days[Number(el.dataset.day)];
    if (day) { day.kind = el.value; saveState(); renderWeeks(); }
  }
});

document.addEventListener("click", e => {
  const act = e.target.closest("[data-act]")?.dataset.act;
  const btn = e.target.closest("[data-act]");
  if (!btn || !act) return;
  const wi = Number(btn.dataset.week);
  const di = btn.dataset.day !== undefined ? Number(btn.dataset.day) : null;
  const week = plan.weeks[wi];

  switch (act) {
    case "task-add":    week.days[di].tasks.push({ text: "", url: "" }); break;
    case "task-del":    week.days[di].tasks.splice(Number(btn.dataset.task), 1); break;
    case "day-add":     week.days.push(makeDay()); break;
    case "day-del":     week.days.splice(di, 1); break;
    case "day-up":      move(week.days, di, -1); break;
    case "day-down":    move(week.days, di, +1); break;
    case "week-up":     move(plan.weeks, wi, -1); break;
    case "week-down":   move(plan.weeks, wi, +1); break;
    case "week-del":    plan.weeks.splice(wi, 1); if (!plan.weeks.length) plan.weeks.push(makeWeek()); break;
    default: return;
  }
  renderAll(); saveState();
});

/* аккордеон недель в режиме просмотра */
document.addEventListener("click", e => {
  const btn = e.target.closest("[data-toggle]");
  if (!btn || mode !== "view") return;
  document.querySelector(`.week[data-week="${btn.dataset.toggle}"]`)?.classList.toggle("closed");
});

$("#toggle-all").onclick = () => {
  allOpen = !allOpen;
  document.querySelectorAll(".week").forEach(w => w.classList.toggle("closed", !allOpen));
  $("#toggle-all").textContent = allOpen ? "свернуть все" : "развернуть все";
};

$("#plan-name").addEventListener("input", () => {
  $("#plans-heading").textContent = plan.name ? plan.name : (mode === "edit" ? "Недели плана" : "План по неделям");
});

$("#apply-weeks").onclick = applyWeeksCount;
$("#apply-days").onclick = applyDaysCount;

$("#add-week-btn").onclick = () => {
  const days = Number($("#days-count").value) || DEFAULT_DAYS;
  plan.weeks.push(makeWeek(days));
  allOpen = false;
  renderAll(); saveState();
};

$("#mode-btn").onclick = () => {
  mode = mode === "edit" ? "view" : "edit";
  $("#mode-btn").textContent = mode === "edit" ? "Режим: Просмотр" : "Режим: Редактор";
  renderWeeks();
};

/* картинка */
$("#img-input").addEventListener("change", e => handleImageFile(e.target.files[0]));
$("#reslice-btn").onclick = reslice;
$("#clear-img-btn").onclick = () => {
  strips = []; imageName = ""; imgFile = null; sourceData = "";
  $("#img-input").value = "";
  renderControls(); renderWeeks(); saveState();
};

/* экспорт / импорт */
$("#export-btn").onclick = () => {
  const payload = { app: "naminori-plans-builder", version: 1, plan, strips, imageName, source: sourceData, exportedAt: new Date().toISOString() };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = ((plan.name || "naminori-plan").replace(/[^\wа-яё\- ]+/gi, "").trim() || "naminori-plan") + ".json";
  a.click();
  URL.revokeObjectURL(a.href);
};
$("#import-btn").onclick = () => $("#import-input").click();
$("#import-input").addEventListener("change", async e => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data.plan || !Array.isArray(data.plan.weeks)) throw new Error("не похоже на план");
    plan = data.plan;
    strips = Array.isArray(data.strips) ? data.strips : [];
    imageName = data.imageName || "";
    sourceData = data.source || "";
    imgFile = null;
    $("#img-input").value = "";
    renderAll(); saveState();
  } catch (err) {
    saveWarn = "Импорт не удался: " + err.message;
    $("#save-warn").hidden = false; $("#save-warn").textContent = saveWarn;
  }
});

/* сброс */
$("#reset-btn").onclick = () => {
  if (!confirm("Сбросить план, недели и картинку?")) return;
  localStorage.removeItem(STORE_KEY);
  plan = emptyPlan(); strips = []; imageName = ""; imgFile = null; sourceData = "";
  $("#img-input").value = "";
  renderAll(); saveState();
};

/* помощь */
const helpOverlay = $("#help");
const openHelp = () => { helpOverlay.hidden = false; };
const closeHelp = () => { helpOverlay.hidden = true; };
$("#help-btn").onclick = openHelp;
$("#help-close").onclick = closeHelp;
$("#help-done").onclick = closeHelp;
helpOverlay.addEventListener("click", e => { if (e.target === helpOverlay) closeHelp(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && !helpOverlay.hidden) closeHelp(); });

/* ---------------- start ---------------- */
loadState();
if (seededNow) mode = "view";      // готовый план — сразу «глазами ученика»
$("#mode-btn").textContent = mode === "edit" ? "Режим: Просмотр" : "Режим: Редактор";
renderAll();
saveState();