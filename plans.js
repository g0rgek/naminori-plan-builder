/* Naminori · конструктор учебных планов
   Без фреймворка и сборки: чистый JS, работает с file:// и любого статического сервера.
   Состояние: plan (недели → дни → задания) + strips (dataURL фонов недель).
   Хранение: localStorage, экспорт/импорт — JSON-файл. */

"use strict";

const STORE_KEY = "nm-plans-builder-v1";
const DEFAULT_DAYS = 7;
const SEED_VERSION = 4;          // v4: Tae Kim одного дня собран в группу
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
let nav = { wi: null };            // навигация редактора: null → список недель, wi → список дней недели
let saveWarn = "";

const makeDay = kind => ({ kind: kind || "study", title: "", tasks: [] });
const makeWeek = days => ({
  theme: "Тема недели",
  vocab: "",
  kanji: "",
  materials: [],
  days: Array.from({ length: days || DEFAULT_DAYS }, () => makeDay()),
});
const emptyPlan = () => ({
  name: "",
  weeks: Array.from({ length: 8 }, () => makeWeek()),
});
/* «＋ Новый план»: одна неделя с тестовыми данными, без картинок-полос */
const makeFreshPlan = () => {
  const w = makeWeek(3);
  w.theme = "Тестовая неделя";
  w.vocab = "тест";
  w.kanji = "一 人";
  w.days[0].tasks = [{ kind: "grammar", text: "〜です", note: "быть / является", url: "https://naminori.fun/grammar/desu" }];
  w.days[1].kind = "review";
  w.days[1].tasks = [{ kind: "review", text: "Повторить слова и кандзи недели" }];
  w.days[2].kind = "final";
  w.days[2].tasks = [{ kind: "final", text: "Мини-проверка: 5 слов, 2 кандзи" }];
  return { name: "Новый план", weeks: [w] };
};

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
  const payload = { app: "naminori-plans-builder", version: SEED_VERSION, plan, strips, imageName, source: sourceData };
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
  const params = new URLSearchParams(location.search);
  const wantSeed = params.get("plan") === "seed";
  const wantNew = params.get("new") === "1";
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || "null"); } catch { raw = null; }
  if (wantNew) { plan = makeFreshPlan(); strips = []; imageName = ""; sourceData = ""; return; }
  if (wantSeed && seed) { cloneSeed(seed); seededNow = true; return; }
  if (raw && raw.plan && Array.isArray(raw.plan.weeks) && raw.plan.weeks.length && !isFiller(raw.plan)) {
    // старый сохранённый план заменяем свежим сидом — модель устарела
    const staleSeed = seed && raw.version !== SEED_VERSION && raw.plan.name === seed.plan.name;
    if (staleSeed) { cloneSeed(seed); seededNow = true; return; }
    plan = raw.plan;
    /* старые сохранённые планы: videos → materials, потом videos убираем */
    plan.weeks.forEach(w => {
      if (!Array.isArray(w.materials)) {
        w.materials = (w.videos || []).map(v => ({ kind: "video", title: v.title || "Видео", url: v.url || "" }));
      }
      delete w.videos;
    });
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
const kjTilesHtml = chars =>
  `<div class="kj-tiles">${(chars || "").split(/\s+/).filter(Boolean).map(ch =>
    `<a class="kj jp" href="https://naminori.fun/kanji/${encodeURIComponent(ch)}" target="_blank" rel="noopener"><b>${esc(ch)}</b></a>`).join("")}</div>`;

/* редактор: master-detail — список сущностей и маленькие окна редактирования */
const TASK_LABEL = {
  grammar: "грамматика", words: "слова", kanji: "кандзи",
  cd: "Cure Dolly", tk: "Tae Kim", link: "материал",
  review: "заметка", test: "тест", final: "экзамен",
};
const kindLabel = k => TASK_LABEL[k] || "материал";

/* ---------- стек модалок: каждое редактирование — в отдельном окне ---------- */
const modalStack = [];
let modalZ = 100;

/* пока открыта модалка — скролится только её тело, задняя страница стоит на месте */
function lockScroll(on) {
  if (on) {
    document.body.dataset.scrollY = String(window.scrollY);
    document.documentElement.classList.add("modal-open");
  } else {
    document.documentElement.classList.remove("modal-open");
    window.scrollTo(0, Number(document.body.dataset.scrollY) || 0);
  }
}

function openModal(kicker, title, opts) {
  const ov = document.createElement("div");
  ov.className = "overlay";
  ov.style.zIndex = String(++modalZ);
  ov.innerHTML = `
    <div class="modal${opts?.wide ? " wide" : ""}" role="dialog" aria-modal="true">
      <div class="modal-head">
        <div>${kicker ? `<div class="kicker">${kicker}</div>` : ""}<h3>${title}</h3></div>
        <button class="modal-close" data-modal-close aria-label="Закрыть">✕</button>
      </div>
      <div class="modal-body"></div>
    </div>`;
  document.body.appendChild(ov);
  const entry = { el: ov, render: null };
  ov.addEventListener("click", e => {
    if (e.target === ov || e.target.closest("[data-modal-close]")) closeTopModal();
  });
  modalStack.push(entry);
  lockScroll(true);
  return entry;
}
function closeTopModal() {
  modalStack.pop()?.el.remove();
  if (!modalStack.length) lockScroll(false);
}
function refreshModals() { modalStack.forEach(m => m.render && m.render()); }

/* ---------- окна: неделя / материал / день / задание ---------- */
function openWeekModal(wi, mode) {
  const materialsOnly = mode === "materials";
  const m = openModal("Конструктор · неделя " + (wi + 1),
    materialsOnly ? "Редактирование материалов" : "Редактирование недели");
  m.render = () => {
    const w = plan.weeks[wi];
    if (!w) return closeTopModal();
    m.el.querySelector(".modal-body").innerHTML =
      materialsOnly ? materialsFormHtml(wi, w) : weekFormHtml(wi, w);
  };
  m.render();
}

function openMatModal(wi, mi) {
  const m = openModal("Конструктор · материал", "Редактирование материала");
  m.render = () => {
    const mat = plan.weeks[wi]?.materials?.[mi];
    if (!mat) return closeTopModal();
    m.el.querySelector(".modal-body").innerHTML = matFormHtml(wi, mi, mat);
  };
  m.render();
}

function openDayModal(wi, di) {
  const m = openModal("Конструктор · день " + (di + 1), "Редактирование дня", { wide: true });
  m.render = () => {
    const d = plan.weeks[wi]?.days?.[di];
    if (!d) return closeTopModal();
    m.el.querySelector(".modal-body").innerHTML = dayFormHtml(wi, di, d);
  };
  m.render();
}

function openTaskModal(wi, di, ti) {
  const m = openModal("Задание · день " + (di + 1), "Редактирование задания");
  m.render = () => {
    const t = plan.weeks[wi]?.days?.[di]?.tasks?.[ti];
    if (!t) return closeTopModal();
    m.el.querySelector(".modal-body").innerHTML = taskFormHtml(wi, di, ti, t);
  };
  m.render();
}

/* ---------- компактные строки задач в списках ---------- */
function taskLineHtml(wi, di, ti, t) {
  /* материалы «из интернета» — без чипов источника: только название и ссылка */
  const k = t.kind || "";
  const webLike = k === "cd" || k === "tk" || k === "link" || k === "web";
  const chip = webLike ? "" : `<span class="chip kind-chip">${kindLabel(k)}</span>`;
  return `<div class="task-line">
    ${chip}
    <button class="row-main" data-act="task-edit" data-week="${wi}" data-day="${di}" data-task="${ti}">
      <b>${esc(t.text || t.url || "пусто — нажмите ✎")}</b>
      ${t.url && t.text ? `<span class="note">${esc(t.url)}</span>` : ""}
    </button>
    <button class="icon-btn" data-act="task-edit" data-week="${wi}" data-day="${di}" data-task="${ti}" title="Редактировать">✎</button>
    <button class="icon-btn" data-act="task-del" data-week="${wi}" data-day="${di}" data-task="${ti}" title="Удалить задание">✕</button>
  </div>`;
}

/* ---------- крошки и списки ---------- */
function crumbsHtml() {
  const planCrumb = `<button class="crumb${nav.wi === null ? " current" : ""}" data-act="crumb-weeks">📋 План · ${esc(plan.name || "без названия")}</button>`;
  const weekCrumb = nav.wi !== null ? `<span class="crumb-sep">›</span><span class="crumb current">🗓 Неделя ${nav.wi + 1}</span>` : "";
  return `<nav class="crumbs">${planCrumb}${weekCrumb}</nav>`;
}

function weeksListHtml() {
  const rows = plan.weeks.map((w, wi) => `
    <div class="list-row" draggable="true" data-index="${wi}">
      <span class="grip" aria-hidden="true">⠿</span>
      <span class="week-num">Неделя ${wi + 1}</span>
      <button class="row-main" data-act="week-days" data-week="${wi}">
        <b>${esc(w.theme) || "Без темы"}</b>
        <span class="note">${w.days.length} ${plural(w.days.length, ["день", "дня", "дней"])} · ${weekTasks(w)} ${plural(weekTasks(w), ["задание", "задания", "заданий"])} · ${kanjiCount(w)} кандзи${w.vocab ? " · 📚 " + esc(w.vocab) : ""}</span>
      </button>
      ${(w.materials || []).length ? `<span class="chip">🧭 ${(w.materials || []).length}</span>` : ""}
      <span class="row-actions">
        <button class="btn small ghost" data-act="week-edit" data-week="${wi}">✎ Редактировать</button>
        <button class="icon-btn" data-act="week-del" data-week="${wi}" title="Удалить неделю">✕</button>
      </span>
    </div>`).join("");
  return crumbsHtml() + `<div class="list-table">${rows}</div>
    <div class="row" style="display:flex;gap:8px;margin-top:10px">
      <button class="btn small ghost" data-act="week-add">＋ неделя</button>
    </div>`;
}

function daysListHtml(wi) {
  const w = plan.weeks[wi];
  if (!w) { nav.wi = null; return weeksListHtml(); }
  const rows = w.days.map((d, di) => {
    const kind = d.kind === "final" ? "final" : d.kind === "review" ? "review" : "study";
    const tasks = dayTasks(d);
    const kjChars = tasks.filter(t => (t.kind || "") === "kanji")
      .flatMap(t => (t.text || "").split(/\s+/)).filter(Boolean).length;
    const hasGroup = (d.tasks || []).some(t => (t.group || "").trim());
    return `
    <div class="list-row" draggable="true" data-index="${di}">
      <span class="grip" aria-hidden="true">⠿</span>
      <span class="chip kind-chip ${kind === "review" ? "accent" : kind === "final" ? "orange" : ""}">${KIND[kind].label}</span>
      <button class="row-main" data-act="day-edit" data-week="${wi}" data-day="${di}">
        <b>${esc(d.title) || "День " + (di + 1)}</b>
        <span class="note">${tasks.length} ${plural(tasks.length, ["задание", "задания", "заданий"])}${kjChars ? ` · ${kjChars} кандзи` : ""}${hasGroup ? " · группа материалов" : ""}</span>
      </button>
      <span class="row-actions">
        <button class="btn small ghost" data-act="day-edit" data-week="${wi}" data-day="${di}">✎ Редактировать</button>
        <button class="icon-btn" data-act="day-del" data-week="${wi}" data-day="${di}" title="Удалить день">✕</button>
      </span>
    </div>`;
  }).join("");
  /* стандартная неделя — 7 дней: кнопка «＋ день» только пока дней меньше */
  const dayAddBtn = w.days.length >= DEFAULT_DAYS ? "" :
    `<button class="btn small ghost" data-act="day-add" data-week="${wi}">＋ день</button>`;
  return crumbsHtml() + `<div class="list-table">${rows}</div>
    <div class="row" style="display:flex;gap:8px;margin-top:10px">
      ${dayAddBtn}
      <button class="btn small ghost" data-act="week-mats" data-week="${wi}">🧭 Материалы недели</button>
    </div>`;
}

/* форма дня (в модалке): два блока материалов, кандзи, заметки */
function dayFormHtml(wi, di, day) {
  const tasks = day.tasks || [];
  const groups = { nm: [], web: [], kj: [], notes: [] };
  tasks.forEach((t, ti) => {
    const k = t.kind || "";
    if (k === "grammar" || k === "words") groups.nm.push([t, ti]);
    else if (k === "kanji") groups.kj.push([t, ti]);
    else if (k === "review" || k === "test" || k === "final") groups.notes.push([t, ti]);
    else groups.web.push([t, ti]);
  });
  const addBtn = (kind, label, group) =>
    `<button class="btn small ghost" data-act="task-add" data-kind="${kind}"${group ? ` data-group="${group}"` : ""} data-week="${wi}" data-day="${di}">${label}</button>`;

  /* «из интернета»: одиночные строки и группы — материалы группы листаются стрелками в просмотре */
  const webGroups = [];
  const webById = new Map();
  for (const pair of groups.web) {
    const g = (pair[0].group || "").trim();
    if (!g) { webGroups.push({ g: "", items: [pair] }); continue; }
    if (!webById.has(g)) { const grp = { g, items: [] }; webById.set(g, grp); webGroups.push(grp); }
    webById.get(g).items.push(pair);
  }
  const webBody = webGroups.map(grp => {
    const rows = grp.items.map(([t, ti]) => taskLineHtml(wi, di, ti, t)).join("");
    return grp.g ? `
      <div class="task-group">
        <div class="col-head sub">Группа · ${grp.items.length} ${plural(grp.items.length, ["материал", "материала", "материалов"])}
          <button class="icon-btn" data-act="group-del" data-group="${grp.g}" data-week="${wi}" data-day="${di}" title="Расформировать группу">✕</button></div>
        ${rows}
        ${addBtn("link", "＋ материал в группу", grp.g)}
      </div>` : rows;
  }).join("");

  const nmCol = `
    <div class="col col-nm">
      <div class="col-head">🏠 Naminori · грамматика и слова</div>
      ${groups.nm.map(([t, ti]) => taskLineHtml(wi, di, ti, t)).join("")}
      <div class="row"><span class="spacer"></span>${addBtn("grammar", "＋ грамматика")}${addBtn("words", "＋ слова")}</div>
    </div>`;
  const webCol = `
    <div class="col col-web">
      <div class="col-head">🌐 Из интернета</div>
      ${webBody}
      <div class="row"><span class="spacer"></span>${addBtn("link", "＋ материал")}<button class="btn small ghost" data-act="group-add" data-week="${wi}" data-day="${di}">＋ группа</button></div>
    </div>`;
  const kjCol = `
    <div class="col col-kj">
      <div class="col-head">⛩ Кандзи дня</div>
      ${groups.kj.map(([t, ti]) => `<div class="task-edit">
        ${taskLineHtml(wi, di, ti, t)}
        ${kjTilesHtml(t.text)}
      </div>`).join("")}
      ${groups.kj.length ? "" : `<div class="row"><span class="spacer"></span>${addBtn("kanji", "＋ кандзи")}</div>`}
    </div>`;
  const notesCol = groups.notes.length ? `
    <div class="col col-notes">
      <div class="col-head">📝 Повторение и тест</div>
      ${groups.notes.map(([t, ti]) => taskLineHtml(wi, di, ti, t)).join("")}
      <div class="row"><span class="spacer"></span>${addBtn("review", "＋ заметка")}</div>
    </div>` : "";

  return `
    <div class="row">
      <span class="chip day-chip">📅 День ${di + 1}</span>
      <select data-week="${wi}" data-day="${di}" data-field="kind" title="Тип дня">
        ${Object.entries(KIND).map(([k, v]) =>
          `<option value="${k}"${day.kind === k ? " selected" : ""}>${v.label}</option>`).join("")}
      </select>
      <input type="text" data-week="${wi}" data-day="${di}" data-field="title"
        value="${esc(day.title)}" placeholder="Подпись дня (необязательно)" style="flex:1;min-width:160px">
    </div>
    <div class="day-cols">${nmCol}${webCol}</div>
    ${kjCol}
    ${notesCol}
    <div class="row">
      <span class="note">${dayTasks(day).length} ${plural(dayTasks(day).length, ["задание", "задания", "заданий"])}</span>
    </div>`;
}

const MAT_KIND = { video: "Видео", image: "Картинка", podcast: "Подкаст", link: "Ссылка" };

/* блок «Материалы недели» — общий для обоих режимов модалки недели */
function matBoxHtml(wi, w) {
  const materials = w.materials || [];
  return `
    <div class="mat-box">
      <div class="row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <span class="chip day-chip">🧭 Материалы недели</span>
        <span class="note">${materials.length} ${plural(materials.length, ["материал", "материала", "материалов"])}</span>
        <span class="spacer" style="flex:1"></span>
        <button class="btn small ghost" data-act="mat-add" data-week="${wi}">＋ материал</button>
      </div>
      ${materials.map((m, mi) => {
        const meta = MAT_META[m.kind] || MAT_META.link;
        return `<div class="task-line">
          <span class="chip">${meta.icon} ${meta.label}</span>
          <button class="row-main" data-act="mat-edit" data-week="${wi}" data-mi="${mi}">
            <b>${esc(m.title) || "Материал"}</b>
            <span class="note">${esc(hostOf(m.url) || m.url || "без ссылки")}</span>
          </button>
          <button class="icon-btn" data-act="mat-up" data-week="${wi}" data-mi="${mi}" title="Выше">↑</button>
          <button class="icon-btn" data-act="mat-down" data-week="${wi}" data-mi="${mi}" title="Ниже">↓</button>
          <button class="icon-btn" data-act="mat-del" data-week="${wi}" data-mi="${mi}" title="Удалить материал">✕</button>
        </div>`;
      }).join("")}
    </div>`;
}

/* режим «только материалы» — открывается из «🧭 Материалы недели» на уровне дней */
function materialsFormHtml(wi, w) {
  return matBoxHtml(wi, w) + `
    <div class="modal-foot"><button class="btn small primary" data-modal-close>Готово</button></div>`;
}

/* форма недели (в модалке): поля + список материалов + переход к дням */
function weekFormHtml(wi, w) {
  return `
    <div class="grid">
      <label>Тема недели
        <input type="text" data-week="${wi}" data-field="theme" value="${esc(w.theme)}" placeholder="Например: Ядро предложения">
      </label>
      <label>Словарная тема
        <input type="text" data-week="${wi}" data-field="vocab" value="${esc(w.vocab)}" placeholder="Например: знакомство, семья">
      </label>
      <label style="grid-column:1/-1">Кандзи недели (через пробел)
        <input type="text" class="jp" data-week="${wi}" data-field="kanji" value="${esc(w.kanji)}" placeholder="一 人 二 十 日 月 …">
      </label>
    </div>
    ${matBoxHtml(wi, w)}
    <div class="modal-foot">
      <button class="btn small ghost" data-modal-close>Готово</button>
      <button class="btn small primary" data-act="week-days" data-week="${wi}">Дни недели →</button>
    </div>`;
}

/* форма материала (в модалке) */
function matFormHtml(wi, mi, mat) {
  const subs = mat.kind === "video"
    ? `<label style="grid-column:1/-1">Субтитры
        <input type="text" data-week="${wi}" data-mi="${mi}" data-mfield="subs" value="${esc(mat.subs)}" placeholder="Где взять: .ass с jimaku.cc …">
      </label>`
    : "";
  return `<div class="grid">
      <label>Тип
        <select data-week="${wi}" data-mi="${mi}" data-mfield="kind" title="Тип материала">
          ${Object.entries(MAT_KIND).map(([k, label]) =>
            `<option value="${k}"${mat.kind === k ? " selected" : ""}>${label}</option>`).join("")}
        </select>
      </label>
      <label>Название
        <input type="text" data-week="${wi}" data-mi="${mi}" data-mfield="title" value="${esc(mat.title)}" placeholder="Название материала">
      </label>
      <label style="grid-column:1/-1">Ссылка
        <input type="text" data-week="${wi}" data-mi="${mi}" data-mfield="url" value="${esc(mat.url)}" placeholder="Видео, картинка, подкаст…">
      </label>
      <label style="grid-column:1/-1">Описание
        <input type="text" data-week="${wi}" data-mi="${mi}" data-mfield="note" value="${esc(mat.note)}" placeholder="Что это и зачем (одна строка)">
      </label>
      ${subs}
    </div>
    <div class="modal-foot"><button class="btn small primary" data-modal-close>Готово</button></div>`;
}

/* форма задания (в модалке) */
function taskFormHtml(wi, di, ti, t) {
  const kind = t.kind || "";
  const ph = kind === "grammar" ? { text: "Форма: 〜です", note: "Значение", url: "https://naminori.fun/grammar/…" }
    : kind === "kanji" ? { text: "Кандзи дня через пробел: 一 人 二" }
    : kind === "cd" || kind === "tk" ? { text: "Cure Dolly 1 · Основные типы предложений", url: "https://…" }
    : kind === "review" || kind === "test" || kind === "final" ? { text: "Повторить / тест дня" }
    : { text: "Название материала", url: "https://…" };
  return `<div class="grid">
      <label style="grid-column:1/-1">${kind === "kanji" ? "Кандзи дня (через пробел)" : "Текст"}
        <div class="task-edit">
          <input type="text" class="${kind === "kanji" ? "jp" : ""}" data-week="${wi}" data-day="${di}" data-task="${ti}" data-field="text"
            value="${esc(t.text)}" placeholder="${ph.text}">
          ${kind === "kanji" ? kjTilesHtml(t.text) : ""}
        </div>
      </label>
      ${kind === "grammar" ? `<label>Значение
        <input type="text" data-week="${wi}" data-day="${di}" data-task="${ti}" data-field="note" value="${esc(t.note)}" placeholder="Значение">
      </label>` : ""}
      ${kind !== "kanji" ? `<label>Ссылка
        <input type="text" data-week="${wi}" data-day="${di}" data-task="${ti}" data-field="url" value="${esc(t.url)}" placeholder="${ph.url || "Ссылка (необязательно)"}">
      </label>` : ""}
    </div>
    <div class="modal-foot"><button class="btn small primary" data-modal-close>Готово</button></div>`;
}

/* ---------------- rendering: preview (лейаут демо: темы слева, материалы справа) ---------------- */
const gramItem = t => {
  const inner = `<span class="f jp">${esc(t.text)}</span><span class="m">${esc(t.note || "")}</span>`;
  return t.url
    ? `<a class="g-item" href="${esc(t.url)}" target="_blank" rel="noopener">${inner}</a>`
    : `<div class="g-item">${inner}</div>`;
};
const kjRow = t => {
  const chars = (t.text || "").split(/\s+/).filter(Boolean);
  if (!chars.length) return "";
  return `<div class="kj-row"><span class="lbl">Кандзи:</span>${chars.map(ch =>
    `<a class="kj jp" href="https://naminori.fun/kanji/${encodeURIComponent(ch)}" target="_blank" rel="noopener"><b>${esc(ch)}</b></a>`).join("")}</div>`;
};
const cdLink = t => `<a class="cd-link" href="${esc(t.url)}" target="_blank" rel="noopener">
  <span>📺</span><span><b>${esc(t.text)}</b></span><span class="jp" style="margin-left:auto">↗</span></a>`;
const tkLink = t => `<a class="cd-link tk-link" href="${esc(t.url)}" target="_blank" rel="noopener" title="Глава из гайда Тэ Кима (русское зеркало)">
  <span>📖</span><span><b>${esc(t.text)}</b></span><span class="jp" style="margin-left:auto">↗</span></a>`;
const wordsLink = t => `<a class="cd-link words-link" href="${esc(t.url || "https://naminori.fun/vocab")}" target="_blank" rel="noopener" title="Очередь новых слов — берите 10–12 по теме дня">
  <span>📚</span><span><b>${esc(t.text)}</b></span><span class="jp" style="margin-left:auto">↗</span></a>`;
/* несколько материалов одного источника → одна кнопка со стрелками ‹ › и точками снизу */
const carousel = links => `
  <div class="cd-carousel" data-idx="0">
    <div class="cd-row">
      <button class="cd-arrow" data-dir="-1" aria-label="Предыдущая тема">‹</button>
      <div class="cd-slot"></div>
      <button class="cd-arrow" data-dir="1" aria-label="Следующая тема">›</button>
    </div>
    <div class="cd-dots">${links.map(() => `<i class="cd-dot"></i>`).join("")}</div>
    <div class="cd-store" hidden>${links.join("")}</div>
  </div>`;

/* материалы «из интернета»: отдельные ссылки + группы, которые в просмотре листаются стрелками */
const srcLink = t => t.kind === "cd" ? cdLink(t) : t.kind === "tk" ? tkLink(t)
  : `<a class="cd-link" href="${esc(t.url)}" target="_blank" rel="noopener">
      <span>🌐</span><span><b>${esc(t.text)}</b></span><span class="jp" style="margin-left:auto">↗</span></a>`;
function srcGroupsHtml(tasks) {
  const webKinds = new Set(["cd", "tk", "link", "web"]);
  const groups = [];
  const byId = new Map();
  let tkSlot = null;                       // legacy: несколько Tae Kim без группы → одна карусель
  for (const t of tasks) {
    if (!webKinds.has(t.kind || "")) continue;
    const g = (t.group || "").trim();
    if (g) {
      if (!byId.has(g)) { const list = []; byId.set(g, list); groups.push(list); }
      byId.get(g).push(t);
      continue;
    }
    if (t.kind === "tk") {
      if (!tkSlot) { tkSlot = []; groups.push(tkSlot); }
      tkSlot.push(t);
    } else groups.push([t]);
  }
  return groups.map(list => (list.length > 1 ? carousel(list.map(srcLink)) : srcLink(list[0]))).join("");
}

function dayPreviewHtml(num, day) {
  const tasks = dayTasks(day);
  const by = k => tasks.filter(t => (t.kind || "") === k);
  const gram = by("grammar"), kj = by("kanji"), cd = by("cd"), tk = by("tk"),
        words = by("words"), reviews = by("review"), tests = by("test"), finals = by("final");
  const kind = day.kind === "final" ? "final" : day.kind === "review" ? "review" : "study";
  const cls = kind === "final" ? " final-day" : kind === "review" ? " review-day" : "";

  const badges = [];
  if (gram.length) badges.push(`${gram.length} ${plural(gram.length, ["конструкция", "конструкции", "конструкций"])}`);
  if (kj.length) badges.push(`${kj[0].text.split(/\s+/).filter(Boolean).length} кандзи`);
  if (reviews.length) badges.push("🔁 повторение");
  if (finals.length) badges.push("🏁 экзамен");
  const badgeHtml = badges.map(b => `<span class="chip" style="font-size:11.5px;padding:2px 9px">${b}</span>`).join("");

  let body;
  if (kind === "final") {
    const text = finals.map(t => t.text).join(" · ") || "Финальный день недели";
    body = `<div class="final-body">
      <div class="test" style="border-color:var(--orange);background:color-mix(in srgb,var(--orange) 10%,transparent)">🏁 ${esc(text)}</div>
      <div class="day-note">Полный пробник на сайте: <a href="https://naminori.fun/jlpt?level=N5" target="_blank" rel="noopener" style="color:var(--accent);font-weight:600">JLPT N5 на время ↗</a>.</div>
    </div>`;
  } else {
    const srcHtml = srcGroupsHtml(tasks);
    const reviewHtml = reviews.map(t => `<div class="day-note">🔁 ${esc(t.text)}</div>`).join("");
    const testHtml = tests.map(t => `<div class="test">✅ ${esc(t.text)}</div>`).join("");
    /* на днях без грамматики повторение уходит в левую колонку — она не пустует */
    const reviewInMain = !gram.length && reviews.length;
    body = `<div class="day-body">
      <div class="day-main">
        ${gram.length ? `<div class="g-list">${gram.map(gramItem).join("")}</div>` : ""}
        ${kj.map(kjRow).join("")}
        ${reviewInMain ? reviewHtml : ""}
      </div>
      <div class="side">
        ${srcHtml}
        ${words.map(wordsLink).join("")}
        ${reviewInMain ? "" : reviewHtml}
        ${testHtml}
      </div>
    </div>`;
  }

  return `<article class="day${cls}">
    <div class="day-top">
      <span class="day-state" aria-hidden="true">${num}</span>
      <div class="day-title"><h4>День ${num}${day.title ? " · " + esc(day.title) : ""}</h4></div>
      <div class="day-badges">${badgeHtml}</div>
    </div>
    ${body}
  </article>`;
}

function weekExtrasHtml(wi, week) {
  const materials = week.materials || [];
  const wordsUrl = "https://naminori.fun/vocab?level=N5&new=1";
  const matHtml = materials.length ? materialsCardHtml(wi, week) : "";
  const linksHtml = materials.length ? `
    <div class="week-links">
      <span class="lbl">📚 Слова недели</span>
      <a href="${wordsUrl}" target="_blank" rel="noopener">учить новые →</a>
      <a href="https://naminori.fun/vocab/decks" target="_blank" rel="noopener">все колоды →</a>
    </div>` : "";
  return matHtml + linksHtml;
}

/* карточка «Материалы недели» — большого размера, как видео-карточка демо:
   обложка + название + описание + кнопки; переключение — вкладки и стрелки, точки снизу */
const MAT_META = {
  video:   { icon: "🎬", label: "Видео", cover: "動画" },
  image:   { icon: "🖼", label: "Картинка", cover: "画像" },
  podcast: { icon: "🎧", label: "Подкаст", cover: "音声" },
  link:    { icon: "🔗", label: "Ссылка", cover: "素材" },
};
const hostOf = url => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };
function materialsCardHtml(wi, week) {
  const materials = week.materials || [];
  return `
    <section class="mine-card mat-card" data-mweek="${wi}">
      <div class="mine-cover" aria-hidden="true">
        <span class="jp cov-jp">動画</span><span class="play">▶</span><span class="cov-lbl"></span>
      </div>
      <div class="mine-body">
        <div class="mine-kicker">🧭 Материалы недели</div>
        <div class="vid-nav">
          <button class="vid-arrow" data-mprev title="Предыдущий материал">‹</button>
          <div class="vid-tabs"></div>
          <button class="vid-arrow" data-mnext title="Следующий материал">›</button>
        </div>
        <h4 data-title></h4>
        <div class="mine-meta" data-meta></div>
        <p data-note></p>
        <div class="anime-tip" data-tip></div>
        <div class="mine-actions" data-actions></div>
      </div>
    </section>`;
}

function weekPreviewHtml(wi, week, startDay) {
  const materials = week.materials || [];
  const days = week.days.map((d, di) => dayPreviewHtml(startDay + di, d)).join("");
  const tasks = weekTasks(week);
  const kj = kanjiCount(week);
  return `<section class="week${allOpen ? "" : " closed"}" data-week="${wi}" style="--i:${wi}">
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
        ${materials.length ? `<span class="week-video" title="Материалы недели">🧭 <em>материалы</em></span>` : ""}
        <span class="week-progress">${tasks} ${plural(tasks, ["задание", "задания", "заданий"])}</span>
        <span class="chev">▾</span>
      </span>
    </button>
    <div class="week-days-wrap"><div class="week-days-clip"><div class="week-days">${weekExtrasHtml(wi, week)}${days}</div></div></div>
  </section>`;
}

/* ---------------- карусель материалов ---------------- */
let matIdx = [];
const mountCarousel = car => {
  const idx = +car.dataset.idx || 0;
  const store = car.querySelectorAll(".cd-store .cd-link");
  if (!store.length) return;
  car.querySelector(".cd-slot").replaceChildren(store[Math.min(idx, store.length - 1)].cloneNode(true));
  car.querySelectorAll(".cd-dot").forEach((d, i) => d.classList.toggle("on", i === idx));
};

function renderMaterial(wi) {
  const card = document.querySelector(`.mat-card[data-mweek="${wi}"]`);
  if (!card) return;
  const materials = plan.weeks[wi].materials || [];
  const idx = matIdx[wi] || 0;
  const m = materials[idx];
  if (!m) return;
  const meta = MAT_META[m.kind] || MAT_META.link;
  const host = hostOf(m.url);
  card.querySelector(".cov-jp").textContent = meta.cover;
  card.querySelector(".cov-lbl").textContent = "неделя " + (wi + 1) +
    (materials.length > 1 ? ` · ${idx + 1}/${materials.length}` : "");
  card.querySelector("[data-title]").textContent = m.title || "Материал";
  card.querySelector("[data-meta]").textContent = meta.label + (host ? " · " + host : "");
  card.querySelector("[data-note]").textContent = m.note || "";
  card.querySelector(".vid-nav").style.display = materials.length > 1 ? "" : "none";
  card.querySelector(".vid-tabs").innerHTML = materials.map((x, i) =>
    `<button class="vid-tab${i === idx ? " active" : ""}" data-mdot="${i}">${(MAT_META[x.kind] || MAT_META.link).label}</button>`).join("");
  const isYt = /youtube\.com|youtu\.be/.test(m.url || "");
  const isVideo = m.kind === "video";
  const subs = (m.subs || "").trim();
  const tip = card.querySelector("[data-tip]");
  tip.innerHTML = !isVideo ? "" : subs
    ? `🔤 <b>Субтитры:</b> ${esc(subs)}`
    : isYt
      ? `🔤 <b>Субтитры:</b> включаются в настройках расширения Naminori.`
      : `🔤 <b>Субтитры:</b> не указаны`;
  tip.style.display = isVideo ? "" : "none";
  const primary = m.kind === "video" ? (isYt ? "Смотреть на YouTube ↗" : "Смотреть ↗") : "Открыть ↗";
  const guide = m.kind === "video"
    ? `<button class="btn ghost" data-guide>Как настроить майнинг</button>`
    : "";
  const subsBtn = m.subs
    ? `<a class="btn ghost" href="${esc(m.subs)}" target="_blank" rel="noopener">Субтитры .ass ↗</a>`
    : "";
  card.querySelector("[data-actions]").innerHTML =
    `<a class="btn primary" href="${esc(m.url || "#")}" target="_blank" rel="noopener">${primary}</a>${subsBtn}${guide}`;
}

document.addEventListener("click", e => {
  const car = e.target.closest(".cd-carousel");
  if (car) {
    if (e.target.closest(".cd-dot")) {
      car.dataset.idx = [...car.querySelectorAll(".cd-dot")].indexOf(e.target.closest(".cd-dot"));
    } else if (e.target.closest(".cd-arrow")) {
      const n = car.querySelectorAll(".cd-store .cd-link").length;
      car.dataset.idx = ((+car.dataset.idx || 0) + +e.target.closest(".cd-arrow").dataset.dir + n) % n;
    } else return;
    mountCarousel(car);
    return;
  }
  const matTab = e.target.closest("[data-mdot]");
  const matArrow = e.target.closest("[data-mprev],[data-mnext]");
  if (matTab || matArrow) {
    const card = (matTab || matArrow).closest(".mat-card");
    const wi = Number(card.dataset.mweek);
    const materials = plan.weeks[wi]?.materials || [];
    if (!materials.length) return;
    if (matTab) matIdx[wi] = Number(matTab.dataset.mdot);
    else if (matArrow.matches("[data-mnext]")) matIdx[wi] = ((matIdx[wi] || 0) + 1) % materials.length;
    else matIdx[wi] = ((matIdx[wi] || 0) - 1 + materials.length) % materials.length;
    renderMaterial(wi);
  }
});

/* ---------------- render ---------------- */
/* в просмотре — только сам план: без шапки, лида и панели конструктора.
   Рядом с «развернуть все» — скруглённая кнопка «Редактировать»; в редакторе всё возвращается */
function applyModeUi() {
  const view = mode === "view";
  const btn = $("#mode-btn");
  btn.textContent = view ? "Редактировать" : "Просмотр";
  /* обе кнопки синие с тёмным текстом — переключение режимов заметно */
  btn.classList.add("primary");
  btn.classList.remove("ghost");
  $(".app-bar").hidden = view;
  $("#controls").hidden = view;
  document.querySelector(".lead-row").hidden = view;
  document.querySelector(".lead").hidden = view;
  $("#plans-hint").hidden = view;
  $("#save-badge").textContent = view ? "Просмотр" : "Конструктор";
}

function renderWeeks() {
  const root = $("#weeks");
  if (mode === "edit") {
    if (nav.wi !== null && !plan.weeks[nav.wi]) nav.wi = null;
    root.innerHTML = nav.wi === null ? weeksListHtml() : daysListHtml(nav.wi);
    $("#toggle-all").hidden = true;
    /* «＋ неделя» живёт в самом списке недель — в шапке и на уровне дней её нет */
    $("#add-week-btn").hidden = true;
    $("#plans-hint").textContent = "Конструктор: список недель и дней, редактирование — в отдельных окнах. Кнопка «Просмотр» покажет план глазами ученика.";
    $("#plans-heading").textContent = plan.name ? plan.name : "План";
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
    root.querySelectorAll(".week").forEach(el => el.classList.toggle("closed", !allOpen));
    matIdx = plan.weeks.map(() => 0);
    document.querySelectorAll(".cd-carousel").forEach(mountCarousel);
    plan.weeks.forEach((w, wi) => { if ((w.materials || []).length) renderMaterial(wi); });
    /* кнопки недель рисуются сразу, фоны-полосы накатываются в фоне — после первой отрисовки */
    requestAnimationFrame(() => requestAnimationFrame(() => {
      plan.weeks.forEach((w, wi) => {
        const el = root.querySelector(`.week[data-week="${wi}"]`);
        if (el && strips[wi]) el.style.setProperty("--week-img", `url('${strips[wi]}')`);
      });
    }));
  }
}

function renderAll() { applyModeUi(); renderControls(); renderWeeks(); }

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
  /* список за модалкой обновляется на лету — фокус остаётся в поле модалки */
  const refreshList = () => { if (mode === "edit") renderWeeks(); };
  if (el.id === "plan-name") { plan.name = el.value; scheduleSave(); refreshList(); return; }
  if (el.dataset.mfield) {
    const m = plan.weeks[Number(el.dataset.week)]?.materials?.[Number(el.dataset.mi)];
    if (m) { m[el.dataset.mfield] = el.value; scheduleSave(); refreshList(); }
    return;
  }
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
      /* живая подсветка кандзи дня: плитки перерисовываются сразу */
      if (f === "text" && t.kind === "kanji") {
        const tiles = el.closest(".task-edit")?.querySelector(".kj-tiles");
        if (tiles) tiles.innerHTML = kjTilesHtml(el.value);
      }
    } else day[f] = el.value;
  } else week[f] = el.value;
  scheduleSave();
  refreshList();
});
document.addEventListener("change", e => {
  const el = e.target;
  if (el.dataset.mfield === "kind") {
    const m = plan.weeks[Number(el.dataset.week)]?.materials?.[Number(el.dataset.mi)];
    if (m) { m.kind = el.value; saveState(); renderWeeks(); refreshModals(); }
    return;
  }
  if (el.dataset.field === "kind") {
    const day = plan.weeks[Number(el.dataset.week)]?.days[Number(el.dataset.day)];
    if (day) { day.kind = el.value; saveState(); renderWeeks(); refreshModals(); }
  }
});

/* мастер-детейл: навигация списка + модалки поверх; после мутаций — перерисовка списка и окон */
const commit = () => { saveState(); renderWeeks(); refreshModals(); };
const closeAllModals = () => { while (modalStack.length) closeTopModal(); };

document.addEventListener("click", e => {
  const btn = e.target.closest("[data-act]");
  const act = btn?.dataset.act;
  if (!btn || !act) return;
  const wi = Number(btn.dataset.week);
  const di = btn.dataset.day !== undefined ? Number(btn.dataset.day) : null;
  const mi = btn.dataset.mi !== undefined ? Number(btn.dataset.mi) : null;
  const ti = btn.dataset.task !== undefined ? Number(btn.dataset.task) : null;
  const week = plan.weeks[wi];

  switch (act) {
    /* навигация и открытие окон */
    case "crumb-weeks": nav.wi = null; renderWeeks(); return;
    case "week-days":   closeAllModals(); nav.wi = wi; renderWeeks(); return;
    case "week-edit":   openWeekModal(wi, "week"); return;
    case "week-mats":   openWeekModal(wi, "materials"); return;
    case "day-edit":    openDayModal(wi, di); return;
    case "mat-edit":    openMatModal(wi, mi); return;
    case "task-edit":   openTaskModal(wi, di, ti); return;

    /* материалы недели */
    case "mat-add": {
      week.materials.push({ kind: "link", title: "", url: "", note: "" });
      commit(); openMatModal(wi, week.materials.length - 1); return;
    }
    case "mat-del": week.materials.splice(mi, 1); commit(); return;
    case "mat-up":   move(week.materials, mi, -1); commit(); return;
    case "mat-down": move(week.materials, mi, +1); commit(); return;

    /* задания и группы */
    case "task-add": {
      const kind = btn.dataset.kind || "link";
      const t = { text: "" };
      if (kind === "grammar") { t.kind = "grammar"; t.note = ""; t.url = ""; }
      else if (kind === "kanji") { t.kind = "kanji"; }
      else if (kind === "words") { t.kind = "words"; t.url = "https://naminori.fun/vocab?level=N5&new=1"; }
      else if (kind === "review") { t.kind = "review"; }
      else { t.kind = "link"; t.url = ""; }
      if (btn.dataset.group) t.group = btn.dataset.group;
      week.days[di].tasks.push(t);
      commit(); openTaskModal(wi, di, week.days[di].tasks.length - 1); return;
    }
    case "task-del": week.days[di].tasks.splice(ti, 1); commit(); return;
    case "group-add":
      week.days[di].tasks.push({ kind: "link", text: "", url: "", group: "g" + Date.now().toString(36) });
      commit(); return;
    case "group-del": {
      const g = btn.dataset.group;
      week.days[di].tasks.forEach(t => { if (t.group === g) delete t.group; });
      commit(); return;
    }

    /* дни и недели */
    case "week-add": {
      const days = Number($("#days-count").value) || DEFAULT_DAYS;
      plan.weeks.push(makeWeek(days));
      commit(); return;
    }
    case "day-add":   week.days.push(makeDay()); commit(); return;
    case "day-del":   closeAllModals(); week.days.splice(di, 1); commit(); return;
    case "day-up":    closeAllModals(); move(week.days, di, -1); commit(); return;
    case "day-down":  closeAllModals(); move(week.days, di, +1); commit(); return;
    case "week-up":   closeAllModals(); move(plan.weeks, wi, -1); commit(); return;
    case "week-down": closeAllModals(); move(plan.weeks, wi, +1); commit(); return;
    case "week-del":
      closeAllModals();
      plan.weeks.splice(wi, 1);
      if (!plan.weeks.length) plan.weeks.push(makeWeek());
      nav.wi = null;
      commit(); return;
    default: return;
  }
});

/* ---------- drag-and-drop: перетаскивание строк недель и дней ---------- */
const reorder = (arr, from, to) => {
  if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) return;
  const [x] = arr.splice(from, 1);
  arr.splice(to, 0, x);
};
let drag = null;   /* { kind: "week" | "day", wi, from } */

document.addEventListener("dragstart", e => {
  const row = e.target.closest(".list-row[draggable]");
  if (!row) return;
  const from = Number(row.dataset.index);
  drag = nav.wi === null
    ? { kind: "week", from }
    : { kind: "day", wi: nav.wi, from };
  row.classList.add("dragging");
  if (e.dataTransfer) { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(from)); }
});

document.addEventListener("dragover", e => {
  if (!drag) return;
  const row = e.target.closest(".list-row[draggable]");
  if (!row) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
  const to = Number(row.dataset.index);
  document.querySelectorAll(".list-row.drag-over").forEach(r => r.classList.remove("drag-over"));
  if (to !== drag.from) row.classList.add("drag-over");
});

document.addEventListener("drop", e => {
  if (!drag) return;
  const row = e.target.closest(".list-row[draggable]");
  if (!row) return;
  e.preventDefault();
  const to = Number(row.dataset.index);
  const d = drag; drag = null;
  closeAllModals();
  if (d.kind === "week") reorder(plan.weeks, d.from, to);
  else reorder(plan.weeks[d.wi]?.days || [], d.from, to);
  commit();
});

document.addEventListener("dragend", () => {
  drag = null;
  document.querySelectorAll(".list-row.dragging,.list-row.drag-over").forEach(r =>
    r.classList.remove("dragging", "drag-over"));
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
  nav.wi = null;
  renderAll();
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
  const payload = { app: "naminori-plans-builder", version: SEED_VERSION, plan, strips, imageName, source: sourceData, exportedAt: new Date().toISOString() };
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
const openHelp = () => { helpOverlay.hidden = false; lockScroll(true); };
const closeHelp = () => { helpOverlay.hidden = true; if (!modalStack.length) lockScroll(false); };
$("#help-btn").onclick = openHelp;
$("#help-close").onclick = closeHelp;
$("#help-done").onclick = closeHelp;
helpOverlay.addEventListener("click", e => { if (e.target === helpOverlay) closeHelp(); });

/* инструкция майнинга — окно с блюром заднего плана */
const miningOverlay = $("#mining");
const openMining = () => { miningOverlay.hidden = false; lockScroll(true); };
const closeMining = () => { miningOverlay.hidden = true; if (!modalStack.length) lockScroll(false); };
$("#mining-close").onclick = closeMining;
$("#mining-done").onclick = closeMining;
miningOverlay.addEventListener("click", e => { if (e.target === miningOverlay) closeMining(); });
document.addEventListener("click", e => { if (e.target.closest("[data-guide]")) openMining(); });
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  if (modalStack.length) closeTopModal();
  else if (!miningOverlay.hidden) closeMining();
  else if (!helpOverlay.hidden) closeHelp();
});

/* ---------------- start ---------------- */
loadState();
if (seededNow) mode = "view";      // готовый план — сразу «глазами ученика»
renderAll();
saveState();