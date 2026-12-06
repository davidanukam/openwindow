const COLORS = {
  indigo: "#5856d6",
  blue: "#0a84ff",
  teal: "#30b0c7",
  green: "#34c759",
  orange: "#ff9f0a",
  pink: "#ff375f",
  purple: "#bf5af2",
  red: "#ff453a",
  gray: "#8e8e93",
  graphite: "#8e8e93",
};
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const PRIORITY = [
  ["none", "No priority"],
  ["low", "Low", "", "prio-low"],
  ["medium", "Medium", "", "prio-medium"],
  ["high", "High", "", "prio-high"],
  ["urgent", "Urgent", "", "prio-urgent"],
];
const KINDS = [
  ["task", "Task"],
  ["bug", "Bug"],
  ["feature", "Feature"],
  ["improvement", "Improvement"],
];

const ACCENTS = [
  ["indigo", "Indigo", "#5856d6"],
  ["blue", "Blue", "#0a84ff"],
  ["teal", "Teal", "#30b0c7"],
  ["green", "Green", "#34c759"],
  ["orange", "Orange", "#ff9f0a"],
  ["pink", "Pink", "#ff375f"],
  ["purple", "Purple", "#bf5af2"],
  ["red", "Red", "#ff453a"],
  ["graphite", "Graphite", "#8e8e93"],
];

const DEFAULT_SETTINGS = {
  appearance: "system",
  accent: "indigo",
  density: "comfortable",
  done_window: "month",
  launch_page: "last",
  show_task_id: false,
  show_priority: true,
  show_due_date: true,
  show_labels: true,
  show_module: true,
  show_backlog: false,
  new_task_at_top: false,
  confirm_deletes: true,
  automatic_backups: true,
  last_backup_at: 0,
  preview_notes: false,
  detail_motion: false,
};

function loadSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem("openwindow.settings") || "{}") };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

const state = {
  snap: null,
  version: 0,
  projectId: localStorage.getItem("openwindow.project") || "",
  page: (localStorage.getItem("openwindow.page") || "board") === "home" ? "board" : (localStorage.getItem("openwindow.page") || "board"),
  layout: localStorage.getItem("openwindow.layout") || "kanban",
  settings: loadSettings(),
  storePath: "",
  booted: false,
  selected: localStorage.getItem("openwindow.task") || null,
  detailTab: "details",
  draft: null,
  saveTimer: 0,
  dialog: null,
  search: null,
  dragging: "",
  openMenu: "",
  calendar: null,
  collapsed: localStorage.getItem("openwindow.sidebar") === "collapsed",
  editingNotes: false,
  noteLine: 0,
  editingLabel: "",
  labelDraft: "",
  themeOpen: false,
  spaceSwipe: null,
  detailFor: null,
  dueOn: undefined,
  escBlurAt: 0,
  caret: null,
  sections: loadSections(),
};

function loadSections() {
  try {
    return JSON.parse(localStorage.getItem("openwindow.sections") || "{}");
  } catch {
    return {};
  }
}

const $ = (id) => document.getElementById(id);

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

async function call(command, args) {
  return window.__TAURI__.core.invoke(command, args || {});
}

function toast(message) {
  const node = $("toast");
  node.hidden = false;
  node.textContent = message;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { node.hidden = true; }, 3200);
}

function project() {
  return state.snap?.projects.find((item) => item.id === state.projectId) || null;
}

function board() {
  return state.snap?.board || null;
}

function taskById(id) {
  const data = board();
  if (!data) return null;
  return data.tasks.find((task) => task.id === id) || data.archived.find((task) => task.id === id) || null;
}

function code(task) {
  const current = project();
  return `${current ? current.key : "TASK"}-${task.number}`;
}

function shortDate(iso) {
  if (!iso) return "";
  const [year, month, day] = iso.split("-").map(Number);
  if (!month) return iso;
  return `${MONTHS_SHORT[month - 1]} ${day}${year ? "" : ""}`;
}

function typing() {
  const el = document.activeElement;
  if (!el || el.closest(".settings")) return false;
  if (el.classList.contains("label-name")) return true;
  const inField = el.closest("#detail, #overlay");
  return Boolean(inField && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT"));
}

function accentColor(name) {
  return ACCENTS.find((item) => item[0] === name)?.[2] || ACCENTS[0][2];
}

function hexToRgb(hex) {
  const value = String(hex || "").replace("#", "");
  if (value.length !== 6) return [0, 117, 222];
  return [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16));
}

function applyTheme() {
  if (state.spaceSwipe?.neighborId) {
    paintSwipeLook();
    return;
  }
  const appearance = state.settings.appearance;
  const look = themeLook();
  const mode = look.mode || "auto";
  let dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  if (mode === "dark") dark = true;
  else if (mode === "light") dark = false;
  else if (appearance === "dark") dark = true;
  else if (appearance === "light") dark = false;
  const root = document.documentElement;
  root.dataset.theme = dark ? "dark" : "light";
  root.style.setProperty("--accent", look.colors[0] || accentColor(state.settings.accent));
  root.style.setProperty("--chrome", themeBackground(look.colors, look.intensity, dark));
  root.style.setProperty("--grain", String(Math.max(0, Math.min(100, look.grain)) / 100));
  document.body.classList.remove("swiping");
  root.style.removeProperty("--chrome-next");
  root.style.removeProperty("--swipe");
  document.body.classList.toggle("compact", state.settings.density === "compact");
  document.body.classList.toggle("no-detail-motion", state.settings.detail_motion === false);
}

function persistSettings() {
  const scroller = document.querySelector(".settings-body");
  const scrollTop = scroller ? scroller.scrollTop : 0;
  localStorage.setItem("openwindow.settings", JSON.stringify(state.settings));
  applyTheme();
  render();
  const next = document.querySelector(".settings-body");
  if (!next) return;
  next.scrollTop = scrollTop;
  requestAnimationFrame(() => { next.scrollTop = scrollTop; });
}

async function openSettings() {
  state.dialog = { kind: "settings" };
  state.search = null;
  if (!state.storePath) {
    try { state.storePath = await call("store_path"); } catch { state.storePath = ""; }
  }
  render();
}

async function maybeBackup() {
  if (!state.settings.automatic_backups) return;
  if (Date.now() - (state.settings.last_backup_at || 0) < 86400000) return;
  try {
    await call("backup_now");
    state.settings.last_backup_at = Date.now();
    localStorage.setItem("openwindow.settings", JSON.stringify(state.settings));
  } catch { /* a failed daily backup stays quiet */ }
}

async function load() {
  const snap = await call("snapshot", { projectId: state.projectId || null, taskId: state.selected });
  state.snap = snap;
  state.version = snap.version;
  if (!project() && snap.projects.length) {
    state.projectId = snap.projects[0].id;
    localStorage.setItem("openwindow.project", state.projectId);
    return load();
  }
  const current = state.selected ? taskById(state.selected) : null;
  if (state.selected && !current) state.selected = null;
  if (current && (!state.draft || state.draft.id !== current.id)) state.draft = draftFrom(current);
  if (!state.booted) {
    state.booted = true;
    if (state.page === "home") state.page = "board";
    maybeBackup();
  }
  applyTheme();
  render();
}

function draftFrom(task) {
  return {
    id: task.id,
    title: task.title,
    notes: task.notes,
    priority: task.priority,
    kind: task.kind,
    due_date: task.due_date || "",
    module_id: task.module_id || "",
    label_ids: [...task.label_ids],
  };
}

async function saveProject(patch) {
  const current = project();
  if (!current) return;
  try {
    await call("update_project", { project: { ...current, ...patch } });
    await load();
  } catch (error) {
    toast(String(error));
  }
}

async function togglePin(kind, id) {
  const exists = (board()?.pins || []).some((pin) => pin.kind === kind && pin.item_id === id);
  try {
    if (exists) await call("unpin_item", { kind, itemId: id });
    else await call("pin_item", { kind, itemId: id });
    await load();
  } catch (error) {
    toast(String(error));
  }
}

async function saveDraft() {
  if (!state.draft) return;
  const draft = { ...state.draft, due_date: state.draft.due_date || null, module_id: state.draft.module_id || null };
  try {
    await call("save_task", { draft });
    await load();
  } catch (error) {
    toast(String(error));
  }
}

function scheduleSave() {
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(saveDraft, 700);
}

function rememberLabel() {
  const input = document.querySelector(".label-name");
  if (input && state.editingLabel) state.labelDraft = input.value;
}

function rememberDialog() {
  if (!state.dialog) return;
  const title = document.querySelector("form[data-form='task'] .composer-title");
  const notes = document.querySelector("form[data-form='task'] .composer-notes");
  const name = document.querySelector("form[data-form='project'] input[name='name']");
  if (title) state.dialog.title = title.value;
  if (notes) state.dialog.notes = notes.value;
  if (name) state.dialog.name = name.value;
}

function closeMenuNode() {
  document.querySelectorAll("body > .menu-list").forEach((node) => node.remove());
  document.querySelectorAll(".menu-field.open").forEach((node) => {
    node.classList.remove("open");
    const list = node.querySelector(".menu-list");
    if (list) list.style.display = "none";
  });
}

function captureFocus() {
  const el = document.activeElement;
  if (!el || (el.tagName !== "INPUT" && el.tagName !== "TEXTAREA")) return null;
  const type = (el.type || "text").toLowerCase();
  if (type === "range" || type === "checkbox" || type === "hidden" || type === "button") return null;
  return {
    field: el.dataset.field || "",
    line: el.dataset.line || "",
    id: el.id || "",
    label: el.classList.contains("label-name") ? el.dataset.id || "" : "",
    kind: el.classList.contains("detail-title") ? "detail-title"
      : el.classList.contains("composer-title") ? "composer-title"
      : el.classList.contains("composer-notes") ? "composer-notes"
      : el.classList.contains("live-line") ? "live-line"
      : el.classList.contains("label-name") ? "label-name"
      : el.id === "search-input" ? "search"
      : "",
    start: el.selectionStart,
    end: el.selectionEnd,
  };
}

function restoreFocus(saved) {
  if (!saved) return;
  let el = null;
  if (saved.id) el = document.getElementById(saved.id);
  if (!el && saved.kind === "detail-title") el = document.querySelector(".detail-title");
  if (!el && saved.kind === "composer-title") el = document.querySelector(".composer-title");
  if (!el && saved.kind === "composer-notes") el = document.querySelector(".composer-notes");
  if (!el && saved.kind === "live-line") el = document.querySelector(`.live-line[data-line="${saved.line}"]`);
  if (!el && saved.kind === "label-name") el = document.querySelector(`.label-name[data-id="${CSS.escape(saved.label)}"]`);
  if (!el && saved.field) el = document.querySelector(`#detail [data-field="${saved.field}"], #overlay [data-field="${saved.field}"]`);
  if (!el) return;
  el.focus();
  try {
    if (typeof saved.start === "number") el.setSelectionRange(saved.start, saved.end);
  } catch { /* some fields have no caret */ }
}

function syncOpenCard() {
  const draft = state.draft;
  if (!draft) return;
  const title = document.querySelector(`.card[data-id="${CSS.escape(draft.id)}"] .card-title`);
  if (title && title.textContent !== draft.title) title.textContent = draft.title;
}

function render() {
  rememberLabel();
  rememberDialog();
  const focus = captureFocus();
  const main = $("main");
  const scroller = main?.querySelector(".board, .list");
  const scroll = {
    mainLeft: main ? main.scrollLeft : 0,
    mainTop: main ? main.scrollTop : 0,
    left: scroller ? scroller.scrollLeft : 0,
    top: scroller ? scroller.scrollTop : 0,
  };
  const force = render.force;
  render.force = false;
  if (typing() && !force) {
    if (!state.openMenu) closeMenuNode();
    syncOpenCard();
    return;
  }
  const open = Boolean(state.selected) && state.page === "board";
  const opening = open && state.detailFor !== state.selected && state.settings.detail_motion !== false;
  state.detailFor = open ? state.selected : null;
  if (state.selected) localStorage.setItem("openwindow.task", state.selected);
  else localStorage.removeItem("openwindow.task");
  document.body.classList.toggle("with-detail", open);
  document.body.classList.toggle("sidebar-collapsed", state.collapsed);
  document.body.classList.toggle("no-detail-motion", state.settings.detail_motion === false);
  $("sidebar").innerHTML = sidebarHtml();
  $("main").innerHTML = mainHtml();
  syncThemePanel();
  const detail = $("detail");
  detail.hidden = !open;
  detail.innerHTML = open ? detailHtml() : "";
  detail.classList.toggle("opening", opening);
  $("overlay").innerHTML = overlayHtml();
  placeMenu();
  paintCalendar();
  quietFields();
  const remembered = !force && state.caret && Date.now() - state.caret.at < 2500 ? state.caret : null;
  const nextMain = $("main");
  if (nextMain) {
    nextMain.scrollLeft = scroll.mainLeft;
    nextMain.scrollTop = scroll.mainTop;
    const nextBoard = nextMain.querySelector(".board, .list");
    if (nextBoard) {
      nextBoard.scrollLeft = scroll.left;
      nextBoard.scrollTop = scroll.top;
    }
  }
  restoreFocus(focus || remembered);
  requestAnimationFrame(() => {
    const again = document.querySelector(".board, .list");
    if (!again) return;
    if (again.scrollLeft !== scroll.left) again.scrollLeft = scroll.left;
    if (again.scrollTop !== scroll.top) again.scrollTop = scroll.top;
  });
}

function quietFields() {
  document.querySelectorAll("form").forEach((form) => form.setAttribute("autocomplete", "off"));
  document.querySelectorAll("input, textarea").forEach((field) => {
    if (field.type === "hidden" || field.type === "range" || field.type === "checkbox") return;
    field.setAttribute("autocomplete", "off");
  });
}

const PLUS_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`;

function laneColor(status, name) {
  if (name === "In Review") return "#bf5af2";
  if (status === "done") return "#34c759";
  if (status === "doing") return "#ff9f0a";
  if (status === "todo") return "var(--accent)";
  return "#8e8e93";
}

function laneChoices(lanes) {
  return lanes.map((lane) => [lane.id, lane.name, laneColor(lane.status, lane.name)]);
}

const WORKSPACE_ICONS = [
  ["folder", "Folder"],
  ["book", "Book"],
  ["code", "Code"],
  ["briefcase", "Briefcase"],
  ["star", "Star"],
  ["flag", "Flag"],
  ["bolt", "Bolt"],
  ["globe", "Globe"],
  ["leaf", "Leaf"],
  ["music", "Music"],
  ["camera", "Camera"],
  ["cart", "Cart"],
  ["beaker", "Beaker"],
  ["plane", "Plane"],
  ["sun", "Sun"],
  ["moon", "Moon"],
  ["cloud", "Cloud"],
  ["key", "Key"],
  ["pencil", "Pencil"],
  ["chart", "Chart"],
  ["bug", "Bug"],
  ["rocket", "Rocket"],
  ["coffee", "Coffee"],
  ["heart", "Heart"],
];

function icon(name) {
  const paths = {
    home: '<path d="M4 11.5 12 4l8 7.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-8.5Z"/>',
    board: '<path d="M5 4h4v16H5zM10 4h4v10h-4zM15 4h4v13h-4z"/>',
    overview: '<path d="M5 5h6v6H5zM13 5h6v6h-6zM5 13h6v6H5zM13 13h6v6h-6z"/>',
    modules: '<path d="M4 6h16v4H4zM4 14h10v4H4z"/>',
    labels: '<path d="M4 12V5h7l9 9-7 7-9-9Z"/><circle cx="8.5" cy="8.5" r="1" fill="currentColor" stroke="none"/>',
    archive: '<path d="M4 5h16v4H4zM6 11h12v8H6z"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
    status: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/>',
    type: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 2.5 2.5L16 9"/>',
    priority: '<path d="M5 19V5M5 15h4M5 11h8M5 7h12"/>',
    due: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3.5v4M16 3.5v4M4 10h16"/>',
    module: '<path d="M12 3 20 7.5v9L12 21 4 16.5v-9L12 3Z"/>',
    notes: '<path d="M6 4h9l3 3v13H6z"/><path d="M14 4v4h4M8 12h8M8 16h6"/>',
    expand: '<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    pin: '<path d="M9 4h6l-1 6 3 2v2H7v-2l3-2-1-6Z"/><path d="M12 14v6"/>',
    palette: '<circle cx="12" cy="12" r="8"/><circle cx="9" cy="10" r="1" fill="currentColor" stroke="none"/><circle cx="13" cy="8" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1" fill="currentColor" stroke="none"/>',
    folder: '<path d="M3 7h6l2 2h10v10H3z"/>',
    book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 0-3 3z"/><path d="M5 4v16"/>',
    code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13 6l-2 12"/>',
    briefcase: '<rect x="3" y="7" width="18" height="12" rx="2"/><path d="M8 7V5h8v2"/>',
    star: '<path d="m12 3 2.5 5.5L20 9.5l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-1z"/>',
    flag: '<path d="M6 20V4m0 0h11l-2 4 2 4H6"/>',
    bolt: '<path d="M13 3 5 14h7l-1 7 8-11h-7l1-7Z"/>',
    globe: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c2.5 2.5 2.5 13 0 16M12 4c-2.5 2.5-2.5 13 0 16"/>',
    leaf: '<path d="M5 19C5 11 11 5 19 5c0 8-6 14-14 14Z"/><path d="M8 16c2-2 4-5 5-8"/>',
    music: '<path d="M9 18a3 3 0 1 1-2-2.8V6l10-2v10"/><circle cx="17" cy="14" r="2"/>',
    camera: '<path d="M4 8h4l2-2h4l2 2h4v10H4z"/><circle cx="12" cy="13" r="3"/>',
    cart: '<path d="M4 5h2l2 11h10l2-8H7"/><circle cx="9" cy="19" r="1"/><circle cx="17" cy="19" r="1"/>',
    beaker: '<path d="M9 3h6M10 3v6L5 19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2l-5-10V3"/>',
    plane: '<path d="M3 13l18-8-6 16-4-6-8-2Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.5 5.5l1.5 1.5M17 17l1.5 1.5M18.5 5.5 17 7M7 17l-1.5 1.5"/>',
    moon: '<path d="M16 3a8 8 0 1 0 5 13 7 7 0 0 1-5-13Z"/>',
    cloud: '<path d="M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11-2A4 4 0 0 0 7 18Z"/>',
    key: '<circle cx="8" cy="14" r="3"/><path d="M11 14h10v3M17 14v3"/>',
    pencil: '<path d="M4 20h4l11-11-4-4L4 16v4Z"/><path d="m13 7 4 4"/>',
    chart: '<path d="M4 19V5M4 19h16"/><path d="M8 16v-5M12 16V8M16 16v-3"/>',
    bug: '<path d="M8 9a4 4 0 0 1 8 0v3a4 4 0 0 1-8 0z"/><path d="M4 10h4M16 10h4M4 15h4M16 15h4M12 9v7"/>',
    rocket: '<path d="M12 19s6-3 6-10a6 6 0 0 0-12 0c0 7 6 10 6 10Z"/><path d="M9 19c-2 1-3 3-3 3s2-1 3-3M15 19c2 1 3 3 3 3s-2-1-3-3"/>',
    coffee: '<path d="M5 8h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z"/><path d="M16 9h2a3 3 0 0 1 0 6h-2M6 21h10"/>',
    heart: '<path d="M12 19s-7-4.4-7-9a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 4.6-7 9-7 9Z"/>',
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">${paths[name] || ""}</svg>`;
}

function workspaceMark(item, index) {
  if (index === 0) return icon("home");
  const name = item.icon && item.icon !== "folder" ? item.icon : "folder";
  return icon(name);
}

function sideSection(id, title, body) {
  const closed = Boolean(state.sections[id]);
  return `<button type="button" class="section-head" data-action="toggle-section" data-section="${id}" aria-expanded="${closed ? "false" : "true"}"><span>${title}</span><i class="chevron${closed ? " closed" : ""}"></i></button>${closed ? "" : body}`;
}

function sidePageInner(data) {
  const archived = data?.archived?.length || 0;
  const pages = [
    ["overview", "Overview", "overview"],
    ["board", "Board", "board"],
    ["modules", "Modules", "modules"],
    ["labels", "Labels", "labels"],
    ["archived", `Archived (${archived})`, "archive"],
  ];
  const rows = pages.map(([id, label, mark]) =>
    `<button class="nav-row${state.page === id ? " active" : ""}" data-action="page" data-page="${id}" title="${esc(label)}">${icon(mark)}<span>${esc(label)}</span></button>`
  ).join("");
  if (!data) return rows;
  const labels = (data.labels || []).map((item) => {
    const color = COLORS[item.color] || item.color || COLORS.blue;
    return `<button class="label-nav" data-action="page" data-page="labels" title="${esc(item.name)}"><i class="dot" style="background:${esc(color)}"></i><span>${esc(item.name)}</span></button>`;
  }).join("");
  const pins = (data.pins || []).map((pin) => {
    if (pin.kind === "module") {
      const item = (data.modules || []).find((module) => module.id === pin.item_id);
      if (!item) return "";
      return `<button class="label-nav" data-action="page" data-page="modules">${icon("modules")}<span>${esc(item.name)}</span></button>`;
    }
    const task = (data.tasks || []).find((item) => item.id === pin.item_id);
    if (!task) return "";
    return `<button class="label-nav" data-action="open-task" data-id="${esc(task.id)}">${icon("pin")}<span>${esc(task.title)}</span></button>`;
  }).join("");
  const modules = (data.modules || []).map((item) =>
    `<button class="label-nav" data-action="page" data-page="modules">${icon("module")}<span>${esc(item.name)}</span></button>`
  ).join("");
  const pinnedSection = pins ? sideSection("pinned", "Pinned", `<div class="side-labels">${pins}</div>`) : "";
  const laterSections = [
    labels ? sideSection("labels", "Labels", `<div class="side-labels">${labels}</div>`) : "",
    modules ? sideSection("modules", "Modules", `<div class="side-labels">${modules}</div>`) : "",
  ].join("");
  return `${rows}${pinnedSection}${laterSections}`;
}

function leadingProjectId() {
  const swipe = state.spaceSwipe;
  if (swipe?.neighborId && Math.abs(swipe.offset) > (swipe.width || 1) * 0.5) return swipe.neighborId;
  return swipe?.anchorId || state.projectId;
}

function sidebarHtml() {
  const swipe = state.spaceSwipe;
  const dots = (state.snap?.projects || []).map((item, index) =>
    `<button class="project-dot${item.id === leadingProjectId() ? " active" : ""}" data-action="project" data-id="${esc(item.id)}" title="${esc(item.name)}">${workspaceMark(item, index)}</button>`
  ).join("");
  const collapsed = state.collapsed;
  const offset = swipe?.offset || 0;
  const transition = swipe?.animating ? `transform ${swipe.duration}ms cubic-bezier(0.3, 0.55, 0.25, 1)` : "none";
  const neighbor = swipe?.neighborId
    ? `<div class="side-page neighbor" style="left:${swipe.side > 0 ? "100%" : "-100%"}">${sidePageInner(swipe.neighborSnap?.board)}</div>`
    : "";
  return `
    <div class="side-top">
      <button class="search-pill" data-action="search">Search <span>Ctrl+K</span></button>
      <button class="icon-btn" data-action="toggle-sidebar" title="${collapsed ? "Expand sidebar" : "Collapse sidebar"}" aria-label="${collapsed ? "Expand sidebar" : "Collapse sidebar"}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></svg>
      </button>
    </div>
    <div class="side-viewport">
      <div class="side-track" style="transform:translateX(${offset}px);transition:${transition}">
        <div class="side-page">${sidePageInner(board())}</div>
        ${neighbor}
      </div>
    </div>
    <div class="side-bottom">
      <button class="icon-btn" data-action="settings" title="Settings" aria-label="Settings">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 13.5a7.6 7.6 0 0 0 .1-3l1.8-1.1-2-3.5-2.1.6a7.8 7.8 0 0 0-2.6-1.5L14.2 2h-4.4l-.4 2.5a7.8 7.8 0 0 0-2.6 1.5l-2.1-.6-2 3.5L4.5 10.5a7.6 7.6 0 0 0 .1 3l-1.8 1.1 2 3.5 2.1-.6a7.8 7.8 0 0 0 2.6 1.5l.4 2.5h4.4l.4-2.5a7.8 7.8 0 0 0 2.6-1.5l2.1.6 2-3.5-1.8-1.1Z"/></svg>
      </button>
      <div class="workspace-pill">${dots}</div>
      <button class="project-add" data-action="new-project" title="New workspace" aria-label="New workspace">${PLUS_ICON}</button>
    </div>`;
}

function mainHtml() {
  if (!state.snap) return `<div class="page"><div class="home">Loading…</div></div>`;
  if (!project()) return `<div class="page"><div class="home"><h2>No workspaces yet</h2><p class="muted">Create one to start a board.</p><button class="primary" data-action="new-project">New workspace</button></div></div>`;
  if (state.page === "overview") return overviewHtml();
  if (state.page === "modules") return modulesHtml();
  if (state.page === "labels") return labelsHtml();
  if (state.page === "archived") return archivedHtml();
  return boardHtml();
}

function themeButton() {
  return `<button class="icon-btn" data-action="theme" title="Workspace theme" aria-label="Workspace theme">${icon("palette")}</button>`;
}

function crumb(page) {
  const name = esc(project().name);
  return `<div class="crumb">${name} <span>› ${esc(page)}</span></div>`;
}

function overviewHtml() {
  const data = board();
  const counts = data.lanes.map((lane) => {
    const count = data.tasks.filter((task) => task.lane_id === lane.id).length;
    return `<div class="count-card"><span class="muted">${esc(lane.name)}</span><strong>${count}</strong></div>`;
  }).join("");
  const open = data.tasks.filter((task) => task.status !== "done").length;
  return `<div class="page"><div class="page-head">${crumb("Overview")}<div class="grow"></div>${themeButton()}</div><div class="overview"><p>${open} open</p><div class="count-grid">${counts}</div></div></div>`;
}

function modulesHtml() {
  const data = board();
  const rows = data.modules.map((item) => {
    const mine = data.tasks.filter((task) => task.module_id === item.id);
    const done = mine.filter((task) => task.status === "done").length;
    const pct = mine.length ? Math.round((done / mine.length) * 100) : 0;
    const pinned = (data.pins || []).some((pin) => pin.kind === "module" && pin.item_id === item.id);
    return `<div class="entity"><div class="grow"><strong>${esc(item.name)}</strong><div class="muted">${done} of ${mine.length} done</div><div class="meter"><span style="width:${pct}%"></span></div></div><button class="ghost" data-action="pin" data-kind="module" data-id="${esc(item.id)}">${pinned ? "Unpin" : "Pin"}</button><button class="ghost" data-action="delete-module" data-id="${esc(item.id)}">Delete</button></div>`;
  }).join("") || `<p class="muted">No modules in this workspace yet.</p>`;
  return `<div class="page"><div class="page-head">${crumb("Modules")}<div class="grow"></div>${themeButton()}</div><div class="stack narrow"><form class="entity-form" data-form="module"><input class="field" name="name" placeholder="New module" required><button class="primary">Add</button></form>${rows}</div></div>`;
}

function labelColorMenu(item) {
  const key = `label-color-${item.id}`;
  const open = state.openMenu === key;
  const current = COLORS[item.color] || item.color || COLORS.blue;
  const swatches = Object.keys(COLORS).slice(0, 8).map((name) => {
    const label = name.charAt(0).toUpperCase() + name.slice(1);
    return `<button type="button" class="menu-item${item.color === name ? " active" : ""}" data-action="label-color" data-id="${esc(item.id)}" data-color="${name}"><span class="menu-label"><i class="dot" style="background:${COLORS[name]}"></i>${label}</span></button>`;
  }).join("");
  return `<div class="menu-field${open ? " open" : ""}"><button type="button" class="dot-btn" data-action="menu-toggle" data-field="${key}" title="Color" aria-label="Color" style="background:${esc(current)}"></button><div class="menu-list" role="listbox">${swatches}</div></div>`;
}

function labelsHtml() {
  const data = board();
  const rows = data.labels.map((item) => {
    const mine = data.tasks.filter((task) => (task.label_ids || []).includes(item.id));
    const done = mine.filter((task) => task.status === "done").length;
    const pct = mine.length ? Math.round((done / mine.length) * 100) : 0;
    const progress = mine.length ? `${done} of ${mine.length} done` : "No work items yet";
    const value = state.editingLabel === item.id ? state.labelDraft : item.name;
    return `<div class="entity">${labelColorMenu(item)}<div class="grow"><input class="label-name" data-id="${esc(item.id)}" value="${esc(value)}" aria-label="Label name"><div class="muted">${progress}</div><div class="meter"><span style="width:${pct}%"></span></div></div><button class="ghost" data-action="delete-label" data-id="${esc(item.id)}">Delete</button></div>`;
  }).join("") || `<p class="muted">No labels in this workspace yet.</p>`;
  const swatches = Object.keys(COLORS).slice(0, 8).map((name, index) =>
    `<button type="button" data-action="swatch" data-color="${name}" class="${index === 0 ? "active" : ""}" style="background:${COLORS[name]}"></button>`
  ).join("");
  return `<div class="page"><div class="page-head">${crumb("Labels")}<div class="grow"></div>${themeButton()}</div><div class="stack narrow"><form class="entity-form" data-form="label"><input class="field" name="name" placeholder="New label" required><input type="hidden" name="color" value="blue"><div class="colors">${swatches}</div><button class="primary">Add</button></form>${rows}</div></div>`;
}

function archivedHtml() {
  const rows = board().archived.map((task) =>
    `<div class="stack-row"><div class="grow"><div class="muted">${esc(code(task))}</div><strong>${esc(task.title)}</strong></div><button class="ghost" data-action="restore" data-id="${esc(task.id)}">Restore</button></div>`
  ).join("") || `<p class="muted">Nothing archived.</p>`;
  return `<div class="page"><div class="page-head">${crumb("Archived")}<div class="grow"></div>${themeButton()}</div><div class="stack narrow">${rows}</div></div>`;
}

function shownOnBoard(lane, tasks) {
  if (lane.status !== "done" || state.settings.done_window === "all") return tasks;
  const days = state.settings.done_window === "week" ? 7 : 30;
  const cutoff = Date.now() - days * 86400000;
  return tasks.filter((task) => !task.completed_at || task.completed_at >= cutoff);
}

function boardHtml() {
  const data = board();
  const lanes = data.lanes
    .filter((lane) => state.settings.show_backlog || lane.status !== "backlog")
    .map((lane) => laneHtml(lane, shownOnBoard(lane, data.tasks.filter((task) => task.lane_id === lane.id))))
    .join("");
  const kanban = state.layout !== "list";
  const layoutName = kanban ? "Kanban" : "List";
  const layoutIcon = kanban ? "board" : "list";
  return `<div class="page">
    <div class="page-head">
      ${crumb("Board")}
      <div class="grow"></div>
      <button class="header-btn" data-action="layout" data-layout="${kanban ? "list" : "kanban"}" title="${layoutName}">${icon(layoutIcon)}<span>${layoutName}</span></button>
      ${themeButton()}
      <button class="primary" data-action="new-task">Add work item</button>
    </div>
    <div class="${kanban ? "board" : "list"}">${lanes}</div>
  </div>`;
}

function laneHtml(lane, tasks) {
  const cards = tasks
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .map(cardHtml)
    .join("");
  const placeholder = cards ? "" : `<div class="empty">Drop tasks here</div>`;
  return `<section class="lane" data-lane="${esc(lane.id)}" data-drop="lane">
    <div class="lane-head"><span class="dot" style="background:${laneColor(lane.status, lane.name)}"></span><span class="lane-name">${esc(lane.name)}</span><span class="lane-count">${tasks.length}</span><button class="lane-add" data-action="new-task" data-lane="${esc(lane.id)}" title="Add work item" aria-label="Add work item">${PLUS_ICON}</button></div>
    ${cards}${placeholder}
    <button class="lane-new" data-action="new-task" data-lane="${esc(lane.id)}">+ New task</button>
  </section>`;
}

function cardHtml(task) {
  const chips = [];
  const settings = state.settings;
  const data = board();
  if (settings.show_priority && task.priority && task.priority !== "none") chips.push(`<span class="chip ${esc(task.priority)}">${esc(labelOf(PRIORITY, task.priority))}</span>`);
  if (settings.show_labels) {
    for (const id of task.label_ids || []) {
      const label = data.labels.find((item) => item.id === id);
      if (!label) continue;
      const color = COLORS[label.color] || label.color || COLORS.blue;
      chips.push(`<span class="chip label"><i class="dot" style="background:${esc(color)}"></i>${esc(label.name)}</span>`);
    }
  }
  if (settings.show_module && task.module_id) {
    const module = data.modules.find((item) => item.id === task.module_id);
    if (module) chips.push(`<span class="chip">${esc(module.name)}</span>`);
  }
  if (settings.show_due_date && task.due_date) chips.push(`<span class="chip">${esc(shortDate(task.due_date))}</span>`);
  const pinned = (data.pins || []).some((pin) => pin.kind === "task" && pin.item_id === task.id);
  const id = settings.show_task_id ? `<div class="card-id">${esc(code(task))}</div>` : "";
  const mark = pinned ? `<span class="card-pin" title="Pinned">${icon("pin")}</span>` : "";
  return `<div class="card${task.id === state.selected ? " selected" : ""}${pinned ? " pinned" : ""}" role="button" tabindex="0" draggable="true" data-action="open-task" data-id="${esc(task.id)}">
    ${mark}
    ${id}
    <div class="card-title">${esc(task.title)}</div>
    <div class="card-chips">${chips.join("")}</div>
  </div>`;
}

function labelOf(pairs, value) {
  return pairs.find((pair) => pair[0] === value)?.[1] || value;
}

function detailHtml() {
  const task = taskById(state.selected);
  if (!task) return "";
  if (!state.draft || state.draft.id !== task.id) state.draft = draftFrom(task);
  const draft = state.draft;
  const data = board();
  const body = state.detailTab === "history" ? historyHtml(data.history) : detailBody(task, draft, data);
  return detailFrame(task, body);
}

function historyLabel(field) {
  const names = {
    created: "Created",
    title: "Title",
    notes: "Notes",
    status: "Status",
    type: "Type",
    priority: "Priority",
    "due date": "Due date",
    module: "Module",
    labels: "Labels",
    cycle: "Cycle",
    archived: "Archived",
    restored: "Restored",
  };
  return names[field] || field;
}

function historyWhen(millis) {
  if (!millis) return "";
  return new Date(millis).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

function historyHtml(history) {
  const rows = (history || []).map((change) => {
    const from = change.old_value || "None";
    const to = change.new_value || "None";
    return `<article class="history-item"><div class="history-top"><strong>${esc(historyLabel(change.field))}</strong><span class="muted">${esc(historyWhen(change.at))}</span></div><div class="history-change">${esc(from)} <span>→</span> ${esc(to)}</div></article>`;
  }).join("");
  return rows || `<p class="muted">No changes yet.</p>`;
}

function detailBody(task, draft, data) {
  const lanes = laneChoices(data.lanes);
  const modules = [["", "None"]].concat(data.modules.map((item) => [item.id, item.name]));
  return `
    <input class="detail-title" data-field="title" value="${esc(draft.title)}">
    <div class="prop-card">
      ${propRow("status", "Status", menuField("lane", task.lane_id, lanes, "", "pill"))}
      ${propRow("type", "Type", menuField("kind", draft.kind, KINDS, "", "pill"))}
      ${propRow("priority", "Priority", menuField("priority", draft.priority, PRIORITY, "", "pill"))}
      ${propRow("labels", "Labels", labelControl(draft.label_ids, data.labels, "labels"))}
      ${propRow("due", "Due date", dueControl("detail", dueShown("detail", draft.due_date), "due", draft.due_date))}
      ${propRow("module", "Module", menuField("module", draft.module_id || "", modules, "", "pill"))}
    </div>
    ${notesCard(draft)}
    <div class="detail-actions">
      <button class="header-btn" data-action="done" data-id="${esc(task.id)}">Done</button>
      <button class="header-btn" data-action="pin" data-kind="task" data-id="${esc(task.id)}">${(data.pins || []).some((pin) => pin.kind === "task" && pin.item_id === task.id) ? "Unpin" : "Pin"}</button>
      <button class="header-btn" data-action="archive" data-id="${esc(task.id)}">Archive</button>
      <button class="ghost" data-action="delete" data-id="${esc(task.id)}">Delete</button>
    </div>`;
}

function propRow(mark, label, control) {
  return `<div class="prop-row"><span class="prop-name">${icon(mark)}<span>${label}</span></span><div class="prop-control">${control}</div></div>`;
}

function labelControl(ids, labels, menuKey) {
  const chips = ids.map((id) => {
    const label = labels.find((item) => item.id === id);
    if (!label) return "";
    const color = COLORS[label.color] || label.color || COLORS.blue;
    return `<span class="label-chip"><i class="dot" style="background:${esc(color)}"></i>${esc(label.name)}</span>`;
  }).join("");
  const open = state.openMenu === menuKey;
  const items = labels.map((item) => {
    const on = ids.includes(item.id);
    const color = COLORS[item.color] || item.color || COLORS.blue;
    return `<button type="button" class="menu-item${on ? " active" : ""}" data-action="toggle-label" data-id="${esc(item.id)}"><span class="menu-label"><i class="dot" style="background:${esc(color)}"></i>${esc(item.name)}</span>${on ? "<span>✓</span>" : ""}</button>`;
  }).join("") || `<p class="muted menu-empty">No labels yet</p>`;
  const menu = `<div class="menu-field${open ? " open" : ""}"><button type="button" class="prop-pill menu-button plus" data-action="menu-toggle" data-field="${esc(menuKey)}" aria-label="Labels">${PLUS_ICON}</button><div class="menu-list" role="listbox">${items}</div></div>`;
  if (menuKey.startsWith("task-") || menuKey.startsWith("edit-")) return `${chips ? `<span class="label-chips">${chips}</span>` : ""}${menu}`;
  return `<div class="label-line"><div class="label-chips">${chips}</div>${menu}</div>`;
}

function notesCard(draft) {
  const body = state.editingNotes
    ? liveNotes(draft.notes)
    : (draft.notes.trim()
      ? `<div class="markdown" data-action="edit-notes">${markdown(draft.notes)}</div>`
      : `<button type="button" class="notes-empty" data-action="edit-notes">Add a description…</button>`);
  return `<div class="notes-card"><div class="prop-name">${icon("notes")}<span>Notes</span></div>${body}</div>`;
}

function liveNotes(text) {
  const lines = String(text ?? "").split("\n");
  const active = Math.max(0, Math.min(state.noteLine || 0, Math.max(lines.length - 1, 0)));
  const before = lines.slice(0, active).join("\n");
  const after = lines.slice(active + 1).join("\n");
  const beforeHtml = before.trim() ? `<div class="markdown" data-action="note-line" data-line="0">${markdown(before)}</div>` : "";
  const afterHtml = after.trim() ? `<div class="markdown" data-action="note-line" data-line="${active + 1}">${markdown(after)}</div>` : "";
  return `<div class="live-notes">${beforeHtml}<input class="live-line" data-line="${active}" value="${esc(lines[active] || "")}">${afterHtml}</div>`;
}

function detailFrame(task, body) {
  const current = project();
  return `
    <div class="detail-top">
      <div class="detail-tabs">
        <button data-action="detail-tab" data-tab="details" class="${state.detailTab === "details" ? "active" : ""}">Details</button>
        <button data-action="detail-tab" data-tab="history" class="${state.detailTab === "history" ? "active" : ""}">History</button>
      </div>
      <button class="icon-btn" data-action="zoom-task" title="Open" aria-label="Open">${icon("expand")}</button>
      <button class="icon-btn" data-action="close-detail" title="Close" aria-label="Close">${icon("close")}</button>
    </div>
    <div class="detail-crumb">${esc(current ? current.name : "Workspace")} <span>› ${esc(code(task))}</span></div>
    ${body}`;
}

function inlineMarkdown(text) {
  return esc(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|\s)\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
}

const CODE_LANGS = {
  js: "c", javascript: "c", ts: "c", typescript: "c", java: "c", c: "c", cpp: "c", csharp: "c", cs: "c",
  kt: "c", kotlin: "c", swift: "c", go: "c", rust: "c", rs: "c", php: "c", scala: "c",
  py: "py", python: "py", rb: "rb", ruby: "rb", sql: "sql", bash: "sh", sh: "sh", shell: "sh", zsh: "sh",
  html: "html", xml: "xml", css: "css", json: "json", yaml: "yaml", yml: "yaml", toml: "toml", md: "md", markdown: "md",
};
const CODE_WORDS = {
  c: "break case const continue default else enum fn for function if impl let loop match mut pub return struct switch trait type var void while class interface public private protected static async await new this super import from export package func",
  py: "and as assert async await break class continue def elif else except False finally for from global if import in is lambda None not or pass raise return True try while with yield",
  rb: "begin class def else elsif end false if module nil not or rescue return self super true unless until when while yield",
  sql: "select from where insert into update delete join left right inner on group by order limit as create table and or not null primary key",
  sh: "if then else elif fi for while do done case esac function in echo export",
};

function highlight(code, lang) {
  const kind = CODE_LANGS[String(lang || "").toLowerCase()] || "";
  const escaped = esc(code);
  if (kind === "html" || kind === "xml") return escaped.replace(/(&lt;\/?[\w:-]+)/g, '<span class="tok-key">$1</span>');
  const words = new Set((CODE_WORDS[kind] || "").split(" "));
  return escaped.split(/(&quot;.*?&quot;|&#39;.*?&#39;|\/\/.*|#.*|\b[A-Za-z_][A-Za-z0-9_]*\b)/g).map((part) => {
    if (!part) return "";
    if (part.startsWith("&quot;") || part.startsWith("&#39;")) return `<span class="tok-str">${part}</span>`;
    if (part.startsWith("//") || (kind === "py" || kind === "sh" || kind === "rb" || kind === "yaml") && part.startsWith("#")) return `<span class="tok-cmt">${part}</span>`;
    if (words.has(part)) return `<span class="tok-key">${part}</span>`;
    return part;
  }).join("");
}

function markdown(text) {
  const lines = String(text ?? "").replace(/\r\n/g, "\n").split("\n");
  let html = "";
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (line.startsWith("```")) {
      const lang = line.slice(3).trim();
      const block = [];
      index += 1;
      while (index < lines.length && !lines[index].startsWith("```")) {
        block.push(lines[index]);
        index += 1;
      }
      html += `<div class="code-block"><div class="code-bar"><span>${esc(lang || "text")}</span><button type="button" data-action="copy-code">Copy</button></div><pre><code>${highlight(block.join("\n"), lang)}</code></pre></div>`;
      if (index < lines.length) index += 1;
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      html += `<h${heading[1].length}>${inlineMarkdown(heading[2])}</h${heading[1].length}>`;
      index += 1;
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (index < lines.length && /^\s*[-*]\s+/.test(lines[index])) {
        items.push(`<li>${inlineMarkdown(lines[index].replace(/^\s*[-*]\s+/, ""))}</li>`);
        index += 1;
      }
      html += `<ul>${items.join("")}</ul>`;
      continue;
    }
    if (!line.trim()) {
      index += 1;
      continue;
    }
    html += `<p>${inlineMarkdown(line)}</p>`;
    index += 1;
  }
  return html;
}

function overlayHtml() {
  if (state.search) return searchHtml();
  if (state.dialog?.kind === "project") return projectDialog();
  if (state.dialog?.kind === "task") return taskDialog();
  if (state.dialog?.kind === "edit") return editDialog();
  if (state.dialog?.kind === "settings") return settingsDialog();
  return "";
}

function choiceRow(name, options) {
  return `<div class="segment">${options.map(([value, label]) =>
    `<button type="button" class="header-btn${state.settings[name] === value ? " active" : ""}" data-action="setting" data-setting="${name}" data-value="${value}">${label}</button>`
  ).join("")}</div>`;
}

function settingRow(label, control) {
  return `<div class="setting-row"><span>${label}</span><div class="setting-control">${control}</div></div>`;
}

function switchControl(name) {
  const on = Boolean(state.settings[name]);
  return `<button type="button" class="switch${on ? " on" : ""}" role="switch" aria-checked="${on ? "true" : "false"}" data-action="toggle-setting" data-setting="${name}"></button>`;
}

function settingsDialog() {
  return `<div class="scrim centered" data-action="close-overlay"><form class="dialog settings" data-stop="1">
    <div class="settings-head"><h2>Settings</h2><button type="button" class="icon-btn" data-action="close-overlay" aria-label="Close">${icon("close")}</button></div>
    <div class="settings-body">
      ${settingRow("Appearance", choiceRow("appearance", [["system", "System"], ["light", "Light"], ["dark", "Dark"]]))}
      ${settingRow("Card density", choiceRow("density", [["comfortable", "Comfortable"], ["compact", "Compact"]]))}
      ${settingRow("Done tasks on the board", choiceRow("done_window", [["week", "Last 7 days"], ["month", "Last 30 days"], ["all", "All done tasks"]]))}
      ${settingRow("Slide the task panel in", switchControl("detail_motion"))}
      ${settingRow("Show task id", switchControl("show_task_id"))}
      ${settingRow("Show priority", switchControl("show_priority"))}
      ${settingRow("Show due date", switchControl("show_due_date"))}
      ${settingRow("Show labels", switchControl("show_labels"))}
      ${settingRow("Show module", switchControl("show_module"))}
      ${settingRow("Show backlog column", switchControl("show_backlog"))}
      ${settingRow("New tasks go to the top of the lane", switchControl("new_task_at_top"))}
      ${settingRow("Confirm before deleting", switchControl("confirm_deletes"))}
      ${settingRow("Daily JSON backup", switchControl("automatic_backups"))}
      ${settingRow("Preview notes as Markdown", switchControl("preview_notes"))}
      <p class="muted settings-keys">Ctrl+K search · Ctrl+N new work item · Ctrl+Shift+N new workspace · Ctrl+, settings · Ctrl+\\ sidebar · Ctrl+Enter done</p>
      <p class="muted settings-path">${esc(state.storePath)}</p>
      <div class="dialog-actions">
        <button type="button" class="ghost" data-action="backup">Back up now</button>
        <button type="button" class="ghost" data-action="reveal-data">Show data folder</button>
      </div>
    </div>
  </form></div>`;
}

function searchHtml() {
  const results = state.search.results;
  const tasks = (results?.tasks || []).map((task) =>
    `<button class="result" data-action="pick-search" data-kind="task" data-id="${esc(task.id)}" data-project="${esc(task.project_id)}"><strong>${esc(task.title)}</strong><div class="muted">${esc(task.number)}</div></button>`
  ).join("");
  const projects = (results?.projects || []).map((item) =>
    `<button class="result" data-action="pick-search" data-kind="project" data-id="${esc(item.id)}">${esc(item.name)}</button>`
  ).join("");
  const empty = state.search.query && !tasks && !projects ? `<p class="muted">No matches.</p>` : "";
  return `<div class="scrim centered" data-action="close-overlay"><div class="palette" data-stop="1"><input id="search-input" placeholder="Search tasks, or a workspace" value="${esc(state.search.query)}"><div id="search-results">${projects}${tasks}${empty}</div></div></div>`;
}

function iconGrid(chosen) {
  return WORKSPACE_ICONS.map(([id, label]) =>
    `<button type="button" class="icon-choice${id === chosen ? " active" : ""}" data-action="pick-icon" data-icon="${id}" data-name="${esc(label)} ${id}" title="${esc(label)}">${icon(id)}</button>`
  ).join("");
}

function projectDialog() {
  const dialog = state.dialog;
  const chosen = dialog.icon || "folder";
  return `<div class="scrim centered" data-action="close-overlay"><form class="dialog" data-form="project" data-stop="1"><h2>New workspace</h2><input class="field" name="name" value="${esc(dialog.name || "")}" placeholder="Workspace name" required autofocus><div class="icon-section"><div class="icon-section-title">Icon</div><div class="icon-grid">${iconGrid(chosen)}</div></div><div class="dialog-actions"><button type="button" class="ghost" data-action="close-overlay">Cancel</button><button class="primary">Create</button></div></form></div>`;
}

const THEME_PRESETS = [
  ["#E5484D", "#F76B15", "#FFC53D", "#46A758", "#12A594", "#0090FF", "#3E63DD", "#8E4EC6", "#D6409F"],
  ["#F4C2C2", "#F8D5B5", "#F6E7A8", "#C8E6C0", "#B8E3DC", "#BBD8F2", "#C9C8F2", "#DCC6EE", "#F1C4DD"],
  ["#FFFFFF", "#E4E4E4", "#C4C4C4", "#9C9C9C", "#747474", "#4E4E4E", "#2C2C2C", "#000000"],
];

function hsbRgb({ h, s, b }) {
  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = b * (1 - s);
  const q = b * (1 - f * s);
  const t = b * (1 - (1 - f) * s);
  return [[b, t, p], [q, b, p], [p, b, t], [p, q, b], [t, p, b], [b, p, q]][((i % 6) + 6) % 6].map((v) => Math.round(v * 255));
}

function hsbCss(color, alpha = 1) {
  return `rgba(${hsbRgb(color).join(", ")}, ${alpha})`;
}

function hsbOf(hex) {
  const [r, g, b] = hexToRgb(hex).map((channel) => channel / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: ((h / 6) + 1) % 1, s: max ? d / max : 0, b: max };
}

function colorHex(color) {
  return `#${hsbRgb(color).map((channel) => channel.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

function themeLook() {
  const current = project();
  const editor = state.themeOpen && state.themeEditor && state.themeEditor.projectId === current?.id ? state.themeEditor : null;
  if (editor?.colorsDirty) {
    return {
      colors: editor.handles.map(colorHex),
      mode: editor.mode,
      intensity: Math.round(editor.intensity * 100),
      grain: Math.round(editor.grain * 100),
    };
  }
  return {
    colors: current?.theme_colors || [],
    mode: editor?.mode || current?.theme_mode || "auto",
    intensity: current?.theme_intensity ?? 50,
    grain: current?.theme_grain || 0,
  };
}

function themeBackground(colors, intensity, dark) {
  const amount = Math.max(0, Math.min(100, Number(intensity))) / 100;
  const neutral = dark ? "#191919" : "#f7f7f5";
  if (!colors.length) return neutral;
  const paint = (colors.length === 1 ? [colors[0], colors[0]] : colors).map((hex) => {
    const [r, g, b] = hexToRgb(hex);
    const alpha = (0.25 + 0.55 * amount) * (dark ? 0.8 : 1);
    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
  }).join(", ");
  const veil = dark ? `rgba(33, 33, 36, ${(0.92 * amount).toFixed(3)})` : `rgba(246, 246, 246, ${(0.92 * amount).toFixed(3)})`;
  const floor = dark ? "#1b1a20" : "#d9d7e0";
  return `linear-gradient(155deg, ${paint}), linear-gradient(${veil}, ${veil}), ${floor}`;
}

function editorFromProject(current) {
  const colors = (current.theme_colors || []).filter((hex) => /^#[0-9A-Fa-f]{6}$/.test(hex));
  return {
    projectId: current.id,
    handles: colors.length ? colors.map(hsbOf) : [{ h: 0.58, s: 0.72, b: 0.87 }],
    selected: 0,
    mode: current.theme_mode || "auto",
    intensity: Math.max(0, Math.min(100, Number(current.theme_intensity ?? 50))) / 100,
    grain: Math.max(0, Math.min(100, Number(current.theme_grain || 0))) / 100,
    page: 0,
    colorsDirty: false,
    dirty: false,
  };
}

let themeSaveTimer = 0;
let themePaint = null;

function themePatch(editor) {
  const patch = { theme_mode: editor.mode };
  if (editor.colorsDirty) {
    patch.theme_colors = editor.handles.map(colorHex);
    patch.theme_intensity = Math.round(editor.intensity * 100);
    patch.theme_grain = Math.round(editor.grain * 100);
  }
  return patch;
}

function themeProject(editor) {
  return state.snap?.projects.find((item) => item.id === editor?.projectId);
}

function scheduleThemeSave() {
  const editor = state.themeEditor;
  const current = themeProject(editor);
  if (!editor || !current) return;
  Object.assign(current, themePatch(editor));
  applyTheme();
  clearTimeout(themeSaveTimer);
  themeSaveTimer = setTimeout(() => flushThemeSave(), 180);
}

let themeSaveChain = Promise.resolve();

function flushThemeSave() {
  clearTimeout(themeSaveTimer);
  const editor = state.themeEditor;
  const current = themeProject(editor);
  if (!editor?.dirty || !current) return;
  const saved = { ...current, ...themePatch(editor) };
  editor.dirty = false;
  themeSaveChain = themeSaveChain
    .then(() => call("update_project", { project: saved }))
    .catch((error) => toast(String(error)));
}

function themePanel() {
  const current = project();
  if (!current) return "";
  const modes = [
    ["auto", "Follow the system", '<path fill="currentColor" d="M11 3c.4 3.6 2.4 5.6 6 6-3.6.4-5.6 2.4-6 6-.4-3.6-2.4-5.6-6-6 3.6-.4 5.6-2.4 6-6Zm7 9c.2 1.8 1.2 2.8 3 3-1.8.2-2.8 1.2-3 3-.2-1.8-1.2-2.8-3-3 1.8-.2 2.8-1.2 3-3Z"/>'],
    ["light", "Light", '<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></g>'],
    ["dark", "Dark", '<path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'],
  ];
  const buttons = modes.map(([value, label, mark]) =>
    `<button type="button" data-mode="${value}" aria-label="${label}"><svg viewBox="0 0 24 24">${mark}</svg></button>`
  ).join("");
  return `<div class="theme-panel" data-stop="1" data-project="${esc(current.id)}">
    <div class="ed-pad">
      <div class="ed-modes" role="radiogroup" aria-label="Sidebar look">${buttons}</div>
      <div class="ed-field"><canvas></canvas></div>
      <div class="ed-count">
        <button type="button" class="ed-remove" aria-label="Remove the selected color">−</button>
        <button type="button" class="ed-add" aria-label="Add a color">+</button>
      </div>
    </div>
    <div class="ed-presets">
      <button type="button" class="ed-prev" aria-label="Previous colors">‹</button>
      <div class="ed-swatches"></div>
      <button type="button" class="ed-next" aria-label="Next colors">›</button>
    </div>
    <div class="ed-bottom">
      <div class="ed-wave" role="slider" aria-label="Intensity" tabindex="0" aria-valuemin="0" aria-valuemax="100"><svg viewBox="0 0 160 24" preserveAspectRatio="none"><path d="M4 12 Q 11 2 18 12 T 32 12 T 46 12 T 60 12 T 74 12 T 88 12 T 102 12 T 116 12 T 130 12 T 144 12 T 156 12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg><i></i></div>
      <div class="ed-dial" role="slider" aria-label="Grain" tabindex="0" aria-valuemin="0" aria-valuemax="100"><i></i></div>
    </div>
  </div>`;
}

function syncThemePanel() {
  const panel = document.querySelector("body > .theme-panel");
  if (!state.themeOpen || !project()) {
    if (state.themeEditor?.dirty) flushThemeSave();
    panel?.remove();
    themePaint = null;
    if (!state.themeOpen) state.themeEditor = null;
    return;
  }
  if (panel && panel.dataset.project === state.projectId && themePaint) return;
  if (state.themeEditor?.dirty) flushThemeSave();
  panel?.remove();
  state.themeEditor = editorFromProject(project());
  document.body.insertAdjacentHTML("beforeend", themePanel());
  mountThemeEditor(document.querySelector("body > .theme-panel"));
}

function mountThemeEditor(panel) {
  const editor = state.themeEditor;
  const field = panel.querySelector(".ed-field");
  const canvas = panel.querySelector("canvas");
  const wave = panel.querySelector(".ed-wave");
  const thumb = wave.querySelector("i");
  const dial = panel.querySelector(".ed-dial");
  const addButton = panel.querySelector(".ed-add");
  const removeButton = panel.querySelector(".ed-remove");
  const swatches = panel.querySelector(".ed-swatches");
  const modeButtons = [...panel.querySelectorAll("[data-mode]")];
  const handleEls = [];
  const size = () => ({ w: field.clientWidth, h: field.clientHeight });
  const radiusOf = (box) => Math.min(box.w, box.h) / 2 - 18;
  const hsbAt = (x, y, box) => {
    const dx = x - box.w / 2;
    const dy = y - box.h / 2;
    let h = Math.atan2(dy, dx) / (2 * Math.PI);
    if (h < 0) h += 1;
    return { h, s: Math.min(1, Math.hypot(dx, dy) / radiusOf(box)), b: 0.9 };
  };
  const pointOf = (color, box) => {
    const angle = color.h * 2 * Math.PI;
    const radius = color.s * radiusOf(box);
    return { x: box.w / 2 + Math.cos(angle) * radius, y: box.h / 2 + Math.sin(angle) * radius };
  };
  const local = (event, el) => {
    const rect = el.getBoundingClientRect();
    const scale = el.clientWidth / rect.width;
    return { x: (event.clientX - rect.left) * scale, y: (event.clientY - rect.top) * scale };
  };
  function drawDots() {
    const box = size();
    const scale = devicePixelRatio || 1;
    canvas.width = box.w * scale;
    canvas.height = box.h * scale;
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    for (let y = 5.5; y < box.h; y += 11) {
      for (let x = 5.5; x < box.w; x += 11) {
        ctx.fillStyle = hsbCss(hsbAt(x, y, box), 0.6);
        ctx.beginPath();
        ctx.arc(x, y, 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  function paint() {
    const box = size();
    while (handleEls.length < editor.handles.length) {
      const el = document.createElement("i");
      el.className = "ed-handle";
      field.append(el);
      handleEls.push(el);
    }
    while (handleEls.length > editor.handles.length) handleEls.pop().remove();
    editor.handles.forEach((color, index) => {
      const el = handleEls[index];
      const at = pointOf(color, box);
      const diameter = index === 0 ? 40 : 28;
      Object.assign(el.style, { left: `${at.x}px`, top: `${at.y}px`, width: `${diameter}px`, height: `${diameter}px`, background: hsbCss(color) });
      el.toggleAttribute("data-selected", index === editor.selected);
    });
    addButton.disabled = editor.handles.length >= 3;
    removeButton.disabled = editor.handles.length <= 1;
    thumb.style.left = `${8 + editor.intensity * (wave.clientWidth - 16)}px`;
    wave.setAttribute("aria-valuenow", String(Math.round(editor.intensity * 100)));
    dial.style.setProperty("--turn", `${editor.grain * 300 - 150}deg`);
    dial.setAttribute("aria-valuenow", String(Math.round(editor.grain * 100)));
    modeButtons.forEach((button) => button.setAttribute("aria-checked", String(button.dataset.mode === editor.mode)));
  }
  function paintSwatches() {
    swatches.replaceChildren(...THEME_PRESETS[editor.page].map((hex) => {
      const button = document.createElement("button");
      button.type = "button";
      button.style.background = hex;
      button.setAttribute("aria-label", `Use ${hex}`);
      button.addEventListener("click", () => {
        const color = hsbOf(hex);
        const current = editor.handles[editor.selected];
        editor.handles[editor.selected] = { h: color.s < 0.05 ? current.h : color.h, s: color.s, b: Math.max(0.12, color.b) };
        touchTheme(true);
      });
      return button;
    }));
  }
  function dragOn(el, onMove, onStart) {
    el.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      el.setPointerCapture(event.pointerId);
      onStart?.(event);
      onMove(event);
      const move = (ev) => onMove(ev);
      const up = () => {
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointercancel", up);
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
    });
  }
  let dragging = 0;
  dragOn(field, (event) => {
    const box = size();
    const point = local(event, field);
    const next = hsbAt(point.x, point.y, box);
    if (dragging === 0) {
      const first = editor.handles[0];
      const dh = next.h - first.h;
      const ds = next.s - first.s;
      editor.handles = editor.handles.map((color, index) => index === 0
        ? { ...next, b: color.b }
        : { h: (color.h + dh + 1) % 1, s: Math.min(1, Math.max(0, color.s + ds)), b: color.b });
    } else {
      editor.handles[dragging] = { ...next, b: editor.handles[dragging].b };
    }
    touchTheme(true);
  }, (event) => {
    const box = size();
    const point = local(event, field);
    let best = -1;
    let bestDistance = 26;
    editor.handles.forEach((color, index) => {
      const at = pointOf(color, box);
      const distance = Math.hypot(at.x - point.x, at.y - point.y);
      if (distance < bestDistance) {
        best = index;
        bestDistance = distance;
      }
    });
    dragging = best >= 0 ? best : editor.selected;
    editor.selected = dragging;
  });
  const setIntensity = (value) => {
    editor.intensity = Math.min(1, Math.max(0, value));
    touchTheme(true);
  };
  dragOn(wave, (event) => setIntensity((local(event, wave).x - 8) / (wave.clientWidth - 16)));
  wave.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight" || event.key === "ArrowUp") { setIntensity(editor.intensity + 0.05); event.preventDefault(); }
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") { setIntensity(editor.intensity - 0.05); event.preventDefault(); }
  });
  const setGrain = (value) => {
    editor.grain = Math.min(1, Math.max(0, value));
    touchTheme(true);
  };
  dragOn(dial, (event) => {
    const point = local(event, dial);
    const radius = dial.clientWidth / 2;
    let degrees = Math.atan2(point.x - radius, -(point.y - radius)) * 180 / Math.PI;
    degrees = Math.max(-150, Math.min(150, degrees));
    setGrain((degrees + 150) / 300);
  });
  dial.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight" || event.key === "ArrowUp") { setGrain(editor.grain + 0.05); event.preventDefault(); }
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") { setGrain(editor.grain - 0.05); event.preventDefault(); }
  });
  addButton.addEventListener("click", () => {
    if (editor.handles.length >= 3) return;
    const last = editor.handles[editor.handles.length - 1];
    editor.handles.push({ h: (last.h + 0.18) % 1, s: Math.max(0.35, last.s), b: last.b });
    editor.selected = editor.handles.length - 1;
    touchTheme(true);
  });
  removeButton.addEventListener("click", () => {
    if (editor.handles.length <= 1) return;
    editor.handles.splice(editor.selected === 0 ? editor.handles.length - 1 : editor.selected, 1);
    editor.selected = Math.min(editor.selected, editor.handles.length - 1);
    touchTheme(true);
  });
  modeButtons.forEach((button) => {
    button.setAttribute("role", "radio");
    button.addEventListener("click", () => {
      editor.mode = button.dataset.mode;
      editor.dirty = true;
      paint();
      scheduleThemeSave();
    });
  });
  panel.querySelector(".ed-prev").addEventListener("click", () => {
    editor.page = (editor.page + THEME_PRESETS.length - 1) % THEME_PRESETS.length;
    paintSwatches();
  });
  panel.querySelector(".ed-next").addEventListener("click", () => {
    editor.page = (editor.page + 1) % THEME_PRESETS.length;
    paintSwatches();
  });
  function touchTheme(colors) {
    if (colors) editor.colorsDirty = true;
    editor.dirty = true;
    paint();
    scheduleThemeSave();
  }
  themePaint = () => { drawDots(); paint(); };
  drawDots();
  paintSwatches();
  paint();
  requestAnimationFrame(() => themePaint?.());
}

function menuRows(options) {
  return options.map((option) => ({ id: option[0], label: option[1], dot: option[2] || "", tone: option[3] || "" }));
}

function menuField(key, value, options, inputName, variant) {
  const rows = menuRows(options);
  const current = rows.find((item) => item.id === value) || rows[0] || { id: "", label: "—", dot: "", tone: "" };
  const open = state.openMenu === key;
  const items = rows.map((item) => {
    const dot = item.dot ? `<i class="menu-dot" style="background:${item.dot}"></i>` : "";
    return `<button type="button" class="menu-item${item.id === value ? " active" : ""}${item.tone ? ` ${item.tone}` : ""}" data-action="menu-pick" data-field="${esc(key)}" data-value="${esc(item.id)}"><span>${esc(item.label)}</span>${dot}</button>`;
  }).join("");
  const hidden = inputName ? `<input type="hidden" name="${esc(inputName)}" value="${esc(current.id)}">` : "";
  const tone = current.tone ? ` class="${current.tone}"` : "";
  const buttonClass = variant === "pill" ? "prop-pill menu-button" : "field menu-button";
  return `<div class="menu-field${open ? " open" : ""}">${hidden}<button type="button" class="${buttonClass}" data-action="menu-toggle" data-field="${esc(key)}" aria-haspopup="listbox" aria-expanded="${open ? "true" : "false"}"><span${tone}>${esc(current.label)}</span></button><div class="menu-list" role="listbox">${items}</div></div>`;
}

function placeMenu() {
  document.querySelectorAll("body > .menu-list").forEach((node) => node.remove());
  const open = document.querySelector(".menu-field.open");
  if (!open) return;
  const button = open.querySelector(".menu-button");
  const list = open.querySelector(".menu-list");
  if (!button || !list) return;
  document.body.appendChild(list);
  list.style.display = "block";
  const box = button.getBoundingClientRect();
  const gap = 4;
  const width = Math.max(180, Math.round(box.width));
  let left = Math.round(box.left);
  if (left + width > window.innerWidth - 8) left = Math.max(8, window.innerWidth - width - 8);
  const spaceBelow = window.innerHeight - box.bottom - gap - 8;
  const spaceAbove = box.top - gap - 8;
  const below = spaceBelow >= 160 || spaceBelow >= spaceAbove;
  list.style.position = "fixed";
  list.style.zIndex = "80";
  list.style.left = `${left}px`;
  list.style.width = `${width}px`;
  list.style.maxHeight = `${Math.round(Math.max(120, Math.min(240, below ? spaceBelow : spaceAbove)))}px`;
  list.style.top = below ? `${Math.round(box.bottom + gap)}px` : "auto";
  list.style.bottom = below ? "auto" : `${Math.round(window.innerHeight - box.top + gap)}px`;
}

function isoDate(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseIso(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]) - 1, day: Number(match[3]) };
}

function formatFieldDate(value) {
  const parsed = parseIso(value);
  if (!parsed) return "";
  return `${String(parsed.month + 1).padStart(2, "0")}/${String(parsed.day).padStart(2, "0")}/${parsed.year}`;
}

function dateField(key, value, inputName, variant) {
  const shown = formatFieldDate(value);
  const hidden = inputName ? `<input type="hidden" name="${esc(inputName)}" value="${esc(value || "")}">` : "";
  const buttonClass = variant === "pill" ? "prop-pill date-button" : "field date-button";
  const empty = variant === "pill" ? "Due date" : "mm/dd/yyyy";
  return `<div class="date-field">${hidden}<button type="button" class="${buttonClass}" data-action="date-toggle" data-field="${esc(key)}" aria-haspopup="dialog"><span class="${shown ? "" : "placeholder"}">${esc(shown || empty)}</span>${icon("due")}</button></div>`;
}

function calendarDay(date, outside, selected, todayIso) {
  const iso = isoDate(date.getFullYear(), date.getMonth(), date.getDate());
  const classes = ["cal-day"];
  if (outside) classes.push("outside");
  if (iso === todayIso) classes.push("today");
  if (selected && iso === selected) classes.push("selected");
  return `<button type="button" class="${classes.join(" ")}" data-action="date-pick" data-value="${iso}">${date.getDate()}</button>`;
}

function calendarPopup() {
  const view = state.calendar;
  const year = view.year;
  const month = view.month;
  const now = new Date();
  const todayIso = isoDate(now.getFullYear(), now.getMonth(), now.getDate());
  const first = new Date(year, month, 1).getDay();
  const count = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let index = 0; index < first; index += 1) cells.push(calendarDay(new Date(year, month, 1 - first + index), true, view.value, todayIso));
  for (let day = 1; day <= count; day += 1) cells.push(calendarDay(new Date(year, month, day), false, view.value, todayIso));
  let next = 1;
  while (cells.length % 7 !== 0) {
    cells.push(calendarDay(new Date(year, month + 1, next), true, view.value, todayIso));
    next += 1;
  }
  const weeks = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((name) => `<span class="cal-weekday">${name}</span>`).join("");
  return `<div class="calendar" role="dialog" aria-label="Choose a due date"><div class="cal-head"><button type="button" class="cal-nav" data-action="date-shift" data-delta="-1" aria-label="Previous month">‹</button><strong>${MONTHS[month]} ${year}</strong><button type="button" class="cal-nav" data-action="date-shift" data-delta="1" aria-label="Next month">›</button></div><div class="cal-grid">${weeks}${cells.join("")}</div><div class="cal-foot"><button type="button" data-action="date-clear">Clear</button><button type="button" data-action="date-today">Today</button></div></div>`;
}

function placeCalendar() {
  const pop = document.querySelector(".calendar");
  const button = document.querySelector(".date-field.open .date-button");
  if (!pop || !button) return;
  const box = button.getBoundingClientRect();
  const width = 292;
  const gap = 6;
  let left = box.left;
  if (left + width > window.innerWidth - 8) left = Math.max(8, window.innerWidth - width - 8);
  pop.style.position = "fixed";
  pop.style.width = `${width}px`;
  pop.style.left = `${Math.round(left)}px`;
  const height = pop.offsetHeight;
  const spaceBelow = window.innerHeight - box.bottom - gap - 8;
  if (spaceBelow >= height || spaceBelow >= box.top) {
    pop.style.top = `${Math.round(box.bottom + gap)}px`;
    pop.style.bottom = "auto";
  } else {
    pop.style.top = "auto";
    pop.style.bottom = `${Math.round(window.innerHeight - box.top + gap)}px`;
  }
}

function paintCalendar() {
  document.querySelectorAll(".calendar").forEach((node) => node.remove());
  document.querySelectorAll(".date-field.open").forEach((node) => node.classList.remove("open"));
  if (!state.calendar) return;
  const host = document.querySelector(`.date-button[data-field="${state.calendar.key}"]`)?.closest(".date-field");
  if (!host) return;
  host.classList.add("open");
  host.insertAdjacentHTML("beforeend", calendarPopup());
  placeCalendar();
}

function setDateButton(key, value) {
  const button = document.querySelector(`.date-button[data-field="${key}"]`);
  if (!button) return;
  const label = button.querySelector("span");
  const shown = formatFieldDate(value);
  label.textContent = shown || "mm/dd/yyyy";
  label.classList.toggle("placeholder", !shown);
  const hidden = button.parentElement.querySelector("input[type='hidden']");
  if (hidden) hidden.value = value || "";
}

function dueShown(scope, value) {
  if (scope === "task" || scope === "edit") return Boolean(state.dialog?.dueOn);
  if (state.dueOn === true) return true;
  if (state.dueOn === false) return false;
  return Boolean(value);
}

function dueSwitch(on, scope) {
  return `<button type="button" class="switch${on ? " on" : ""}" data-action="toggle-due" data-scope="${esc(scope)}" aria-pressed="${on ? "true" : "false"}" title="Due date"></button>`;
}

function dueControl(scope, on, key, value) {
  const date = on ? dateField(key, value || "", scope === "detail" ? "" : "due", "pill") : "";
  return `<span class="due-control">${dueSwitch(on, scope)}${date}</span>`;
}

function composerProps(prefix, values, data) {
  const lanes = laneChoices(data.lanes);
  const modules = prefix === "edit" ? [["", "None"]].concat(data.modules.map((item) => [item.id, item.name])) : null;
  const labels = labelControl(values.labelIds, data.labels, `${prefix}-labels`);
  return `<div class="composer-props">
    ${menuField(`${prefix}-lane`, values.laneId, lanes, "lane", "pill")}
    ${menuField(`${prefix}-kind`, values.taskKind, KINDS, "kind", "pill")}
    ${menuField(`${prefix}-priority`, values.priority, PRIORITY, "priority", "pill")}
    ${labels}
    ${dueControl(prefix, Boolean(values.dueOn), `${prefix}-due`, values.due || "")}
    ${modules ? menuField(`${prefix}-module`, values.moduleId || "", modules, "module", "pill") : ""}
  </div>`;
}

function taskDialog() {
  const data = board();
  const current = project();
  const dialog = state.dialog;
  return `<div class="scrim centered" data-action="close-overlay"><form class="dialog composer" data-form="task" data-stop="1">
    <div class="detail-crumb">${esc(current ? current.name : "Workspace")} <span>› New work item</span></div>
    <input class="composer-title" name="title" placeholder="Title" value="${esc(dialog.title || "")}" required ${dialog.title ? "" : "autofocus"}>
    <textarea class="composer-notes" name="notes" placeholder="Add a description…">${esc(dialog.notes || "")}</textarea>
    ${composerProps("task", { laneId: dialog.laneId, taskKind: dialog.taskKind || "task", priority: dialog.priority || "none", due: dialog.due || "", dueOn: Boolean(dialog.dueOn), labelIds: dialog.labelIds || [] }, data)}
    <div class="composer-foot">
      <span class="create-more">Create more <button type="button" class="switch${dialog.createMore ? " on" : ""}" data-action="create-more" aria-pressed="${dialog.createMore ? "true" : "false"}"></button></span>
      <div class="dialog-actions"><button type="button" class="ghost" data-action="close-overlay">Cancel</button><button class="primary">Create</button></div>
    </div>
  </form></div>`;
}

function editDialog() {
  const task = taskById(state.selected);
  const draft = state.draft;
  if (!task || !draft) return "";
  const data = board();
  const current = project();
  const dialog = state.dialog;
  return `<div class="scrim centered" data-action="close-overlay"><form class="dialog composer" data-stop="1" data-form="edit">
    <div class="detail-crumb">${esc(current ? current.name : "Workspace")} <span>› ${esc(code(task))}</span></div>
    <input class="composer-title" data-field="title" value="${esc(draft.title)}">
    <textarea class="composer-notes" data-field="notes" placeholder="Add a description…">${esc(draft.notes)}</textarea>
    ${composerProps("edit", { laneId: dialog.laneId, taskKind: draft.kind, priority: draft.priority, due: draft.due_date || "", dueOn: Boolean(dialog.dueOn), labelIds: draft.label_ids, moduleId: draft.module_id || "" }, data)}
    <div class="composer-foot">
      <span></span>
      <div class="dialog-actions"><button type="button" class="ghost" data-action="close-overlay">Cancel</button><button type="button" class="primary" data-action="save-edit">Save</button></div>
    </div>
  </form></div>`;
}

document.addEventListener("contextmenu", (event) => event.preventDefault());

document.addEventListener("mousedown", (event) => {
  if (!state.openMenu) return;
  if (event.target.closest(".menu-field, .menu-list")) return;
  state.openMenu = "";
  closeMenuNode();
});

function dismissDetail() {
  state.selected = null;
  state.draft = null;
  state.dueOn = undefined;
  state.editingNotes = false;
  state.calendar = null;
  state.openMenu = "";
}

function outsideDetail(event) {
  return !event.target.closest("#detail, #overlay, .menu-list, .calendar, .theme-panel, [data-action='open-task']");
}

document.addEventListener("click", async (event) => {
  if (swallowClick) {
    swallowClick = false;
    return;
  }
  rememberDialog();
  render.force = true;
  const inMenu = event.target.closest(".menu-field, .menu-list");
  const inDate = event.target.closest(".date-field");
  const inTheme = event.target.closest(".theme-panel, [data-action='theme']");
  const menuWasOpen = Boolean(state.openMenu && !inMenu);
  const dateWasOpen = Boolean(state.calendar && !inDate);
  const themeWasOpen = Boolean(state.themeOpen && !inTheme);
  if (menuWasOpen) state.openMenu = "";
  if (dateWasOpen) state.calendar = null;
  if (themeWasOpen) state.themeOpen = false;
  const detailWasOpen = Boolean(state.selected);
  const awayFromDetail = outsideDetail(event);
  if (detailWasOpen && awayFromDetail) dismissDetail();
  const button = event.target.closest("[data-action]");
  if (!button) {
    if (menuWasOpen || themeWasOpen || (detailWasOpen && awayFromDetail)) render();
    else if (dateWasOpen) paintCalendar();
    else if (event.target.dataset?.action === "close-overlay") closeOverlay();
    return;
  }
  if (dateWasOpen && !menuWasOpen) paintCalendar();
  if (button.dataset.stop) return;
  const action = button.dataset.action;
  if (action === "toggle-sidebar") {
    state.collapsed = !state.collapsed;
    localStorage.setItem("openwindow.sidebar", state.collapsed ? "collapsed" : "open");
    render();
  } else if (action === "toggle-section") {
    const id = button.dataset.section;
    state.sections[id] = !state.sections[id];
    localStorage.setItem("openwindow.sections", JSON.stringify(state.sections));
    render();
  } else if (action === "page") {
    state.page = button.dataset.page;
    localStorage.setItem("openwindow.page", state.page);
    render();
  } else if (action === "project") {
    slideToWorkspace(button.dataset.id);
  } else if (action === "layout") {
    state.layout = button.dataset.layout;
    localStorage.setItem("openwindow.layout", state.layout);
    render();
  } else if (action === "open-task") {
    if (state.dragging) return;
    state.selected = button.dataset.id;
    state.detailTab = "details";
    state.draft = null;
    state.dueOn = undefined;
    state.editingNotes = false;
    state.openMenu = "";
    state.calendar = null;
    await load();
  } else if (action === "close-detail") {
    state.selected = null;
    state.draft = null;
    state.dueOn = undefined;
    state.editingNotes = false;
    state.calendar = null;
    render();
  } else if (action === "detail-tab") {
    state.detailTab = button.dataset.tab;
    await load();
  } else if (action === "new-project") {
    state.dialog = { kind: "project", name: "", icon: "folder", query: "" };
    state.search = null;
    state.themeOpen = false;
    render();
  } else if (action === "theme") {
    state.themeOpen = !state.themeOpen;
    state.openMenu = "";
    render();
  } else if (action === "pick-icon") {
    if (state.dialog?.kind === "project") {
      state.dialog.icon = button.dataset.icon;
      render();
    } else {
      await saveProject({ icon: button.dataset.icon });
    }
  } else if (action === "pin") {
    await togglePin(button.dataset.kind || "task", button.dataset.id);
  } else if (action === "copy-code") {
    const code = button.closest(".code-block")?.querySelector("code")?.textContent || "";
    try {
      await navigator.clipboard.writeText(code);
      toast("Copied");
    } catch {
      toast("Could not copy");
    }
  } else if (action === "note-line") {
    state.editingNotes = true;
    focusLive(Number(button.dataset.line || 0));
  } else if (action === "new-task") {
    const laneId = button.dataset.lane || board()?.lanes.find((lane) => lane.status === "todo")?.id || board()?.lanes[0]?.id;
    state.dialog = { kind: "task", laneId, priority: "none", due: "", dueOn: false, taskKind: "task", labelIds: [], notes: "", title: "", createMore: false };
    state.openMenu = "";
    state.calendar = null;
    state.search = null;
    render();
  } else if (action === "zoom-task") {
    const task = taskById(state.selected);
    if (!task || !state.draft) return;
    state.dialog = { kind: "edit", laneId: task.lane_id, backup: draftFrom(task), dueOn: Boolean(state.draft?.due_date) };
    state.editingNotes = false;
    state.openMenu = "";
    state.calendar = null;
    render();
  } else if (action === "edit-notes") {
    state.editingNotes = true;
    focusLive(0);
  } else if (action === "save-edit") {
    await saveComposer();
  } else if (action === "toggle-due") {
    const scope = button.dataset.scope;
    if ((scope === "task" || scope === "edit") && state.dialog) {
      state.dialog.dueOn = !state.dialog.dueOn;
      if (!state.dialog.dueOn) {
        state.dialog.due = "";
        if (scope === "edit" && state.draft) state.draft.due_date = "";
      }
      state.calendar = null;
      render();
    } else if (state.draft) {
      const on = !dueShown("detail", state.draft.due_date);
      state.dueOn = on;
      state.calendar = null;
      if (!on) {
        state.draft.due_date = "";
        await saveDraft();
      } else {
        render();
      }
    }
  } else if (action === "create-more") {
    if (state.dialog) state.dialog.createMore = !state.dialog.createMore;
    render();
  } else if (action === "toggle-setting") {
    const name = button.dataset.setting;
    if (!(name in state.settings)) return;
    state.settings[name] = !state.settings[name];
    persistSettings();
  } else if (action === "menu-toggle") {
    const key = button.dataset.field;
    state.calendar = null;
    state.openMenu = state.openMenu === key ? "" : key;
    render();
  } else if (action === "menu-pick") {
    const key = button.dataset.field;
    const value = button.dataset.value;
    state.openMenu = "";
    if (key === "task-lane" || key === "edit-lane") {
      if (state.dialog) state.dialog.laneId = value;
      render();
    } else if (key === "task-priority") {
      if (state.dialog) state.dialog.priority = value;
      render();
    } else if (key === "task-kind") {
      if (state.dialog) state.dialog.taskKind = value;
      render();
    } else if (key === "edit-priority" || key === "edit-kind" || key === "edit-module") {
      if (!state.draft) return;
      if (key === "edit-priority") state.draft.priority = value;
      if (key === "edit-kind") state.draft.kind = value;
      if (key === "edit-module") state.draft.module_id = value;
      render();
    } else if (key === "priority" || key === "kind") {
      if (!state.draft) return;
      state.draft[key] = value;
      await saveDraft();
    } else if (key === "module") {
      if (!state.draft) return;
      state.draft.module_id = value;
      await saveDraft();
    } else if (key === "lane") {
      if (!state.draft) return;
      await call("move_task", { id: state.draft.id, laneId: value, index: 0 });
      await load();
    }
  } else if (action === "date-toggle") {
    const key = button.dataset.field;
    state.openMenu = "";
    document.querySelectorAll(".menu-field.open").forEach((node) => node.classList.remove("open"));
    if (state.calendar?.key === key) {
      state.calendar = null;
    } else {
      const value = key === "task-due" ? (state.dialog?.due || "") : (state.draft?.due_date || "");
      const parsed = parseIso(value);
      const now = new Date();
      state.calendar = { key, value, year: parsed ? parsed.year : now.getFullYear(), month: parsed ? parsed.month : now.getMonth() };
    }
    paintCalendar();
  } else if (action === "date-shift") {
    if (!state.calendar) return;
    const next = new Date(state.calendar.year, state.calendar.month + Number(button.dataset.delta), 1);
    state.calendar.year = next.getFullYear();
    state.calendar.month = next.getMonth();
    paintCalendar();
  } else if (action === "date-pick" || action === "date-today" || action === "date-clear") {
    const key = state.calendar?.key;
    let value = "";
    if (action === "date-pick") value = button.dataset.value;
    else if (action === "date-today") {
      const now = new Date();
      value = isoDate(now.getFullYear(), now.getMonth(), now.getDate());
    }
    state.calendar = null;
    if (key === "task-due") {
      if (state.dialog) state.dialog.due = value;
      setDateButton(key, value);
      paintCalendar();
    } else if (key === "edit-due") {
      if (state.draft) state.draft.due_date = value;
      setDateButton(key, value);
      paintCalendar();
    } else if (state.draft) {
      state.draft.due_date = value;
      await saveDraft();
    } else {
      paintCalendar();
    }
  } else if (action === "settings") {
    await openSettings();
  } else if (action === "setting") {
    state.settings[button.dataset.setting] = button.dataset.value;
    persistSettings();
  } else if (action === "backup") {
    try {
      const path = await call("backup_now");
      state.settings.last_backup_at = Date.now();
      localStorage.setItem("openwindow.settings", JSON.stringify(state.settings));
      toast(`Backed up to ${path}`);
    } catch (error) {
      toast(String(error));
    }
  } else if (action === "reveal-data") {
    try { await call("reveal_data"); } catch (error) { toast(String(error)); }
  } else if (action === "search") {
    state.search = { query: "", results: null };
    state.dialog = null;
    render();
    $("search-input")?.focus();
  } else if (action === "close-overlay") {
    const box = event.target.closest(".dialog, .palette");
    const dismiss = event.target.closest("button[data-action='close-overlay']");
    if (box && !dismiss) return;
    if (state.dialog?.kind === "edit" && state.dialog.backup) state.draft = state.dialog.backup;
    closeOverlay();
  } else if (action === "swatch") {
    document.querySelectorAll(".colors button").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    const hidden = document.querySelector('form[data-form="label"] input[name="color"]');
    if (hidden) hidden.value = button.dataset.color;
  } else if (action === "done") {
    await call("mark_done", { id: button.dataset.id });
    await load();
  } else if (action === "archive") {
    await call("archive_task", { id: button.dataset.id });
    state.selected = null;
    await load();
  } else if (action === "restore") {
    await call("restore_task", { id: button.dataset.id });
    await load();
  } else if (action === "delete") {
    if (!state.settings.confirm_deletes || confirm("Delete this task permanently?")) {
      await call("delete_task", { id: button.dataset.id });
      state.selected = null;
      await load();
    }
  } else if (action === "label-color") {
    const item = board()?.labels.find((label) => label.id === button.dataset.id);
    state.openMenu = "";
    if (!item || item.color === button.dataset.color) {
      render();
    } else {
      await call("update_label", { label: { ...item, color: button.dataset.color } });
      await load();
    }
  } else if (action === "delete-label") {
    if (!state.settings.confirm_deletes || confirm("Delete this label?")) {
      await call("delete_label", { id: button.dataset.id });
      await load();
    }
  } else if (action === "delete-module") {
    if (!state.settings.confirm_deletes || confirm("Delete this module? Its tasks stay on the board.")) {
      await call("delete_module", { id: button.dataset.id });
      await load();
    }
  } else if (action === "pick-search") {
    if (button.dataset.kind === "project") {
      state.projectId = button.dataset.id;
      state.page = "board";
      state.selected = null;
    } else {
      state.projectId = button.dataset.project;
      state.page = "board";
      state.selected = button.dataset.id;
      state.draft = null;
    }
    localStorage.setItem("openwindow.project", state.projectId);
    closeOverlay();
    await load();
  } else if (action === "toggle-label") {
    const id = button.dataset.id;
    const flip = (ids) => (ids.includes(id) ? ids.filter((item) => item !== id) : ids.concat(id));
    if (state.dialog?.kind === "task") {
      state.dialog.labelIds = flip(state.dialog.labelIds || []);
      state.openMenu = "task-labels";
      render();
    } else if (state.dialog?.kind === "edit" && state.draft) {
      state.draft.label_ids = flip(state.draft.label_ids);
      state.openMenu = "edit-labels";
      render();
    } else if (state.draft) {
      state.draft.label_ids = flip(state.draft.label_ids);
      state.openMenu = "labels";
      await saveDraft();
    }
  }
});

document.addEventListener("selectionchange", () => {
  const saved = captureFocus();
  if (!saved || !saved.kind) return;
  state.caret = { ...saved, at: Date.now() };
});

document.addEventListener("input", (event) => {
  const target = event.target;
  if (target.classList.contains("icon-search")) {
    const query = target.value.trim().toLowerCase();
    if (state.dialog?.kind === "project") state.dialog.query = query;
    document.querySelectorAll(".icon-choice").forEach((node) => {
      const name = (node.dataset.name || "").toLowerCase();
      node.hidden = Boolean(query) && !name.includes(query);
    });
    return;
  }
  if (target.classList.contains("composer-title") && state.dialog?.kind === "task") {
    state.dialog.title = target.value;
    return;
  }
  if (target.classList.contains("composer-notes") && state.dialog?.kind === "task" && !target.dataset.field) {
    state.dialog.notes = target.value;
    return;
  }
  if (target.classList.contains("live-line") && state.draft) {
    const lines = state.draft.notes.split("\n");
    lines[Number(target.dataset.line)] = target.value;
    state.draft.notes = lines.join("\n");
    scheduleSave();
    return;
  }
  if (target.dataset.theme && project()) {
    project()[target.dataset.theme] = Number(target.value);
    applyTheme();
    return;
  }
  const field = target.dataset?.field;
  if (!field || !state.draft) return;
  if (field === "title" || field === "notes") {
    state.draft[field] = event.target.value;
    if (state.dialog?.kind === "edit") return;
    scheduleSave();
  }
});

document.addEventListener("change", (event) => {
  const name = event.target.dataset?.setting;
  if (!name || !(name in state.settings)) return;
  state.settings[name] = event.target.type === "checkbox" ? event.target.checked : event.target.value;
  persistSettings();
});

document.addEventListener("change", async (event) => {
  const field = event.target.dataset?.field;
  if (!field || !state.draft) return;
  if (field === "priority" || field === "kind") {
    state.draft[field] = event.target.value;
    await saveDraft();
  } else if (field === "module") {
    state.draft.module_id = event.target.value;
    await saveDraft();
  } else if (field === "lane") {
    await call("move_task", { id: state.draft.id, laneId: event.target.value, index: 0 });
    await load();
  }
});

document.addEventListener("change", async (event) => {
  const key = event.target.dataset?.theme;
  if (!key) return;
  await saveProject({ [key]: Number(event.target.value) });
});

async function commitLabelName(input) {
  if (state.skipLabelSave) {
    state.skipLabelSave = false;
    state.editingLabel = "";
    state.labelDraft = "";
    return;
  }
  const item = board()?.labels.find((label) => label.id === input.dataset.id);
  const name = input.value.trim();
  state.editingLabel = "";
  state.labelDraft = "";
  if (!item || !name || name === item.name) {
    if (item && !name && input.isConnected) input.value = item.name;
    return;
  }
  try {
    await call("update_label", { label: { ...item, name } });
    await load();
  } catch (error) {
    toast(String(error));
  }
}

document.addEventListener("focusin", (event) => {
  if (!event.target.classList?.contains("label-name")) return;
  state.editingLabel = event.target.dataset.id;
  state.labelDraft = event.target.value;
});

document.addEventListener("focusout", (event) => {
  if (event.target.classList?.contains("label-name")) {
    const input = event.target;
    setTimeout(() => commitLabelName(input), 0);
    return;
  }
  if (event.target.classList?.contains("live-line")) {
    const next = event.relatedTarget;
    if (next && next.closest && next.closest(".notes-card")) return;
    state.editingNotes = false;
    saveDraft();
    return;
  }
  const field = event.target.dataset?.field;
  if (field !== "title" && field !== "notes") return;
  if (state.dialog?.kind === "edit") return;
  if (field === "notes") state.editingNotes = false;
  saveDraft();
});

document.addEventListener("submit", async (event) => {
  const form = event.target.closest("form[data-form]");
  if (!form) return;
  event.preventDefault();
  const data = new FormData(form);
  try {
    if (form.dataset.form === "project") {
      const iconName = state.dialog?.icon || "folder";
      const created = await call("create_project", { name: String(data.get("name") || "") });
      if (iconName !== "folder") await call("update_project", { project: { ...created, icon: iconName } });
      state.projectId = created.id;
      localStorage.setItem("openwindow.project", state.projectId);
      state.page = "board";
      closeOverlay();
      await load();
    } else if (form.dataset.form === "task") {
      const title = String(data.get("title") || "");
      const notes = String(data.get("notes") || "");
      const created = await call("create_task", { laneId: String(data.get("lane")), title, atTop: state.settings.new_task_at_top });
      const due = state.dialog?.dueOn ? String(data.get("due") || state.dialog.due || "") : "";
      const priority = String(data.get("priority") || "none");
      const kind = String(data.get("kind") || "task");
      await call("save_task", { draft: { ...draftFrom(created), title, notes, due_date: due || null, priority, kind, module_id: null, label_ids: state.dialog?.labelIds || [] } });
      state.selected = created.id;
      state.draft = null;
      if (state.dialog?.createMore) {
        state.dialog.title = "";
        state.dialog.notes = "";
        state.dialog.due = "";
        state.dialog.dueOn = false;
        await load();
        document.querySelector(".composer-title")?.focus();
      } else {
        closeOverlay();
        await load();
      }
    } else if (form.dataset.form === "edit") {
      await saveComposer();
    } else if (form.dataset.form === "module") {
      await call("create_module", { projectId: state.projectId, name: String(data.get("name") || "") });
      await load();
    } else if (form.dataset.form === "label") {
      await call("create_label", { projectId: state.projectId, name: String(data.get("name") || ""), color: String(data.get("color") || "blue") });
      await load();
    }
  } catch (error) {
    toast(String(error));
  }
});

document.addEventListener("dragstart", (event) => {
  const card = event.target.closest(".card");
  if (!card || !event.dataTransfer) return;
  state.dragging = card.dataset.id;
  event.dataTransfer.setData("text/plain", card.dataset.id);
  event.dataTransfer.effectAllowed = "move";
  card.classList.add("dragging");
});

function placeIndex(lane, id, clientY) {
  const cards = [...lane.querySelectorAll(".card")].filter((card) => card.dataset.id !== id);
  let index = cards.length;
  for (let i = 0; i < cards.length; i += 1) {
    const box = cards[i].getBoundingClientRect();
    if (clientY < box.top + box.height / 2) {
      index = i;
      break;
    }
  }
  return { cards, index };
}

function clearPlaceLine() {
  document.querySelectorAll(".card.insert-before, .card.insert-after").forEach((card) => {
    card.classList.remove("insert-before", "insert-after");
  });
}

function showPlaceLine(lane, id, clientY) {
  clearPlaceLine();
  if (!lane) return null;
  const placed = placeIndex(lane, id, clientY);
  if (!placed.cards.length) return placed;
  if (placed.index >= placed.cards.length) placed.cards[placed.cards.length - 1].classList.add("insert-after");
  else placed.cards[placed.index].classList.add("insert-before");
  return placed;
}

document.addEventListener("dragend", () => {
  clearPlaceLine();
  document.querySelectorAll(".lane.over, .card.dragging").forEach((node) => {
    node.classList.remove("over", "dragging");
  });
  setTimeout(() => { state.dragging = ""; }, 50);
});

document.addEventListener("dragenter", (event) => {
  if (!state.dragging) return;
  event.preventDefault();
});

document.addEventListener("dragover", (event) => {
  if (!state.dragging) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
  const lane = event.target.closest("[data-drop='lane']");
  document.querySelectorAll(".lane.over").forEach((node) => {
    if (node !== lane) node.classList.remove("over");
  });
  if (lane) lane.classList.add("over");
  showPlaceLine(lane, state.dragging, event.clientY);
});

document.addEventListener("drop", async (event) => {
  if (!state.dragging) return;
  event.preventDefault();
  const lane = event.target.closest("[data-drop='lane']");
  document.querySelectorAll(".lane.over").forEach((node) => node.classList.remove("over"));
  const id = state.dragging || event.dataTransfer?.getData("text/plain");
  const placed = lane && id ? placeIndex(lane, id, event.clientY) : null;
  clearPlaceLine();
  if (!lane || !id || !placed) return;
  try {
    await call("move_task", { id, laneId: lane.dataset.lane, index: placed.index });
    await load();
  } catch (error) {
    toast(String(error));
  }
});

function focusLive(line) {
  state.noteLine = line;
  render();
  const input = document.querySelector(".live-line");
  if (!input) return;
  input.focus();
  const end = input.value.length;
  input.setSelectionRange(end, end);
}

document.addEventListener("keydown", (event) => {
  if (event.target.classList?.contains("label-name")) {
    if (event.key === "Enter") {
      event.preventDefault();
      event.target.blur();
    } else if (event.key === "Escape") {
      event.preventDefault();
      const item = board()?.labels.find((label) => label.id === event.target.dataset.id);
      state.skipLabelSave = true;
      state.escBlurAt = Date.now();
      state.caret = null;
      state.editingLabel = "";
      state.labelDraft = "";
      if (item) event.target.value = item.name;
      event.target.blur();
    }
    return;
  }
  if (event.target.classList?.contains("live-line") && state.draft) {
    const input = event.target;
    const index = Number(input.dataset.line);
    const lines = state.draft.notes.split("\n");
    lines[index] = input.value;
    if (event.key === "Enter") {
      event.preventDefault();
      const caret = input.selectionStart || 0;
      const next = lines[index].slice(caret);
      lines[index] = lines[index].slice(0, caret);
      lines.splice(index + 1, 0, next);
      state.draft.notes = lines.join("\n");
      scheduleSave();
      focusLive(index + 1);
      return;
    }
    if (event.key === "Backspace" && input.selectionStart === 0 && index > 0) {
      event.preventDefault();
      const merged = lines[index - 1] + lines[index];
      lines.splice(index - 1, 2, merged);
      state.draft.notes = lines.join("\n");
      scheduleSave();
      focusLive(index - 1);
      return;
    }
    if ((event.key === "ArrowUp" && index > 0) || (event.key === "ArrowDown" && index < lines.length - 1)) {
      event.preventDefault();
      state.draft.notes = lines.join("\n");
      focusLive(index + (event.key === "ArrowUp" ? -1 : 1));
      return;
    }
  }
  if ((event.key === "Enter" || event.key === " ") && event.target.classList?.contains("card")) {
    event.preventDefault();
    event.target.click();
    return;
  }
  const key = event.key.toLowerCase();
  if (event.ctrlKey && key === "k") {
    event.preventDefault();
    state.search = { query: "", results: null };
    state.dialog = null;
    render();
    $("search-input")?.focus();
  } else if (event.ctrlKey && event.shiftKey && key === "n") {
    event.preventDefault();
    state.dialog = { kind: "project", name: "", icon: "folder", query: "" };
    render();
  } else if (event.ctrlKey && key === "n") {
    event.preventDefault();
    const laneId = board()?.lanes.find((lane) => lane.status === "todo")?.id || board()?.lanes[0]?.id;
    if (laneId) {
      state.dialog = { kind: "task", laneId, priority: "none", due: "", dueOn: false, taskKind: "task", labelIds: [], notes: "", title: "", createMore: false };
      state.openMenu = "";
      state.calendar = null;
      render();
    }
  } else if (event.ctrlKey && key === "\\") {
    event.preventDefault();
    state.collapsed = !state.collapsed;
    localStorage.setItem("openwindow.sidebar", state.collapsed ? "collapsed" : "open");
    render();
  } else if (event.ctrlKey && key === ",") {
    event.preventDefault();
    openSettings();
  } else if (key === "escape") {
    if (state.calendar) {
      state.calendar = null;
      paintCalendar();
      return;
    }
    if (state.openMenu) {
      state.openMenu = "";
      render();
      return;
    }
    const field = event.target;
    const fieldType = (field?.type || "text").toLowerCase();
    const typingField = field && (field.tagName === "TEXTAREA" || (field.tagName === "INPUT" && fieldType !== "range" && fieldType !== "checkbox" && fieldType !== "hidden" && fieldType !== "button"));
    if (typingField) {
      event.preventDefault();
      state.escBlurAt = Date.now();
      state.caret = null;
      field.blur();
      return;
    }
    if (Date.now() - (state.escBlurAt || 0) < 700) return;
    if (state.themeOpen) {
      state.themeOpen = false;
      render();
      return;
    }
    if (state.dialog || state.search) {
      closeOverlay();
      return;
    }
    if (state.selected) {
      state.selected = null;
      state.dueOn = undefined;
      render();
    }
  } else if (event.ctrlKey && key === "enter" && state.selected && !typing()) {
    event.preventDefault();
    call("mark_done", { id: state.selected }).then(load).catch((error) => toast(String(error)));
  }
});

document.addEventListener("input", async (event) => {
  if (event.target.id !== "search-input") return;
  const query = event.target.value;
  state.search.query = query;
  try {
    state.search.results = query.trim() ? await call("search", { query }) : null;
    const list = $("search-results");
    if (list && state.search) {
      const hold = searchHtml();
      const parsed = new DOMParser().parseFromString(hold, "text/html");
      list.innerHTML = parsed.getElementById("search-results")?.innerHTML || "";
    }
  } catch (error) {
    toast(String(error));
  }
});

async function saveComposer() {
  if (!state.draft) return;
  const laneId = state.dialog?.laneId;
  const id = state.draft.id;
  await saveDraft();
  const task = taskById(id);
  if (task && laneId && laneId !== task.lane_id) {
    await call("move_task", { id, laneId, index: 0 });
    await load();
  }
  closeOverlay();
}

function closeOverlay() {
  state.dialog = null;
  state.search = null;
  state.calendar = null;
  state.openMenu = "";
  render();
}

let swallowClick = false;
let sideDrag = null;
let wheelGesture = null;
let swipeGeneration = 0;

function sidebarWidth() {
  return $("sidebar")?.clientWidth || 250;
}

function adjacentWorkspace(step) {
  const projects = state.snap?.projects || [];
  const id = state.spaceSwipe?.anchorId || state.projectId;
  const index = projects.findIndex((item) => item.id === id);
  return projects[index + step] || null;
}

function resistedDistance(distance, width) {
  const free = width * 0.45;
  const capped = Math.min(distance, width);
  return capped <= free ? capped : free + (capped - free) * 0.4;
}

function rubberDistance(distance, width) {
  const limit = width * 0.12;
  return limit * (1 - 1 / ((distance / limit) * 0.55 + 1));
}

function projectIsDark(item) {
  const mode = item?.theme_mode || "auto";
  if (mode === "dark") return true;
  if (mode === "light") return false;
  const appearance = state.settings.appearance;
  if (appearance === "dark") return true;
  if (appearance === "light") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function paintSwipeLook() {
  const swipe = state.spaceSwipe;
  const projects = state.snap?.projects || [];
  const from = projects.find((item) => item.id === swipe?.anchorId);
  const to = projects.find((item) => item.id === swipe?.neighborId);
  if (!swipe?.neighborId || !from || !to) {
    document.body.classList.remove("swiping");
    return;
  }
  const travel = Math.min(1, Math.abs(swipe.offset) / Math.max(1, swipe.width || sidebarWidth()));
  const root = document.documentElement;
  root.style.setProperty("--chrome", themeBackground(from.theme_colors || [], from.theme_intensity ?? 50, projectIsDark(from)));
  root.style.setProperty("--chrome-next", themeBackground(to.theme_colors || [], to.theme_intensity ?? 50, projectIsDark(to)));
  root.style.setProperty("--swipe", travel.toFixed(3));
  const fromGrain = Math.max(0, Math.min(100, from.theme_grain || 0));
  const toGrain = Math.max(0, Math.min(100, to.theme_grain || 0));
  root.style.setProperty("--grain", String((fromGrain + (toGrain - fromGrain) * travel) / 100));
  document.body.classList.add("swiping");
}

function rememberNeighbor(id) {
  const swipe = state.spaceSwipe;
  if (!swipe || swipe.neighborId !== id || swipe.neighborSnap) return;
  call("snapshot", { projectId: id, taskId: null }).then((snap) => {
    if (state.spaceSwipe?.neighborId !== id) return;
    state.spaceSwipe.neighborSnap = snap;
    const page = document.querySelector(".side-page.neighbor");
    if (page) page.innerHTML = sidePageInner(snap.board);
    else render();
  }).catch((error) => toast(String(error)));
}

function dragWorkspace(fingers) {
  if (state.spaceSwipe?.animating) return;
  const width = sidebarWidth();
  const side = fingers < 0 ? 1 : -1;
  const neighbor = fingers === 0 ? null : adjacentWorkspace(side);
  let created = false;
  if (!state.spaceSwipe) {
    state.spaceSwipe = { anchorId: state.projectId, neighborId: null, side, offset: 0, animating: false, duration: 0, width, neighborSnap: null, token: 0 };
    created = true;
  }
  const swipe = state.spaceSwipe;
  swipe.width = width;
  if ((neighbor?.id || null) !== swipe.neighborId || swipe.side !== side) {
    swipe.neighborId = neighbor?.id || null;
    swipe.side = side;
    swipe.neighborSnap = null;
    created = true;
  }
  const distance = Math.abs(fingers);
  swipe.offset = neighbor
    ? (fingers < 0 ? -resistedDistance(distance, width) : resistedDistance(distance, width))
    : (fingers < 0 ? -rubberDistance(distance, width) : rubberDistance(distance, width));
  if (created) render();
  else {
    const track = document.querySelector(".side-track");
    if (track) {
      track.style.transition = "none";
      track.style.transform = `translateX(${swipe.offset}px)`;
    }
    const page = document.querySelector(".side-page.neighbor");
    if (page) page.style.left = swipe.side > 0 ? "100%" : "-100%";
  }
  if (neighbor) rememberNeighbor(neighbor.id);
  paintSwipeLook();
  document.querySelectorAll(".project-dot").forEach((dot) => {
    dot.classList.toggle("active", dot.dataset.id === leadingProjectId());
  });
}

function settleSwipe(targetId) {
  const swipe = state.spaceSwipe;
  if (!swipe?.neighborId) {
    releaseSwipe();
    return;
  }
  const width = sidebarWidth();
  const fromRest = Math.abs(swipe.offset) < 1;
  const remaining = 1 - Math.min(1, Math.abs(swipe.offset) / Math.max(1, width));
  const duration = fromRest ? 420 : Math.round(320 + 250 * remaining);
  const end = swipe.side > 0 ? -width : width;
  swipe.animating = true;
  swipe.duration = duration;
  swipe.offset = end;
  swipe.width = width;
  swipe.token = ++swipeGeneration;
  const token = swipe.token;
  paintSwipeLook();
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    landWorkspace(targetId);
    return;
  }
  const track = document.querySelector(".side-track");
  if (!track) {
    landWorkspace(targetId);
    return;
  }
  track.style.transition = `transform ${duration}ms cubic-bezier(0.3, 0.55, 0.25, 1)`;
  track.style.transform = `translateX(${end}px)`;
  let settled = false;
  const done = () => {
    if (settled || state.spaceSwipe?.token !== token) return;
    settled = true;
    landWorkspace(targetId);
  };
  track.addEventListener("transitionend", (event) => {
    if (event.target === track && event.propertyName === "transform") done();
  });
  setTimeout(done, duration + 60);
}

function releaseSwipe() {
  const swipe = state.spaceSwipe;
  if (!swipe) return;
  const duration = Math.round(320 + 250 * (Math.abs(swipe.offset) / Math.max(1, swipe.width || sidebarWidth())));
  swipe.animating = true;
  swipe.token = ++swipeGeneration;
  const token = swipe.token;
  const track = document.querySelector(".side-track");
  const finish = () => {
    if (state.spaceSwipe?.token !== token) return;
    state.spaceSwipe = null;
    applyTheme();
    render();
  };
  if (!track || Math.abs(swipe.offset) < 1 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    finish();
    return;
  }
  swipe.offset = 0;
  track.style.transition = `transform ${duration}ms cubic-bezier(0.3, 0.55, 0.25, 1)`;
  track.style.transform = "translateX(0px)";
  paintSwipeLook();
  let settled = false;
  const done = () => {
    if (settled) return;
    settled = true;
    finish();
  };
  track.addEventListener("transitionend", (event) => {
    if (event.target === track && event.propertyName === "transform") done();
  });
  setTimeout(done, duration + 60);
}

function finishSwipe(velocity) {
  const swipe = state.spaceSwipe;
  if (!swipe || swipe.animating) return;
  const width = swipe.width || sidebarWidth();
  const flicked = Math.abs(velocity) > 0.55 && (velocity < 0) === (swipe.offset < 0);
  const passed = Math.abs(swipe.offset) > width * 0.3;
  if (swipe.neighborId && (passed || flicked)) settleSwipe(swipe.neighborId);
  else releaseSwipe();
}

function slideToWorkspace(id) {
  if (!id || state.spaceSwipe?.animating || state.dialog || state.search) return;
  const projects = state.snap?.projects || [];
  const from = state.spaceSwipe?.anchorId || state.projectId;
  if (id === from && !state.spaceSwipe) return;
  const fromIndex = projects.findIndex((item) => item.id === from);
  const toIndex = projects.findIndex((item) => item.id === id);
  if (fromIndex < 0 || toIndex < 0 || toIndex === fromIndex) {
    if (state.spaceSwipe) releaseSwipe();
    return;
  }
  state.spaceSwipe = {
    anchorId: from,
    neighborId: id,
    side: toIndex > fromIndex ? 1 : -1,
    offset: 0,
    animating: false,
    duration: 420,
    width: sidebarWidth(),
    neighborSnap: null,
    token: 0,
  };
  render();
  rememberNeighbor(id);
  settleSwipe(id);
}

async function landWorkspace(id) {
  state.spaceSwipe = null;
  if (state.themeEditor?.dirty) flushThemeSave();
  state.themeOpen = false;
  state.projectId = id;
  localStorage.setItem("openwindow.project", state.projectId);
  state.selected = null;
  state.editingNotes = false;
  state.page = "board";
  await load();
}

function swipeBlocked(target) {
  if (state.dialog || state.search || state.spaceSwipe?.animating) return true;
  return Boolean(target?.closest?.(".workspace-pill, input, textarea"));
}

document.addEventListener("wheel", (event) => {
  const sidebar = event.target.closest && event.target.closest("#sidebar");
  if (!sidebar || swipeBlocked(event.target)) return;
  if (Math.abs(event.deltaX) < 1 || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
  event.preventDefault();
  const now = performance.now();
  if (!wheelGesture) wheelGesture = { fingers: 0, velocity: 0, last: now, timer: 0 };
  const dt = Math.max(8, now - wheelGesture.last);
  wheelGesture.velocity = wheelGesture.velocity * 0.5 + ((-event.deltaX) / dt) * 0.5;
  wheelGesture.fingers -= event.deltaX;
  wheelGesture.last = now;
  dragWorkspace(wheelGesture.fingers);
  clearTimeout(wheelGesture.timer);
  wheelGesture.timer = setTimeout(() => {
    const velocity = wheelGesture ? wheelGesture.velocity : 0;
    wheelGesture = null;
    finishSwipe(velocity);
  }, 140);
}, { passive: false });

document.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || wheelGesture) return;
  const sidebar = event.target.closest && event.target.closest("#sidebar");
  if (!sidebar || swipeBlocked(event.target)) return;
  sideDrag = { id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, lastT: performance.now(), velocity: 0, locked: false };
});

document.addEventListener("pointermove", (event) => {
  if (!sideDrag || sideDrag.id !== event.pointerId || sideDrag.locked === "no") return;
  const dx = event.clientX - sideDrag.x;
  const dy = event.clientY - sideDrag.y;
  if (!sideDrag.locked) {
    if (Math.abs(dx) + Math.abs(dy) < 8) return;
    if (Math.abs(dx) <= Math.abs(dy) * 1.5) {
      sideDrag.locked = "no";
      return;
    }
    sideDrag.locked = true;
    try { $("sidebar")?.setPointerCapture?.(event.pointerId); } catch { /* a synthetic event has nothing to capture */ }
  }
  const now = performance.now();
  const dt = Math.max(8, now - sideDrag.lastT);
  sideDrag.velocity = sideDrag.velocity * 0.5 + ((event.clientX - sideDrag.lastX) / dt) * 0.5;
  sideDrag.lastX = event.clientX;
  sideDrag.lastT = now;
  dragWorkspace(dx);
});

document.addEventListener("pointerup", (event) => {
  if (!sideDrag || sideDrag.id !== event.pointerId) return;
  const locked = sideDrag.locked === true;
  const velocity = sideDrag.velocity;
  sideDrag = null;
  if (!locked) return;
  swallowClick = true;
  finishSwipe(velocity);
});

document.addEventListener("pointercancel", () => {
  if (!sideDrag) return;
  sideDrag = null;
  releaseSwipe();
});

window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyTheme());

async function watch() {
  if (state.spaceSwipe) return;
  try {
    const version = await call("data_version");
    if (version !== state.version) await load();
  } catch (error) {
    toast(String(error));
  }
}

applyTheme();
load().catch((error) => toast(String(error)));
setInterval(watch, 1000);
window.addEventListener("resize", () => {
  if (themePaint) themePaint();
  if (state.openMenu) placeMenu();
  if (state.calendar) placeCalendar();
});
document.addEventListener("scroll", () => {
  if (state.openMenu) placeMenu();
  if (state.calendar) placeCalendar();
}, true);
