/* Naminori · конструктор учебных планов
   Без фреймворка и сборки: чистый JS, работает с file:// и любого статического сервера.
   Состояние: plan (недели → дни → задания) + strips (dataURL фонов недель).
   Хранение: localStorage, экспорт/импорт — JSON-файл. */

"use strict";

const STORE_KEY = "nm-plans-builder-v1";
const DEFAULT_DAYS = 7;
const SEED_VERSION = 3;          // неделя = материалы (концепция «видео недели» ушла)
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

function taskRowHtml(wi, di, ti, t, placeholders) {
  const kind = t.kind || "";
  const wide = kind === "grammar";
  const url = kind === "kanji"
    ? ""
    : `<input type="text" data-week="${wi}" data-day="${di}" data-task="${ti}" data-field="url"
        value="${esc(t.url)}" placeholder="${placeholders?.url || "Ссылка (необязательно): https://…"}">`;
  const note = wide
    ? `<input type="text" data-week="${wi}" data-day="${di}" data-task="${ti}" data-field="note"
        value="${esc(t.note)}" placeholder="${placeholders?.note || "Значение"}">`
    : "";
  return `<div class="task-row${wide ? " wide" : ""}">
    <input type="text" data-week="${wi}" data-day="${di}" data-task="${ti}" data-field="text"
      value="${esc(t.text)}" placeholder="${placeholders?.text || "Задание дня — что делать"}">
    ${note}${url}
    <button class="icon-btn" data-act="task-del" data-week="${wi}" data-day="${di}" data-task="${ti}" title="Удалить задание">✕</button>
  </div>`;
}

function dayEditorHtml(wi, di, day) {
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
  let groupNo = 0;
  const webBody = webGroups.map(grp => {
    const rows = grp.items.map(([t, ti]) =>
      taskRowHtml(wi, di, ti, t, { text: "Cure Dolly 1 · Основные типы предложений", url: "https://…" })).join("");
    return grp.g ? `
      <div class="task-group">
        <div class="col-head sub">Группа · ${grp.items.length} ${plural(grp.items.length, ["материал", "материала", "материалов"])} → карусель в просмотре
          <button class="icon-btn" data-act="group-del" data-group="${grp.g}" data-week="${wi}" data-day="${di}" title="Расформировать группу">✕</button></div>
        ${rows}
        ${addBtn("link", "＋ материал в группу", grp.g)}
      </div>` : rows;
  }).join("");

  const nmCol = `
    <div class="col col-nm">
      <div class="col-head">🏠 Naminori · грамматика и слова</div>
      ${groups.nm.map(([t, ti]) => taskRowHtml(wi, di, ti, t, { text: "Форма: 〜です", note: "Значение", url: "https://naminori.fun/grammar/…" })).join("")}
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
        <div class="task-row kj-row-edit">
          <input type="text" data-week="${wi}" data-day="${di}" data-task="${ti}" data-field="text"
            value="${esc(t.text)}" placeholder="Кандзи дня через пробел: 一 人 二">
          <button class="icon-btn" data-act="task-del" data-week="${wi}" data-day="${di}" data-task="${ti}" title="Удалить кандзи">✕</button>
        </div>
        ${kjTilesHtml(t.text)}
      </div>`).join("")}
      <div class="row"><span class="spacer"></span>${addBtn("kanji", "＋ кандзи")}</div>
    </div>`;
  const notesCol = groups.notes.length ? `
    <div class="col col-notes">
      <div class="col-head">📝 Повторение и тест</div>
      ${groups.notes.map(([t, ti]) => taskRowHtml(wi, di, ti, t, { text: "Повторить / тест дня" })).join("")}
      <div class="row"><span class="spacer"></span>${addBtn("review", "＋ заметка")}</div>
    </div>` : "";

  return `<div class="editor-day">
    <div class="row">
      <span class="chip day-chip">📅 День ${di + 1}</span>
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
    <div class="day-cols">${nmCol}${webCol}</div>
    ${kjCol}
    ${notesCol}
    <div class="row">
      <span class="note">${dayTasks(day).length} ${plural(dayTasks(day).length, ["задание", "задания", "заданий"])}</span>
    </div>
  </div>`;
}

const MAT_KIND = { video: "Видео", image: "Картинка", podcast: "Подкаст", link: "Ссылка" };

function materialsEditorHtml(wi, week) {
  const materials = week.materials || [];
  return `<div class="videos-box">
    <div class="row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <span class="chip">🧭 Материалы недели</span>
      <span class="note">${materials.length} ${plural(materials.length, ["материал", "материала", "материалов"])}</span>
      <span style="flex:1"></span>
      <button class="btn small ghost" data-act="mat-add" data-week="${wi}">＋ материал</button>
    </div>
    ${materials.map((m, mi) => `
      <div class="video-row">
        <select data-week="${wi}" data-mi="${mi}" data-mfield="kind" title="Тип материала">
          ${Object.entries(MAT_KIND).map(([k, label]) =>
            `<option value="${k}"${m.kind === k ? " selected" : ""}>${label}</option>`).join("")}
        </select>
        <input type="text" data-week="${wi}" data-mi="${mi}" data-mfield="title" value="${esc(m.title)}" placeholder="Название материала">
        <input type="text" data-week="${wi}" data-mi="${mi}" data-mfield="url" value="${esc(m.url)}" placeholder="Ссылка: видео, картинка, подкаст…">
        <button class="icon-btn" data-act="mat-del" data-week="${wi}" data-mi="${mi}" title="Удалить материал">✕</button>
      </div>
      <div class="video-row full"><input type="text" data-week="${wi}" data-mi="${mi}" data-mfield="note" value="${esc(m.note)}" placeholder="Описание — что это и зачем (одна строка)"></div>
      ${m.kind === "video" ? `<div class="video-row full"><input type="text" data-week="${wi}" data-mi="${mi}" data-mfield="subs" value="${esc(m.subs)}" placeholder="Субтитры — где взять (например: .ass с jimaku.cc)"></div>` : ""}`).join("")}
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
    <div class="week-days">${materialsEditorHtml(wi, week)}${days}</div>
    <div><button class="btn small ghost" data-act="day-add" data-week="${wi}">＋ день</button></div>
  </section>`;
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
  if (cd.length) badges.push("Cure Dolly");
  if (tk.length) badges.push("Tae Kim");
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
  /* одинарные кавычки внутри url(): строка встаёт в style="…" с двойными кавычками */
  const strip = strips[wi] ? `url('${strips[wi]}')` : "none";
  const materials = week.materials || [];
  const days = week.days.map((d, di) => dayPreviewHtml(startDay + di, d)).join("");
  const tasks = weekTasks(week);
  const kj = kanjiCount(week);
  return `<section class="week${allOpen ? "" : " closed"}" data-week="${wi}" style="--week-img:${strip}">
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
  document.querySelector(".lead").hidden = view;
  $("#plans-hint").hidden = view;
  $("#save-badge").textContent = view ? "Просмотр" : "Конструктор";
}

function renderWeeks() {
  const root = $("#weeks");
  if (mode === "edit") {
    root.innerHTML = plan.weeks.map((w, wi) => weekEditorHtml(wi, w)).join("");
    $("#toggle-all").hidden = true;
    $("#add-week-btn").hidden = false;
    $("#plans-hint").textContent = "Редактор: тема недели, дни и задания. Кнопка «Просмотр» сверху покажет план глазами ученика.";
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
    root.querySelectorAll(".week").forEach(el => el.classList.toggle("closed", !allOpen));
    matIdx = plan.weeks.map(() => 0);
    document.querySelectorAll(".cd-carousel").forEach(mountCarousel);
    plan.weeks.forEach((w, wi) => { if ((w.materials || []).length) renderMaterial(wi); });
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
  if (el.id === "plan-name") { plan.name = el.value; scheduleSave(); return; }
  if (el.dataset.mfield) {
    const m = plan.weeks[Number(el.dataset.week)]?.materials?.[Number(el.dataset.mi)];
    if (m) { m[el.dataset.mfield] = el.value; scheduleSave(); }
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
});
document.addEventListener("change", e => {
  const el = e.target;
  if (el.dataset.mfield === "kind") {
    const m = plan.weeks[Number(el.dataset.week)]?.materials?.[Number(el.dataset.mi)];
    if (m) { m.kind = el.value; saveState(); renderWeeks(); }
    return;
  }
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
    case "task-add": {
      const kind = btn.dataset.kind || "link";
      const t = { text: "" };
      if (kind === "grammar") { t.kind = "grammar"; t.note = ""; t.url = ""; }
      else if (kind === "kanji") { t.kind = "kanji"; }
      else if (kind === "words") { t.kind = "words"; t.url = "https://naminori.fun/vocab?level=N5&new=1"; }
      else if (kind === "review") { t.kind = "review"; }
      else { t.kind = "link"; t.url = ""; }
      if (btn.dataset.group) t.group = btn.dataset.group;
      week.days[di].tasks.push(t); break;
    }
    case "group-add": {
      week.days[di].tasks.push({ kind: "link", text: "", url: "", group: "g" + Date.now().toString(36) });
      break;
    }
    case "group-del": {
      const g = btn.dataset.group;
      week.days[di].tasks.forEach(t => { if (t.group === g) delete t.group; });
      break;
    }
    case "task-del":    week.days[di].tasks.splice(Number(btn.dataset.task), 1); break;
    case "mat-add":     week.materials.push({ kind: "link", title: "", url: "", note: "" }); break;
    case "mat-del":     week.materials.splice(Number(btn.dataset.mi), 1); break;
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
const openHelp = () => { helpOverlay.hidden = false; };
const closeHelp = () => { helpOverlay.hidden = true; };
$("#help-btn").onclick = openHelp;
$("#help-close").onclick = closeHelp;
$("#help-done").onclick = closeHelp;
helpOverlay.addEventListener("click", e => { if (e.target === helpOverlay) closeHelp(); });

/* инструкция майнинга — окно с блюром заднего плана */
const miningOverlay = $("#mining");
const openMining = () => { miningOverlay.hidden = false; };
const closeMining = () => { miningOverlay.hidden = true; };
$("#mining-close").onclick = closeMining;
$("#mining-done").onclick = closeMining;
miningOverlay.addEventListener("click", e => { if (e.target === miningOverlay) closeMining(); });
document.addEventListener("click", e => { if (e.target.closest("[data-guide]")) openMining(); });
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  if (!miningOverlay.hidden) closeMining();
  else if (!helpOverlay.hidden) closeHelp();
});

/* ---------------- start ---------------- */
loadState();
if (seededNow) mode = "view";      // готовый план — сразу «глазами ученика»
renderAll();
saveState();