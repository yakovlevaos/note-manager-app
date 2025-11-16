const qs = (s, root = document) => root.querySelector(s);
const qsa = (s, root = document) => Array.from(root.querySelectorAll(s));
const STORAGE_KEY = "nm_notes_v2";
const THEME_KEY = "nm_theme_v2";
const DEFAULT_CATEGORIES = ["Учёба", "Работа", "Личное", "Другие"];

let state = {
  notes: [],
  selectedNoteId: null,
  filterCategory: "all",
  searchQuery: "",
  sortMode: "modified_desc",
  autosaveIntervalId: null,
  reminderCheckIntervalId: null,
  theme: "light"
};

const dom = {};
function cacheDom() {
  dom.searchInput = qs("#searchInput");
  dom.filterCategorySelect = qs("#filterCategory");
  dom.newNoteBtn = qs("#newNoteBtn");
  dom.notesGrid = qs("#notesGrid");
  dom.noteModal = qs("#noteModal");
  dom.modalOverlay = qs("#modalOverlay");
  dom.closeModalBtn = qs("#closeModalBtn");
  dom.noteForm = qs("#noteForm");
  dom.noteTitle = qs("#noteTitle");
  dom.noteContent = qs("#noteContent");
  dom.noteCategory = qs("#noteCategory");
  dom.noteDeadline = qs("#noteDeadline");
  dom.modalTitle = qs("#modalTitle");
  dom.saveNoteBtn = qs("#saveNoteBtn");
  dom.deleteNoteBtn = qs("#deleteNoteBtn");
  dom.categoryList = qs("#categoryList");
  dom.sortSelect = qs("#sortSelect");
  dom.exportBtn = qs("#exportBtn");
  dom.importBtn = qs("#importBtn");
  dom.importFile = qs("#importFile");
  dom.themeToggle = qs("#themeToggle");
  dom.toastContainer = qs("#toastContainer");
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.notes))
        state.notes = parsed.notes.map((n) => normalizeNote(n));
    }
    const theme = localStorage.getItem(THEME_KEY);
    if (theme) state.theme = theme;
  } catch (e) {
    console.error("Load failed", e);
  }
}

function saveState() {
  try {
    const payload = { notes: state.notes };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch (e) {
    console.error("Save failed", e);
  }
}

function normalizeNote(n) {
  return {
    id: n.id,
    title: n.title || "",
    content: n.content || "",
    category: n.category || "Другие",
    created: n.created || Date.now(),
    modified: n.modified || Date.now(),
    deadline: n.deadline || null,
    reminded: n.reminded || false
  };
}

function makeNote({ title, content, category, deadline }) {
  const id = "n_" + Math.random().toString(36).slice(2, 10);
  const now = Date.now();
  return {
    id,
    title: title.trim(),
    content: content.trim(),
    category: category || "Другие",
    created: now,
    modified: now,
    deadline: deadline || null,
    reminded: false
  };
}

function findNoteById(id) {
  return state.notes.find((n) => n.id === id) || null;
}

function renderNotes() {
  dom.notesGrid.innerHTML = "";
  const filtered = applyFilters(state.notes);
  const sorted = applySort(filtered);
  if (sorted.length === 0) {
    const p = document.createElement("p");
    p.textContent = "Заметок не найдено.";
    p.style.color = "var(--muted)";
    dom.notesGrid.appendChild(p);
    return;
  }
  const tmpl = qs("#noteCardTemplate");
  for (const note of sorted) {
    const node = tmpl.content.cloneNode(true);
    const article = node.querySelector(".note-card");
    article.dataset.id = note.id;
    node.querySelector(".note-title").textContent = note.title;
    node.querySelector(".note-category").textContent = note.category;
    node.querySelector(".note-time").textContent = new Date(
      note.modified
    ).toLocaleString();
    node.querySelector(".note-body").textContent = note.content;
    const deadlineDiv = node.querySelector(".note-deadline");
    if (note.deadline) {
      const d = new Date(note.deadline);
      deadlineDiv.textContent = "Дедлайн: " + d.toLocaleString();
      // style by time
      const now = Date.now();
      if (now > d.getTime()) {
        deadlineDiv.style.color = "var(--danger)";
      } else if (d.getTime() - now < 24 * 3600 * 1000) {
        deadlineDiv.style.color = "var(--accent)";
      } else {
        deadlineDiv.style.color = "var(--muted)";
      }
    } else {
      deadlineDiv.textContent = "";
    }
    const editBtn = node.querySelector(".edit-btn");
    const delBtn = node.querySelector(".delete-btn");
    editBtn.addEventListener("click", () => openEditModal(note.id));
    delBtn.addEventListener("click", () => confirmDelete(note.id));
    article.addEventListener("dblclick", () => openEditModal(note.id));
    article.addEventListener("keydown", (e) => {
      if (e.key === "Enter") openEditModal(note.id);
    });
    dom.notesGrid.appendChild(node);
  }
}

function renderCategories() {
  dom.filterCategorySelect.innerHTML =
    '<option value="all">Все категории</option>';
  const cats = new Set(DEFAULT_CATEGORIES);
  state.notes.forEach((n) => cats.add(n.category || "Другие"));
  const arr = Array.from(cats);
  for (const c of arr) {
    const opt = document.createElement("option");
    opt.value = c;
    opt.textContent = c;
    dom.filterCategorySelect.appendChild(opt);
  }
  dom.categoryList.innerHTML = "";
  const liAll = document.createElement("li");
  liAll.textContent = "Все";
  liAll.addEventListener("click", () => {
    dom.filterCategorySelect.value = "all";
    onFilterChange();
  });
  dom.categoryList.appendChild(liAll);
  for (const c of arr) {
    const li = document.createElement("li");
    li.textContent = c;
    const badge = document.createElement("span");
    const count = state.notes.filter((n) => n.category === c).length;
    badge.textContent = count;
    badge.style.opacity = "0.6";
    li.appendChild(badge);
    li.addEventListener("click", () => {
      dom.filterCategorySelect.value = c;
      onFilterChange();
    });
    dom.categoryList.appendChild(li);
  }
}

function applyFilters(notes) {
  const q = state.searchQuery.toLowerCase();
  return notes.filter((n) => {
    if (state.filterCategory !== "all" && n.category !== state.filterCategory)
      return false;
    if (
      q &&
      !n.title.toLowerCase().includes(q) &&
      !n.content.toLowerCase().includes(q)
    )
      return false;
    return true;
  });
}

function applySort(notes) {
  const mode = state.sortMode;
  const copy = notes.slice();
  switch (mode) {
    case "modified_desc":
      return copy.sort((a, b) => b.modified - a.modified);
    case "modified_asc":
      return copy.sort((a, b) => a.modified - b.modified);
    case "deadline_asc":
      return copy.sort((a, b) => {
        if (!a.deadline && !b.deadline) return 0;
        if (!a.deadline) return 1;
        if (!b.deadline) return -1;
        return new Date(a.deadline) - new Date(b.deadline);
      });
    case "title_asc":
      return copy.sort((a, b) => a.title.localeCompare(b.title, "ru"));
    case "title_desc":
      return copy.sort((a, b) => b.title.localeCompare(a.title, "ru"));
    default:
      return copy;
  }
}

function openModal() {
  dom.modalOverlay.classList.remove("hidden");
  dom.modalOverlay.setAttribute("aria-hidden", "false");
  dom.noteTitle.focus();
}
function closeModal() {
  dom.modalOverlay.classList.add("hidden");
  dom.modalOverlay.setAttribute("aria-hidden", "true");
  state.selectedNoteId = null;
  dom.noteForm.reset();
  dom.deleteNoteBtn.style.display = "none";
  dom.noteDeadline.value = "";
}

function openNewModal() {
  dom.modalTitle.textContent = "Новая заметка";
  dom.saveNoteBtn.textContent = "Сохранить (Ctrl+S)";
  dom.deleteNoteBtn.style.display = "none";
  dom.noteForm.reset();
  dom.noteDeadline.value = "";
  openModal();
}
function openEditModal(id) {
  const note = findNoteById(id);
  if (!note) return;
  state.selectedNoteId = id;
  dom.modalTitle.textContent = "Редактирование заметки";
  dom.saveNoteBtn.textContent = "Сохранить изменения (Ctrl+S)";
  dom.deleteNoteBtn.style.display = "inline-block";
  dom.noteTitle.value = note.title;
  dom.noteContent.value = note.content;
  dom.noteCategory.value = note.category || "Другие";
  dom.noteDeadline.value = note.deadline
    ? new Date(note.deadline).toISOString().slice(0, 16)
    : "";
  openModal();
}

function createNoteFromForm() {
  const title = dom.noteTitle.value.trim();
  const content = dom.noteContent.value.trim();
  const category = dom.noteCategory.value;
  const deadline = dom.noteDeadline.value
    ? new Date(dom.noteDeadline.value).toISOString()
    : null;
  if (!title || !content) {
    alert("Пожалуйста, заполните заголовок и текст заметки.");
    return null;
  }
  if (deadline && new Date(deadline).getTime() < Date.now()) {
    alert("Напоминание не может быть в прошлом.");
    return null;
  }
  return makeNote({ title, content, category, deadline });
}

function saveNoteHandler(e) {
  e.preventDefault();
  if (state.selectedNoteId) {
    const note = findNoteById(state.selectedNoteId);
    if (!note) return;
    note.title = dom.noteTitle.value.trim() || note.title;
    note.content = dom.noteContent.value.trim() || note.content;
    note.category = dom.noteCategory.value || note.category;
    note.deadline = dom.noteDeadline.value
      ? new Date(dom.noteDeadline.value).toISOString()
      : null;
    note.modified = Date.now();
    note.reminded = false;
  } else {
    const nn = createNoteFromForm();
    if (!nn) return;
    state.notes.push(nn);
  }
  saveState();
  renderCategories();
  renderNotes();
  closeModal();
  showToast("Сохранено", "success");
}

function confirmDelete(id) {
  if (!confirm("Удалить заметку? Это действие необратимо.")) return;
  state.notes = state.notes.filter((n) => n.id !== id);
  saveState();
  renderCategories();
  renderNotes();
  if (state.selectedNoteId === id) closeModal();
  showToast("Заметка удалена", "warn");
}

function autosaveSetup() {
  if (state.autosaveIntervalId) clearInterval(state.autosaveIntervalId);
  state.autosaveIntervalId = setInterval(() => {
    try {
      saveState();
    } catch (e) {
      console.warn("Autosave failed", e);
    }
  }, 60000);
}

function debounce(func, delay = 300) {
  let timer;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => func.apply(this, args), delay);
  };
}

const debouncedSearchHandler = debounce(function (e) {
  state.searchQuery = e.target.value.trim().toLowerCase();
  renderNotes();
}, 300);

function onFilterChange() {
  state.filterCategory = dom.filterCategorySelect.value;
  renderNotes();
}
function onSortChange() {
  state.sortMode = dom.sortSelect.value;
  renderNotes();
}

function exportNotes() {
  const payload = { notes: state.notes, exportedAt: Date.now() };
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" })
  );
  const a = document.createElement("a");
  a.href = url;
  a.download =
    "notes_export_" +
    new Date().toISOString().slice(0, 19).replace(/:/g, "-") +
    ".json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast("Экспорт завершён", "success");
}

function importNotesFromFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const parsed = JSON.parse(ev.target.result);
      if (!parsed || !Array.isArray(parsed.notes))
        throw new Error("Неверный формат импортируемого файла");
      const existingIds = new Set(state.notes.map((n) => n.id));
      for (const n of parsed.notes) {
        let nid = n.id || "imp_" + Math.random().toString(36).slice(2, 9);
        while (existingIds.has(nid))
          nid = "imp_" + Math.random().toString(36).slice(2, 9);
        existingIds.add(nid);
        state.notes.push(normalizeNote({ ...n, id: nid }));
      }
      saveState();
      renderCategories();
      renderNotes();
      showToast("Импорт завершён", "success");
    } catch (err) {
      showToast("Ошибка импорта: " + err.message, "error");
    }
  };
  reader.readAsText(file, "utf-8");
}

function showToast(message, type = "") {
  const t = document.createElement("div");
  t.className = "toast " + (type || "");
  t.textContent = message;
  dom.toastContainer.appendChild(t);
  setTimeout(() => {
    t.style.opacity = "1";
  }, 10);
  setTimeout(() => {
    t.style.opacity = "0";
    t.addEventListener("transitionend", () => t.remove());
  }, 4200);
}

function checkReminders() {
  const now = Date.now();
  for (const note of state.notes) {
    if (note.deadline && !note.reminded) {
      const d = new Date(note.deadline).getTime();
      if (now >= d) {
        note.reminded = true;
        showToast("Напоминание: " + note.title, "success");
      }
    }
  }
  saveState();
}

function bindEvents() {
  dom.newNoteBtn.addEventListener("click", openNewModal);
  dom.closeModalBtn.addEventListener("click", closeModal);
  dom.noteForm.addEventListener("submit", saveNoteHandler);
  dom.deleteNoteBtn.addEventListener("click", () => {
    if (!state.selectedNoteId) return;
    confirmDelete(state.selectedNoteId);
  });
  dom.modalOverlay.addEventListener("click", (e) => {
    if (e.target === dom.modalOverlay) closeModal();
  });
  dom.searchInput.addEventListener("input", debouncedSearchHandler);
  dom.filterCategorySelect.addEventListener("change", onFilterChange);
  dom.sortSelect.addEventListener("change", onSortChange);
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.key.toLowerCase() === "s") {
      if (!dom.modalOverlay.classList.contains("hidden")) {
        e.preventDefault();
        dom.saveNoteBtn.click();
      }
    }
    if (e.key.toLowerCase() === "n" && !e.ctrlKey && !e.metaKey) {
      if (!dom.modalOverlay.classList.contains("hidden")) return;
      openNewModal();
    }
    if (e.key === "Escape") {
      if (!dom.modalOverlay.classList.contains("hidden")) closeModal();
    }
  });
  dom.exportBtn.addEventListener("click", exportNotes);
  dom.importBtn.addEventListener("click", () => dom.importFile.click());
  dom.importFile.addEventListener("change", (e) => {
    const f = e.target.files && e.target.files[0];
    importNotesFromFile(f);
    e.target.value = "";
  });
  dom.themeToggle.addEventListener("click", toggleTheme);
}

function setTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute(
    "data-theme",
    theme === "dark" ? "dark" : "light"
  );
  dom.themeToggle.textContent = theme === "dark" ? "☀️" : "🌙";
  localStorage.setItem(THEME_KEY, theme);
}

function toggleTheme() {
  setTheme(state.theme === "dark" ? "light" : "dark");
}

function makeAccessible() {
  document.addEventListener("focusin", (e) => {
    const card = e.target.closest && e.target.closest(".note-card");
    if (card) card.classList.add("focused");
  });
  document.addEventListener("focusout", (e) => {
    const card = e.target.closest && e.target.closest(".note-card");
    if (card) card.classList.remove("focused");
  });
}

function boot() {
  cacheDom();
  loadState();
  setTheme(state.theme || "light");
  renderCategories();
  renderNotes();
  bindEvents();
  makeAccessible();
  autosaveSetup();
  if (state.reminderCheckIntervalId)
    clearInterval(state.reminderCheckIntervalId);
  state.reminderCheckIntervalId = setInterval(checkReminders, 60 * 1000);
  checkReminders();
}
window.NM = { state, saveState, loadState, boot };

document.addEventListener("DOMContentLoaded", boot);
