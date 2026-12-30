'use strict';

/* ---------- Storage ---------- */
const KEYS = { notes: 'lognotes.notes', entries: 'lognotes.entries', prefs: 'lognotes.prefs' };

const Store = {
  read(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value ?? fallback;
    } catch {
      return fallback;
    }
  },
  write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      toast('Could not save. Browser storage is full or blocked. Download a backup now.');
      return false;
    }
  }
};

let notes = [];
let entries = [];
let prefs = {};

function loadData() {
  notes = cleanList(Store.read(KEYS.notes, []), cleanNote);
  entries = cleanList(Store.read(KEYS.entries, []), cleanEntry);
  prefs = Store.read(KEYS.prefs, {});
}
const saveNotes = () => Store.write(KEYS.notes, notes);
const saveEntries = () => Store.write(KEYS.entries, entries);

/* ---------- Validation (stored and imported data) ---------- */
const ENTRY_FIELDS = ['tasks', 'skills', 'challenges', 'solutions', 'remarks'];
const LABELS = { tasks: 'Tasks performed', skills: 'Skills learned', challenges: 'Challenges', solutions: 'Solutions', remarks: 'Remarks' };
const str = v => (typeof v === 'string' ? v : '');
const time = v => (Number.isFinite(v) ? v : Date.now());

function cleanNote(n) {
  if (!n || typeof n !== 'object') return null;
  return { id: str(n.id) || uid(), title: str(n.title), content: str(n.content), created: time(n.created), updated: time(n.updated) };
}
function cleanEntry(e) {
  if (!e || typeof e !== 'object' || !isDate(e.date)) return null;
  const out = { id: str(e.id) || uid(), date: e.date, created: time(e.created), updated: time(e.updated) };
  ENTRY_FIELDS.forEach(f => { out[f] = str(e[f]); });
  return out;
}
const cleanList = (list, fn) => (Array.isArray(list) ? list.map(fn).filter(Boolean) : []);

/* ---------- Helpers ---------- */
const $ = sel => document.querySelector(sel);
const $$ = sel => document.querySelectorAll(sel);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Dates are handled as local "YYYY-MM-DD" strings to avoid time zone shifts.
const pad = n => String(n).padStart(2, '0');
const toISO = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
function isDate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && toISO(fromISO(s)) === s;
}
const addDays = (date, n) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
const dayName = iso => fromISO(iso).toLocaleDateString('en-GB', { weekday: 'long' });
const fmtDate = iso => fromISO(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtTime = ts => new Date(ts).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

let toastTimer;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 4000);
}

/* ---------- Navigation ---------- */
const VIEWS = ['dashboard', 'notes', 'logbook', 'data'];

function route() {
  const hash = location.hash.slice(1);
  const view = VIEWS.includes(hash) ? hash : 'dashboard';
  VIEWS.forEach(v => { $(`#view-${v}`).hidden = v !== view; });
  $$('nav a').forEach(a => a.classList.toggle('active', a.dataset.view === view));
  setMenu(false);
  if (view !== 'notes' && activeNote() && isBlank(activeNote())) openNote(null);
  if (view === 'dashboard') renderDashboard();
  window.scrollTo(0, 0);
}
function setMenu(open) {
  document.body.classList.toggle('menu-open', open);
  $('#menuBtn').setAttribute('aria-expanded', open);
}

// Switches view immediately, so fields can be focused right away.
function go(view) {
  history.pushState(null, '', `#${view}`);
  route();
}

/* ---------- Dashboard ---------- */
function renderDashboard() {
  const [start, end] = weekRange(new Date());
  $('#statNotes').textContent = notes.length;
  $('#statEntries').textContent = entries.length;
  $('#statWeek').textContent = entries.filter(e => e.date >= start && e.date <= end).length;

  const recent = [
    ...notes.map(n => ({ type: 'note', id: n.id, label: `Note: ${n.title || 'Untitled'}`, at: n.updated })),
    ...entries.map(e => ({ type: 'entry', id: e.id, label: `Logbook: ${fmtDate(e.date)} – ${e.tasks}`, at: e.updated }))
  ].sort((a, b) => b.at - a.at).slice(0, 6);

  $('#recentList').innerHTML = recent.length
    ? recent.map(r => `<li><button data-type="${r.type}" data-id="${esc(r.id)}"><span>${esc(r.label)}</span><span>${fmtTime(r.at)}</span></button></li>`).join('')
    : '<li class="empty">Nothing yet. Create a note or a logbook entry.</li>';
}

/* ---------- Notes ---------- */
let activeNoteId = null;
const selected = new Set();
const activeNote = () => notes.find(n => n.id === activeNoteId);
const isBlank = n => !n.title.trim() && !n.content.trim();

function renderNoteList() {
  const q = $('#noteSearch').value.trim().toLowerCase();
  const list = notes
    .filter(n => `${n.title}\n${n.content}`.toLowerCase().includes(q))
    .sort((a, b) => b.updated - a.updated);

  $('#noteList').innerHTML = list.length
    ? list.map(n => `
      <li class="note-item${n.id === activeNoteId ? ' active' : ''}" data-id="${esc(n.id)}">
        <input type="checkbox" aria-label="Select ${esc(n.title || 'Untitled')} for sharing"${selected.has(n.id) ? ' checked' : ''}>
        <button class="note-open">
          <strong>${esc(n.title || 'Untitled')}</strong>
          <span>${esc(n.content.slice(0, 80) || 'No content')}</span>
          <small>${fmtTime(n.updated)}</small>
        </button>
      </li>`).join('')
    : `<li class="empty">${q ? 'No notes match your search.' : 'No notes yet.'}</li>`;

  const button = $('#shareSelectedBtn');
  button.textContent = `Share selected (${selected.size})`;
  button.disabled = selected.size === 0;
}

// Blank notes are discarded when the user moves away from them.
function dropBlankNote() {
  const note = activeNote();
  if (note && isBlank(note)) {
    notes = notes.filter(n => n !== note);
    selected.delete(note.id);
    saveNotes();
  }
}

function openNote(id) {
  if (id !== activeNoteId) dropBlankNote();
  activeNoteId = id;
  const note = activeNote();
  $('#editorForm').hidden = !note;
  $('#editorEmpty').hidden = !!note;
  $('#notesLayout').classList.toggle('editing', !!note);
  if (note) {
    $('#noteTitle').value = note.title;
    $('#noteContent').value = note.content;
    $('#saveStatus').textContent = 'Saved automatically';
  }
  renderNoteList();
}

function newNote() {
  dropBlankNote();
  const now = Date.now();
  const note = { id: uid(), title: '', content: '', created: now, updated: now };
  notes.push(note);
  saveNotes();
  $('#noteSearch').value = '';
  go('notes');
  openNote(note.id);
  $('#noteTitle').focus();
}

// Saved on every keystroke, so nothing is lost if the tab closes.
function autosave() {
  const note = activeNote();
  if (!note) return;
  note.title = $('#noteTitle').value;
  note.content = $('#noteContent').value;
  note.updated = Date.now();
  $('#saveStatus').textContent = saveNotes() ? 'Saved' : 'Not saved';
  renderNoteList();
}

function deleteNote() {
  const note = activeNote();
  if (!note || !confirm(`Delete "${note.title || 'Untitled'}"?`)) return;
  notes = notes.filter(n => n !== note);
  selected.delete(note.id);
  saveNotes();
  openNote(null);
  toast('Note deleted');
}

/* ---------- WhatsApp sharing ---------- */
// wa.me needs the full international number as digits only.
function parsePhone(raw) {
  const text = raw.trim();
  if (!text) return { error: '' };
  if (!/^(\+|00)?[\d\s().-]+$/.test(text)) return { error: 'Use digits, spaces, brackets, dashes and a leading +.' };
  let digits = text.replace(/\(0\)/g, '').replace(/\D/g, '');
  if (text.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) return { error: 'Start with the country code, not 0 (Malaysia: +60 12…, not 012…).' };
  if (digits.length < 7 || digits.length > 15) return { error: 'An international number has 7 to 15 digits.' };
  return { digits };
}

const noteMessage = list => list.map(n => `*${n.title.trim() || 'Untitled'}*\n${n.content.trim()}`.trim()).join('\n\n');

function updateShareLink() {
  const { digits, error } = parsePhone($('#sharePhone').value);
  const link = $('#shareLink');
  $('#shareError').textContent = error || '';
  link.classList.toggle('disabled', !digits);
  if (digits) {
    link.href = `https://wa.me/${digits}?text=${encodeURIComponent($('#sharePreview').value.toWellFormed?.() ?? $('#sharePreview').value)}`;
  } else {
    link.removeAttribute('href');
  }
}

function openShare(list) {
  const usable = list.filter(n => !isBlank(n));
  if (!usable.length) return toast('Write something in the note before sharing.');
  const message = noteMessage(usable);
  $('#sharePreview').value = message;
  updateShareLink();
  $('#shareDialog').showModal();
  if (encodeURIComponent(message.toWellFormed?.() ?? message).length > 6000) {
    $('#shareError').textContent = 'This message is very long and WhatsApp may cut it off. Share fewer notes.';
  }
}

/* ---------- Logbook ---------- */
let editingEntryId = null;
const byDateDesc = (a, b) => b.date.localeCompare(a.date) || b.created - a.created;

function filteredEntries() {
  const q = $('#logSearch').value.trim().toLowerCase();
  const from = $('#logFrom').value;
  const to = $('#logTo').value;
  return entries.filter(e =>
    (!from || e.date >= from) &&
    (!to || e.date <= to) &&
    (!q || [e.date, fmtDate(e.date), dayName(e.date), ...ENTRY_FIELDS.map(f => e[f])].join('\n').toLowerCase().includes(q))
  ).sort(byDateDesc);
}

const entryDetails = e => `<dl>${ENTRY_FIELDS.filter(f => e[f])
  .map(f => `<dt>${LABELS[f]}</dt><dd>${esc(e[f])}</dd>`).join('')}</dl>`;

function renderEntries() {
  const list = filteredEntries();
  const open = new Set([...$$('#entryList details[open]')].map(d => d.dataset.id));
  $('#logCount').textContent = `Showing ${list.length} of ${entries.length} entries`;
  $('#entryList').innerHTML = list.length
    ? list.map(e => `
      <details class="card entry" data-id="${esc(e.id)}"${open.has(e.id) ? ' open' : ''}>
        <summary>${dayName(e.date)}, ${fmtDate(e.date)}<span>${esc(e.tasks)}</span></summary>
        ${entryDetails(e)}
        <div class="actions">
          <button class="btn" data-edit="${esc(e.id)}">Edit</button>
          <button class="btn danger" data-delete="${esc(e.id)}">Delete</button>
        </div>
      </details>`).join('')
    : `<p class="card empty">${entries.length ? 'No entries match these filters.' : 'No logbook entries yet.'}</p>`;
}

function openEntryForm(id = null) {
  const entry = entries.find(e => e.id === id);
  const form = $('#entryForm');
  editingEntryId = entry ? entry.id : null;
  form.reset();
  form.elements.date.value = entry ? entry.date : toISO(new Date());
  if (entry) ENTRY_FIELDS.forEach(f => { form.elements[f].value = entry[f]; });
  syncDay();
  $('#entryFormTitle').textContent = entry ? 'Edit entry' : 'New entry';
  $('#entryDialog').showModal();
}

function syncDay() {
  const { date, day } = $('#entryForm').elements;
  day.value = isDate(date.value) ? dayName(date.value) : '';
}

function submitEntry(event) {
  event.preventDefault();
  const form = event.target.elements;
  const date = form.date.value;
  if (!isDate(date)) return toast('Choose a valid date.');
  if (!form.tasks.value.trim()) return toast('Describe the tasks performed.');
  const clash = entries.some(e => e.date === date && e.id !== editingEntryId);
  if (clash && !confirm(`There is already an entry for ${fmtDate(date)}. Save another one?`)) return;

  const now = Date.now();
  let entry = entries.find(e => e.id === editingEntryId);
  if (!entry) {
    entry = { id: uid(), created: now };
    entries.push(entry);
  }
  entry.date = date;
  entry.updated = now;
  ENTRY_FIELDS.forEach(f => { entry[f] = form[f].value.trim(); });
  if (!saveEntries()) return;
  $('#entryDialog').close();
  renderLogbook();
  renderDashboard();
  toast('Entry saved');
}

function deleteEntry(id) {
  const entry = entries.find(e => e.id === id);
  if (!entry || !confirm(`Delete the entry for ${fmtDate(entry.date)}?`)) return;
  entries = entries.filter(e => e !== entry);
  saveEntries();
  renderLogbook();
  toast('Entry deleted');
}

/* ---------- Weekly summary ---------- */
function weekRange(date) {
  const startDay = prefs.weekStart === 0 ? 0 : 1;
  const start = addDays(date, -((date.getDay() - startDay + 7) % 7));
  return [toISO(start), toISO(addDays(start, 6))];
}

function renderWeek() {
  const chosen = isDate($('#weekDate').value) ? $('#weekDate').value : toISO(new Date());
  $('#weekDate').value = chosen;
  const [start, end] = weekRange(fromISO(chosen));
  const list = entries.filter(e => e.date >= start && e.date <= end).sort(byDateDesc).reverse();
  const days = new Set(list.map(e => e.date)).size;

  const sections = ['tasks', 'skills', 'challenges', 'solutions'].map(field => {
    const items = list.filter(e => e[field]);
    if (!items.length) return '';
    return `<div class="card week-day"><h2>${LABELS[field]}</h2><dl>${items
      .map(e => `<dt>${dayName(e.date)}, ${fmtDate(e.date)}</dt><dd>${esc(e[field])}</dd>`).join('')}</dl></div>`;
  }).join('');

  $('#weekSummary').innerHTML = `
    <div class="card"><h2>${fmtDate(start)} – ${fmtDate(end)}</h2>
    <p>${list.length} ${list.length === 1 ? 'entry' : 'entries'} across ${days} ${days === 1 ? 'day' : 'days'}</p></div>
    ${sections}`;
}

function shiftWeek(weeks) {
  $('#weekDate').value = toISO(addDays(fromISO($('#weekDate').value), weeks * 7));
  renderWeek();
}

function renderLogbook() {
  renderEntries();
  renderWeek();
}

/* ---------- PDF export (browser print dialog, "Save as PDF") ---------- */
function openExport() {
  const count = filteredEntries().length;
  if (!count) return toast('There are no entries to export.');
  const form = $('#exportForm').elements;
  ['student', 'company', 'supervisor'].forEach(k => { form[k].value = str(prefs[k]); });
  $('#exportInfo').textContent = count === entries.length
    ? `All ${count} entries will be exported.`
    : `Only the ${count} entries matching your filters will be exported (of ${entries.length}).`;
  $('#exportDialog').showModal();
}

function buildPrintArea() {
  const list = filteredEntries().reverse();
  const meta = [['Student', prefs.student], ['Company', prefs.company], ['Industry supervisor', prefs.supervisor]]
    .filter(([, v]) => v).map(([k, v]) => `<div>${k}: ${esc(v)}</div>`).join('');
  const period = list.length ? `${fmtDate(list[0].date)} – ${fmtDate(list[list.length - 1].date)}` : '';
  $('#printArea').innerHTML = `
    <header><h1>Internship Logbook</h1>${meta}<div>Period: ${period}</div></header>
    ${list.map(e => `<article><h3>${dayName(e.date)}, ${fmtDate(e.date)}</h3>${entryDetails(e)}</article>`).join('')}
    <div class="signatures"><div>Student signature / date</div><div>Supervisor signature / date</div></div>`;
}

function submitExport(event) {
  event.preventDefault();
  const form = event.target.elements;
  ['student', 'company', 'supervisor'].forEach(k => { prefs[k] = form[k].value.trim(); });
  Store.write(KEYS.prefs, prefs);
  $('#exportDialog').close();
  buildPrintArea();
  window.print();
}

/* ---------- Backup & restore ---------- */
function downloadBackup() {
  const data = { app: 'LogNotes', version: 1, exported: new Date().toISOString(), notes, entries };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `lognotes-backup-${toISO(new Date())}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function restoreBackup(event) {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    return toast('That file is not valid JSON.');
  }
  if (data?.app !== 'LogNotes' || !Array.isArray(data.notes) || !Array.isArray(data.entries)) {
    return toast('That file is not a LogNotes backup.');
  }
  const newNotes = cleanList(data.notes, cleanNote);
  const newEntries = cleanList(data.entries, cleanEntry);
  const skipped = data.notes.length + data.entries.length - newNotes.length - newEntries.length;
  const warning = skipped ? ` ${skipped} damaged item(s) will be skipped.` : '';
  if (!confirm(`Replace current data with ${newNotes.length} notes and ${newEntries.length} entries?${warning}`)) return;

  const previousNotes = notes;
  notes = newNotes;
  if (!saveNotes()) { notes = previousNotes; return; }
  const previousEntries = entries;
  entries = newEntries;
  if (!saveEntries()) { entries = previousEntries; notes = previousNotes; saveNotes(); return; }
  refreshAll();
  toast('Backup restored');
}

/* ---------- Events ---------- */
function refreshAll() {
  selected.clear();
  activeNoteId = null;
  openNote(null);
  renderLogbook();
  renderDashboard();
}

function bindEvents() {
  window.addEventListener('hashchange', route);
  $('#menuBtn').addEventListener('click', () => setMenu(!document.body.classList.contains('menu-open')));
  $('#overlay').addEventListener('click', () => setMenu(false));
  $$('nav a').forEach(a => a.addEventListener('click', () => setMenu(false)));
  $$('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));

  $$('[data-action="new-note"]').forEach(b => b.addEventListener('click', newNote));
  $$('[data-action="new-entry"]').forEach(b => b.addEventListener('click', () => {
    go('logbook');
    openEntryForm();
  }));
  $('#recentList').addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    if (button.dataset.type === 'note') {
      go('notes');
      openNote(button.dataset.id);
    } else {
      go('logbook');
      openEntryForm(button.dataset.id);
    }
  });

  $('#noteSearch').addEventListener('input', renderNoteList);
  $('#noteTitle').addEventListener('input', autosave);
  $('#noteContent').addEventListener('input', autosave);
  $('#deleteNoteBtn').addEventListener('click', deleteNote);
  $('#noteBackBtn').addEventListener('click', () => openNote(null));
  $('#noteList').addEventListener('click', e => {
    const item = e.target.closest('.note-item');
    if (!item) return;
    if (e.target.matches('input[type=checkbox]')) {
      e.target.checked ? selected.add(item.dataset.id) : selected.delete(item.dataset.id);
      renderNoteList();
    } else if (e.target.closest('.note-open')) {
      openNote(item.dataset.id);
    }
  });

  $('#shareNoteBtn').addEventListener('click', () => openShare([activeNote()].filter(Boolean)));
  $('#shareSelectedBtn').addEventListener('click', () => openShare(notes.filter(n => selected.has(n.id))));
  $('#sharePhone').addEventListener('input', updateShareLink);
  $('#shareLink').addEventListener('click', () => setTimeout(() => $('#shareDialog').close(), 0));

  $('#entryForm').addEventListener('submit', submitEntry);
  $('#entryForm').elements.date.addEventListener('input', syncDay);
  $('#entryCancel').addEventListener('click', () => $('#entryDialog').close());
  // Escape would silently discard typed text, so confirm through Cancel instead.
  $('#entryDialog').addEventListener('cancel', e => {
    if (!confirm('Discard changes to this entry?')) e.preventDefault();
  });
  $('#entryList').addEventListener('click', e => {
    const { edit, delete: remove } = e.target.dataset;
    if (edit) openEntryForm(edit);
    if (remove) deleteEntry(remove);
  });

  ['#logSearch', '#logFrom', '#logTo'].forEach(s => $(s).addEventListener('input', renderEntries));
  $('#logClear').addEventListener('click', () => {
    ['#logSearch', '#logFrom', '#logTo'].forEach(s => { $(s).value = ''; });
    renderEntries();
  });

  $$('.tab').forEach(tab => tab.addEventListener('click', () => {
    $$('.tab').forEach(t => t.classList.toggle('active', t === tab));
    $('#tab-entries').hidden = tab.dataset.tab !== 'entries';
    $('#tab-weekly').hidden = tab.dataset.tab !== 'weekly';
  }));
  $('#weekDate').addEventListener('change', renderWeek);
  $('#prevWeek').addEventListener('click', () => shiftWeek(-1));
  $('#nextWeek').addEventListener('click', () => shiftWeek(1));
  $('#weekStart').addEventListener('change', e => {
    prefs.weekStart = Number(e.target.value);
    Store.write(KEYS.prefs, prefs);
    renderWeek();
  });

  $('#exportPdfBtn').addEventListener('click', openExport);
  $('#exportForm').addEventListener('submit', submitExport);
  // The browser's own Print command also produces the logbook.
  window.addEventListener('beforeprint', buildPrintArea);

  $('#backupBtn').addEventListener('click', downloadBackup);
  $('#restoreInput').addEventListener('change', restoreBackup);

  // Keep several open tabs from overwriting each other.
  window.addEventListener('storage', () => {
    const current = activeNoteId;
    loadData();
    openNote(notes.some(n => n.id === current) ? current : (activeNoteId = null));
    renderLogbook();
    renderDashboard();
  });
}

/* ---------- Start ---------- */
loadData();
$('#weekStart').value = prefs.weekStart === 0 ? '0' : '1';
bindEvents();
renderNoteList();
renderLogbook();
route();