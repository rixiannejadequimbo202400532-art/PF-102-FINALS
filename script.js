/**
 * TASKBOARD — script.js
 * Covers all Tier 1-3 features (and leaves hooks for Tier 4).
 *
 * Feature map:
 *  Tier 1: #1 Add, #2 Delete, #3 Complete Toggle, #4 Array State,
 *          #5 addEventListener, #6 event.target, #7 preventDefault, #8 DOM selection
 *  Tier 2: #9 Inline Edit, #10 Categories, #11 Filter by Category,
 *          #12 Search, #13 Debounce, #14 Counter, #15 Notifications, #16 Loading
 *  Tier 3: #17 Countdown Timer, #18 Start/Pause/Reset, #19 Fetch from API,
 *          #20 async/await, #21 try/catch
 */

/* ============================================================
   STATE
   ============================================================ */
let tasks = [];           // #4 — tasks rendered from JS array
let taskCounter = 0;      // unique ID seed

let activeFilter = 'all'; // category filter
let activeStatus = 'all'; // status filter
let searchQuery  = '';    // live search query

const timers = {};        // { taskId: { intervalId, remaining, total, running } }

/* ============================================================
   DOM SELECTION (#8)
   ============================================================ */
const taskForm       = document.getElementById('taskForm');
const taskInput      = document.getElementById('taskInput');
const categorySelect = document.getElementById('categorySelect');
const timerInput     = document.getElementById('timerInput');
const taskList       = document.getElementById('taskList');
const emptyState     = document.getElementById('emptyState');
const searchInput    = document.getElementById('searchInput');
const filterBtns     = document.querySelectorAll('#filterBtns .filter-btn');
const statusBtns     = document.querySelectorAll('#statusBtns .filter-btn');
const cntTotal       = document.getElementById('cntTotal');
const cntPending     = document.getElementById('cntPending');
const cntDone        = document.getElementById('cntDone');
const notification   = document.getElementById('notification');
const fetchCatsBtn   = document.getElementById('fetchCatsBtn');
const loadingIndicator = document.getElementById('loadingIndicator');
const apiResult      = document.getElementById('apiResult');
const taskTemplate   = document.getElementById('taskTemplate');

/* ============================================================
   NOTIFICATIONS (#15)
   ============================================================ */
let notifTimeout = null;

function showNotification(message, type = 'default') {
  if (notifTimeout) clearTimeout(notifTimeout);
  notification.textContent = message;
  notification.className = `notification type-${type}`;
  notification.classList.remove('hidden');
  // Force reflow so the transition fires even on back-to-back calls
  void notification.offsetHeight;
  notification.classList.add('show');
  notifTimeout = setTimeout(() => {
    notification.classList.remove('show');
    setTimeout(() => notification.classList.add('hidden'), 250);
  }, 2500);
}

/* ============================================================
   COUNTERS (#14)
   ============================================================ */
function updateCounters() {
  const total   = tasks.length;
  const done    = tasks.filter(t => t.done).length;
  const pending = total - done;

  [cntTotal, cntPending, cntDone].forEach(el => {
    el.classList.remove('bump');
    void el.offsetHeight;
    el.classList.add('bump');
    setTimeout(() => el.classList.remove('bump'), 220);
  });

  cntTotal.textContent   = total;
  cntPending.textContent = pending;
  cntDone.textContent    = done;
}

/* ============================================================
   RENDER (#4)
   ============================================================ */
function render() {
  // Build filtered + searched list
  const visible = tasks.filter(task => {
    const catOk    = activeFilter === 'all' || task.category === activeFilter;
    const statOk   = activeStatus === 'all' ||
                     (activeStatus === 'done'    &&  task.done) ||
                     (activeStatus === 'pending' && !task.done);
    const searchOk = !searchQuery ||
                     task.text.toLowerCase().includes(searchQuery.toLowerCase());
    return catOk && statOk && searchOk;
  });

  // Clear existing task nodes (leave emptyState)
  const existing = taskList.querySelectorAll('.task-item');
  existing.forEach(el => el.remove());

  emptyState.classList.toggle('hidden', visible.length > 0);

  visible.forEach(task => {
    const node = buildTaskNode(task);
    taskList.appendChild(node);
  });

  updateCounters();
}

/* ============================================================
   BUILD TASK NODE (#4, #5, #6)
   ============================================================ */
function buildTaskNode(task) {
  // Clone template
  const clone = taskTemplate.content.cloneNode(true);
  const item  = clone.querySelector('.task-item');

  // Set attributes
  item.dataset.id   = task.id;
  item.dataset.cat  = task.category;
  item.dataset.done = task.done;

  // Populate meta
  item.querySelector('.task-id-badge').textContent = `#${String(task.id).padStart(3, '0')}`;
  item.querySelector('.task-cat-badge').textContent = task.category.toUpperCase();
  item.querySelector('.task-status-badge').textContent = task.done ? 'DONE' : 'PENDING';

  // Populate body
  const textSpan  = item.querySelector('.task-text');
  const editInput = item.querySelector('.task-edit-input');
  textSpan.textContent  = task.text;
  editInput.value       = task.text;

  // --- Complete toggle on body click (#3, #5, #6)
  item.querySelector('.task-body').addEventListener('click', function(event) {
    // Don't toggle if clicking the edit input itself
    if (event.target === editInput) return;   // #6 event.target
    toggleComplete(task.id);
  });

  // --- Double-click to edit (#9, #5)
  textSpan.addEventListener('dblclick', function(event) {
    event.stopPropagation();
    textSpan.classList.add('hidden');
    editInput.classList.remove('hidden');
    editInput.focus();
    editInput.select();
  });

  // --- Save edit on blur or Enter (#9, #5)
  editInput.addEventListener('blur', function() {
    saveEdit(task.id, editInput.value);
  });
  editInput.addEventListener('keydown', function(event) {
    if (event.key === 'Enter') {
      event.preventDefault();           // #7 preventDefault
      editInput.blur();
    }
    if (event.key === 'Escape') {
      editInput.value = task.text;      // discard
      editInput.blur();
    }
  });

  // --- Action buttons (#2, #3, #5, #6)
  item.querySelector('.action-complete').addEventListener('click', function(event) {
    event.stopPropagation();            // #6 event.target used in stopPropagation context
    toggleComplete(task.id);
  });
  item.querySelector('.action-delete').addEventListener('click', function(event) {
    event.stopPropagation();
    deleteTask(task.id);
  });

  // --- Timer (#17, #18)
  if (task.timerSeconds > 0) {
    const timerArea = item.querySelector('.task-timer-area');
    timerArea.classList.remove('hidden');

    // Initialize timer state if not already present
    if (!timers[task.id]) {
      timers[task.id] = {
        intervalId: null,
        remaining:  task.timerSeconds,
        total:      task.timerSeconds,
        running:    false
      };
    }

    const display = item.querySelector('.task-timer-display');
    updateTimerDisplay(display, timers[task.id].remaining);
    if (timers[task.id].running) display.classList.add('running');

    // Timer controls (#18, #5)
    item.querySelector('.task-timer-controls').addEventListener('click', function(event) {
      const action = event.target.dataset.action;   // #6 event.target
      if (!action) return;
      if (action === 'start') startTimer(task.id, display);
      if (action === 'pause') pauseTimer(task.id, display);
      if (action === 'reset') resetTimer(task.id, display);
    });
  }

  return clone;
}

/* ============================================================
   TASK OPERATIONS
   ============================================================ */

// #1 — Add task
function addTask(text, category, timerMinutes) {
  taskCounter++;
  const newTask = {
    id:           taskCounter,
    text:         text.trim(),
    category:     category,
    done:         false,
    timerSeconds: timerMinutes > 0 ? timerMinutes * 60 : 0,
    createdAt:    Date.now()
  };
  tasks.push(newTask);    // #4 array state
  render();
  showNotification(`TASK #${String(taskCounter).padStart(3,'0')} ADDED`, 'default');
}

// #2 — Delete task
function deleteTask(id) {
  // Stop timer if running
  if (timers[id]) {
    clearInterval(timers[id].intervalId);
    delete timers[id];
  }
  const idx = tasks.findIndex(t => t.id === id);
  if (idx === -1) return;
  tasks.splice(idx, 1);   // #4 mutate array
  render();
  showNotification(`TASK #${String(id).padStart(3,'0')} DELETED`, 'delete');
}

// #3 — Toggle complete
function toggleComplete(id) {
  const task = tasks.find(t => t.id === id);
  if (!task) return;
  task.done = !task.done;   // #4 mutate array
  render();
  const label = task.done ? 'COMPLETED' : 'REOPENED';
  const type  = task.done ? 'complete' : 'default';
  showNotification(`TASK #${String(id).padStart(3,'0')} ${label}`, type);
}

// #9 — Save inline edit
function saveEdit(id, newText) {
  const task = tasks.find(t => t.id === id);
  if (!task) return;
  const trimmed = newText.trim();
  if (!trimmed) return;         // don't save blank
  if (trimmed === task.text) {
    render(); return;
  }
  task.text = trimmed;
  render();
  showNotification(`TASK #${String(id).padStart(3,'0')} UPDATED`, 'default');
}

/* ============================================================
   TIMERS (#17, #18)
   ============================================================ */
function updateTimerDisplay(displayEl, seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  displayEl.textContent = `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
}

function startTimer(id, displayEl) {
  const t = timers[id];
  if (!t || t.running || t.remaining <= 0) return;
  t.running = true;
  displayEl.classList.add('running');
  displayEl.classList.remove('expired');

  t.intervalId = setInterval(() => {     // #17 setInterval
    t.remaining--;
    updateTimerDisplay(displayEl, t.remaining);
    if (t.remaining <= 0) {
      clearInterval(t.intervalId);       // #18 clearInterval
      t.intervalId = null;
      t.running = false;
      displayEl.classList.remove('running');
      displayEl.classList.add('expired');
      showNotification(`⏰ TIMER EXPIRED — TASK #${String(id).padStart(3,'0')}`, 'delete');
    }
  }, 1000);
}

function pauseTimer(id, displayEl) {
  const t = timers[id];
  if (!t || !t.running) return;
  clearInterval(t.intervalId);           // #18 clearInterval
  t.intervalId = null;
  t.running = false;
  displayEl.classList.remove('running');
}

function resetTimer(id, displayEl) {
  const t = timers[id];
  if (!t) return;
  clearInterval(t.intervalId);           // #18 clearInterval
  t.intervalId = null;
  t.running = false;
  t.remaining = t.total;
  displayEl.classList.remove('running', 'expired');
  updateTimerDisplay(displayEl, t.remaining);
}

/* ============================================================
   FORM SUBMIT (#1, #5, #7)
   ============================================================ */
taskForm.addEventListener('submit', function(event) {
  event.preventDefault();     // #7 preventDefault

  const text = taskInput.value.trim();
  if (!text) {
    taskInput.focus();
    showNotification('DESCRIPTION REQUIRED', 'delete');
    return;
  }

  const category     = categorySelect.value;
  const timerMinutes = parseFloat(timerInput.value) || 0;

  addTask(text, category, timerMinutes);

  // Reset form
  taskInput.value  = '';
  timerInput.value = '';
  taskInput.focus();
});

/* ============================================================
   DEBOUNCED SEARCH (#12, #13)
   ============================================================ */
function debounce(fn, delay) {      // #13 debounce pattern
  let timer;
  return function(...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delay);
  };
}

const handleSearch = debounce(function(event) {   // #12, #13
  searchQuery = event.target.value.trim();         // #6 event.target
  render();
}, 300);

searchInput.addEventListener('input', handleSearch);  // #5

/* ============================================================
   CATEGORY FILTER (#11, #5, #6)
   ============================================================ */
filterBtns.forEach(btn => {
  btn.addEventListener('click', function(event) {
    activeFilter = event.target.dataset.cat;       // #6 event.target
    filterBtns.forEach(b => b.classList.remove('active'));
    event.target.classList.add('active');
    render();
  });
});

/* ============================================================
   STATUS FILTER (#5, #6)
   ============================================================ */
statusBtns.forEach(btn => {
  btn.addEventListener('click', function(event) {
    activeStatus = event.target.dataset.status;    // #6 event.target
    statusBtns.forEach(b => b.classList.remove('active'));
    event.target.classList.add('active');
    render();
  });
});

/* ============================================================
   FETCH CATEGORIES FROM API (#19, #20, #21)
   ============================================================ */
fetchCatsBtn.addEventListener('click', fetchCategories);  // #5

async function fetchCategories() {    // #20 async/await
  loadingIndicator.classList.remove('hidden');   // #16 loading indicator
  apiResult.classList.add('hidden');
  fetchCatsBtn.disabled = true;

  try {                                           // #21 try/catch
    // Using JSONPlaceholder /posts as a stand-in to derive "topic" tags
    // (a real public API with no CORS issues)
    const response = await fetch('https://jsonplaceholder.typicode.com/posts?_limit=15');  // #19 fetch

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const posts = await response.json();    // #20 await

    // Derive unique category-like "topics" from post titles (first word, capitalised)
    const topics = [...new Set(
      posts.map(p => p.title.split(' ')[0].replace(/[^a-zA-Z]/g, '').toUpperCase())
           .filter(w => w.length > 2)
           .slice(0, 10)
    )];

    loadingIndicator.classList.add('hidden');
    apiResult.classList.remove('hidden');

    // Render clickable tags
    apiResult.innerHTML = '<div style="font-size:0.55rem;letter-spacing:.14em;color:var(--text-dim);margin-bottom:6px;">CLICK TO USE AS CATEGORY LABEL:</div>';
    topics.forEach(tag => {
      const span = document.createElement('span');
      span.className   = 'api-result-tag';
      span.textContent = tag;
      span.addEventListener('click', function() {        // #5
        categorySelect.value = 'general';  // default select; label shown separately
        taskInput.focus();
        showNotification(`TAG "${tag}" COPIED — ADD TO TASK NAME`, 'default');
        taskInput.value = (taskInput.value + ` [${tag}]`).trim();
      });
      apiResult.appendChild(span);
    });

    showNotification(`${topics.length} TAGS FETCHED FROM API`, 'default');

  } catch (error) {                              // #21 error handling
    loadingIndicator.classList.add('hidden');
    apiResult.classList.remove('hidden');
    apiResult.innerHTML = `<span style="color:var(--accent2);">ERROR: ${error.message}</span>`;
    showNotification('API FETCH FAILED — SEE PANEL', 'error');
  } finally {
    fetchCatsBtn.disabled = false;
  }
}

/* ============================================================
   INITIAL RENDER
   ============================================================ */
render();