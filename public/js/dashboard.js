// ==========================================
// 1. LOGIN GUARD & SESSION INITIALIZATION
// ==========================================
const currentUser = getUserSession();
if (!currentUser || !currentUser.user_id) {
    window.location.replace('login.html');
    throw new Error('Unauthorized access');
}

const welcomeUserEl = document.getElementById('welcomeUser');
if (welcomeUserEl) {
    welcomeUserEl.textContent = `Logged in as ${currentUser.full_name} (${currentUser.email})`;
}

const logoutBtnEl = document.getElementById('logoutBtn');
if (logoutBtnEl) {
    logoutBtnEl.addEventListener('click', logoutUser);
}

const taskForm = document.getElementById('taskForm');
const taskTableBody = document.getElementById('taskTableBody');
let allTasks = [];
let allCourses = [];
let allSessions = [];
let allNotifications = [];

let calendarMode = 'month'; // 'month' | 'week' | 'day'
let calendarAnchorDate = new Date();

const sectionTitles = {
    dashboardSection: 'Dashboard Overview',
    tasksSection: 'My Tasks',
    calendarSection: 'Academic Calendar',
    coursesSection: 'My Courses',
    scheduleSection: 'Study Schedule',
    progressSection: 'Progress Report',
    notificationsSection: 'Notifications',
    settingsSection: 'Profile & Settings'
};

// Switch active dashboard section and load relevant view data
function openSection(targetId) {
    document.querySelectorAll('.nav-item[data-section]').forEach((b) => {
        b.classList.toggle('active', b.dataset.section === targetId);
    });
    document.querySelectorAll('.app-section').forEach((sec) => {
        sec.style.display = sec.id === targetId ? 'block' : 'none';
    });
    const pageTitleEl = document.getElementById('pageTitle');
    if (pageTitleEl) {
        pageTitleEl.textContent = sectionTitles[targetId] || 'Dashboard';
    }

    if (targetId === 'calendarSection') renderCalendar();
    if (targetId === 'coursesSection') loadCourses();
    if (targetId === 'scheduleSection') loadStudySessions();
    if (targetId === 'notificationsSection') loadNotifications();
    if (targetId === 'progressSection') renderProgressReport();
    if (targetId === 'settingsSection') populateProfileForm();
}

document.querySelectorAll('.nav-item[data-section]').forEach((btn) => {
    btn.addEventListener('click', () => openSection(btn.dataset.section));
});

function getTodayDateString() {
    return new Date().toISOString().split('T')[0];
}

function isTaskOverdue(task) {
    if (task.status === 'Completed') return false;
    const dueStr = String(task.due_date || '').split('T')[0];
    return dueStr && dueStr < getTodayDateString();
}

/* ==================== 1 & 2. TASKS & DASHBOARD ==================== */
// Fetch all tasks for the logged-in user and refresh dependent views
async function loadTasks() {
    try {
        allTasks = await apiRequest(`/tasks/${currentUser.user_id}`);
        updateStatsAndProgress();
        renderDashboardRecent();
        renderProgressReport();
        applyFiltersAndSort();
        renderCalendar();
        renderCoursesTable();
    } catch (error) {
        showAlert(error.message, 'error');
    }
}

function updateStatsAndProgress() {
    const total = allTasks.length;
    const completed = allTasks.filter((t) => t.status === 'Completed').length;
    const overdue = allTasks.filter(isTaskOverdue).length;
    const pending = allTasks.filter((t) => t.status !== 'Completed').length;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;

    document.getElementById('statTotal').textContent = total;
    document.getElementById('statCompleted').textContent = completed;
    document.getElementById('statPending').textContent = pending;
    document.getElementById('statOverdue').textContent = overdue;
    document.getElementById('progressPercentText').textContent = `${pct}%`;
    document.getElementById('overallProgressBar').style.width = `${pct}%`;
}

function renderDashboardRecent() {
    const container = document.getElementById('dashboardRecentList');
    if (!container) return;

    if (!allTasks.length) {
        container.innerHTML = '<div class="empty-state">No academic tasks yet. Go to <strong>My Tasks</strong> to add your first task.</div>';
        return;
    }

    container.innerHTML = allTasks.slice(0, 6).map((t) => {
        const dueStr = String(t.due_date).split('T')[0];
        const badgeClass = t.status === 'Completed' ? 'badge-completed' : (isTaskOverdue(t) ? 'badge-overdue' : 'badge-pending');
        return `
            <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 0; border-bottom:1px solid var(--border); gap:10px; flex-wrap:wrap;">
                <div>
                    <strong>${escapeHtml(t.title)}</strong>
                    <span style="color:var(--text-muted); font-size:13px;"> — ${escapeHtml(t.course_code)} | Due: ${escapeHtml(dueStr)}</span>
                </div>
                <span class="badge ${badgeClass}">${escapeHtml(isTaskOverdue(t) ? 'Overdue' : t.status)}</span>
            </div>
        `;
    }).join('');
}

function applyFiltersAndSort() {
    const q = (document.getElementById('searchInput').value || '').trim().toLowerCase();
    const cat = document.getElementById('filterCategory').value;
    const prio = document.getElementById('filterPriority').value;
    const stat = document.getElementById('filterStatus').value;
    const due = document.getElementById('filterDueDate').value;
    const sortBy = document.getElementById('sortTasks').value;

    const filtered = allTasks.filter((t) => {
        const matchesQuery = !q ||
            (t.title || '').toLowerCase().includes(q) ||
            (t.course_name || '').toLowerCase().includes(q) ||
            (t.course_code || '').toLowerCase().includes(q);
        const matchesCat = !cat || t.category === cat;
        const matchesPrio = !prio || t.priority === prio;
        const matchesStat = !stat || t.status === stat;
        const matchesDue = !due || String(t.due_date).split('T')[0] === due;
        return matchesQuery && matchesCat && matchesPrio && matchesStat && matchesDue;
    });

    if (sortBy === 'newest') {
        filtered.sort((a, b) => b.task_id - a.task_id);
    } else if (sortBy === 'oldest') {
        filtered.sort((a, b) => a.task_id - b.task_id);
    } else {
        filtered.sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));
    }

    renderTaskTable(filtered);
}

['searchInput', 'filterCategory', 'filterPriority', 'filterStatus', 'filterDueDate', 'sortTasks'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
        el.addEventListener('input', applyFiltersAndSort);
        el.addEventListener('change', applyFiltersAndSort);
    }
});

const clearFiltersBtn = document.getElementById('clearFiltersBtn');
if (clearFiltersBtn) {
    clearFiltersBtn.addEventListener('click', () => {
        document.getElementById('searchInput').value = '';
        document.getElementById('filterCategory').value = '';
        document.getElementById('filterPriority').value = '';
        document.getElementById('filterStatus').value = '';
        document.getElementById('filterDueDate').value = '';
        document.getElementById('sortTasks').value = 'upcoming';
        applyFiltersAndSort();
    });
}

function renderTaskTable(tasks) {
    if (!taskTableBody) return;
    taskTableBody.innerHTML = '';
    if (!tasks.length) {
        taskTableBody.innerHTML = '<tr><td colspan="7"><div class="empty-state">No matching academic tasks found.</div></td></tr>';
        return;
    }

    tasks.forEach((task) => {
        const dueStr = String(task.due_date).split('T')[0];
        const prioClass = `badge-${String(task.priority || 'medium').toLowerCase()}`;

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>
                <strong>${escapeHtml(task.title)}</strong>
                ${isTaskOverdue(task) ? '<span class="badge badge-overdue" style="margin-left:6px;">Overdue</span>' : ''}
            </td>
            <td>${escapeHtml(task.course_code)}${task.course_name ? ` <small style="color:var(--text-muted);">(${escapeHtml(task.course_name)})</small>` : ''}</td>
            <td>${escapeHtml(task.category || 'Assignment')}</td>
            <td><span class="badge ${prioClass}">${escapeHtml(task.priority || 'Medium')}</span></td>
            <td>${escapeHtml(dueStr)}</td>
            <td>
                <select onchange="changeTaskStatus(${task.task_id}, this.value)" style="padding:4px 8px; border-radius:8px; border:1px solid var(--input-border); background:var(--surface-subtle); color:var(--text-main); font-size:12.5px; font-weight:600;">
                    <option value="Pending" ${task.status === 'Pending' ? 'selected' : ''}>Pending</option>
                    <option value="In Progress" ${task.status === 'In Progress' ? 'selected' : ''}>In Progress</option>
                    <option value="Completed" ${task.status === 'Completed' ? 'selected' : ''}>Completed</option>
                </select>
            </td>
            <td class="action-buttons no-print">
                <button type="button" class="btn btn-sm btn-outline" onclick="viewTaskDetails(${task.task_id})">Details</button>
                <button type="button" class="btn btn-sm btn-success" onclick="changeTaskStatus(${task.task_id}, 'Completed')">Done</button>
                <button type="button" class="btn btn-sm" onclick="populateEditForm(${task.task_id})">Edit</button>
                <button type="button" class="btn btn-sm btn-danger" onclick="confirmDeleteTask(${task.task_id})">Delete</button>
            </td>
        `;
        taskTableBody.appendChild(tr);
    });
}

if (taskForm) {
    taskForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        try {
            const editId = document.getElementById('editTaskId').value;
            const formData = new FormData();
            formData.append('user_id', currentUser.user_id);
            formData.append('title', document.getElementById('taskTitle').value.trim());
            formData.append('course_name', document.getElementById('courseName').value.trim());
            formData.append('course_code', document.getElementById('courseCode').value.trim());
            formData.append('description', document.getElementById('taskDescription').value.trim());
            formData.append('category', document.getElementById('taskCategory').value);
            formData.append('priority', document.getElementById('taskPriority').value);
            formData.append('start_date', document.getElementById('startDate').value);
            formData.append('due_date', document.getElementById('dueDate').value);
            formData.append('status', document.getElementById('taskStatus').value);
            formData.append('reminder_at', document.getElementById('reminderAt').value);

            const fileInput = document.getElementById('taskAttachment');
            if (fileInput && fileInput.files && fileInput.files[0]) {
                formData.append('attachment', fileInput.files[0]);
            }

            const res = await apiRequest(editId ? `/tasks/${editId}` : '/tasks', editId ? 'PUT' : 'POST', formData, true);
            showAlert(res.message, 'success');
            resetTaskForm();
            await loadTasks();
            await loadNotifications();
        } catch (error) {
            showAlert(error.message, 'error');
        }
    });
}

function populateEditForm(taskId) {
    const task = allTasks.find((t) => t.task_id === taskId);
    if (!task) return;

    openSection('tasksSection');
    document.getElementById('editTaskId').value = task.task_id;
    document.getElementById('taskTitle').value = task.title || '';
    document.getElementById('courseName').value = task.course_name || '';
    document.getElementById('courseCode').value = task.course_code || '';
    document.getElementById('taskDescription').value = task.description || '';
    document.getElementById('taskCategory').value = task.category || 'Assignment';
    document.getElementById('taskPriority').value = task.priority || 'Medium';
    document.getElementById('startDate').value = task.start_date ? String(task.start_date).split('T')[0] : '';
    document.getElementById('dueDate').value = task.due_date ? String(task.due_date).split('T')[0] : '';
    document.getElementById('taskStatus').value = task.status || 'Pending';
    document.getElementById('reminderAt').value = task.reminder_at ? String(task.reminder_at).slice(0, 16) : '';
    document.getElementById('formHeading').textContent = 'Edit Academic Task';
    document.getElementById('saveTaskBtn').textContent = 'Update Task';
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function changeTaskStatus(taskId, nextStatus) {
    const task = allTasks.find((t) => t.task_id === taskId);
    if (!task) return;
    try {
        await apiRequest(`/tasks/${taskId}`, 'PUT', {
            title: task.title,
            course_name: task.course_name || '',
            course_code: task.course_code,
            description: task.description || '',
            category: task.category || 'Assignment',
            priority: task.priority || 'Medium',
            start_date: task.start_date ? String(task.start_date).split('T')[0] : '',
            due_date: String(task.due_date).split('T')[0],
            status: nextStatus,
            reminder_at: task.reminder_at || ''
        });
        showAlert(`Status updated to ${nextStatus}.`, 'success');
        await loadTasks();
        await loadNotifications();
    } catch (error) {
        showAlert(error.message, 'error');
    }
}

function viewTaskDetails(taskId) {
    const task = allTasks.find((t) => t.task_id === taskId);
    if (!task) return;

    const attachmentHtml = task.attachment_path
        ? `<p style="margin-top:8px;"><strong>Attachment:</strong> <a href="${escapeHtml(task.attachment_path)}" target="_blank">Open Attached File</a></p>`
        : '<p style="margin-top:8px; color:var(--text-muted);"><strong>Attachment:</strong> None</p>';

    openModal(
        task.title,
        `
        <p><strong>Course:</strong> ${escapeHtml(task.course_code)} ${task.course_name ? `(${escapeHtml(task.course_name)})` : ''}</p>
        <p><strong>Category:</strong> ${escapeHtml(task.category || 'Assignment')} | <strong>Priority:</strong> ${escapeHtml(task.priority || 'Medium')}</p>
        <p><strong>Status:</strong> ${escapeHtml(task.status)}</p>
        <p><strong>Start Date:</strong> ${escapeHtml(task.start_date ? String(task.start_date).split('T')[0] : 'N/A')} | <strong>Due Date:</strong> ${escapeHtml(String(task.due_date).split('T')[0])}</p>
        <p><strong>Reminder:</strong> ${escapeHtml(task.reminder_at ? String(task.reminder_at).replace('T', ' ').slice(0, 16) : 'None')}</p>
        <p style="margin-top:10px;"><strong>Description:</strong><br>${escapeHtml(task.description || 'No description provided.')}</p>
        ${attachmentHtml}
        `
    );
}

function confirmDeleteTask(taskId) {
    const task = allTasks.find((t) => t.task_id === taskId);
    if (!task) return;

    openModal(
        'Confirm Delete',
        `
        <p>Are you sure you want to delete <strong>${escapeHtml(task.title)}</strong>?</p>
        <div style="display:flex; gap:10px; justify-content:flex-end; margin-top:16px;">
            <button type="button" class="btn btn-sm btn-outline" onclick="closeModal()">Cancel</button>
            <button type="button" class="btn btn-sm btn-danger" id="confirmDeleteBtn">Yes, Delete</button>
        </div>
        `
    );

    document.getElementById('confirmDeleteBtn').addEventListener('click', async () => {
        try {
            const res = await apiRequest(`/tasks/${taskId}`, 'DELETE');
            closeModal();
            showAlert(res.message, 'success');
            loadTasks();
        } catch (error) {
            closeModal();
            showAlert(error.message, 'error');
        }
    });
}

function resetTaskForm() {
    if (!taskForm) return;
    taskForm.reset();
    document.getElementById('editTaskId').value = '';
    document.getElementById('formHeading').textContent = 'Add New Academic Task';
    document.getElementById('saveTaskBtn').textContent = 'Add Task';
}

/* ==================== 3. CALENDAR VIEW ==================== */
function setCalendarMode(mode) {
    calendarMode = mode;
    ['Month', 'Week', 'Day'].forEach((label) => {
        const btn = document.getElementById(`calView${label}`);
        if (btn) {
            btn.className = label.toLowerCase() === mode ? 'btn btn-sm' : 'btn btn-sm btn-outline';
        }
    });
    renderCalendar();
}

document.getElementById('calViewMonth')?.addEventListener('click', () => setCalendarMode('month'));
document.getElementById('calViewWeek')?.addEventListener('click', () => setCalendarMode('week'));
document.getElementById('calViewDay')?.addEventListener('click', () => setCalendarMode('day'));

document.getElementById('calTodayBtn')?.addEventListener('click', () => {
    calendarAnchorDate = new Date();
    renderCalendar();
});

document.getElementById('calPrevBtn')?.addEventListener('click', () => {
    if (calendarMode === 'month') calendarAnchorDate.setMonth(calendarAnchorDate.getMonth() - 1);
    else if (calendarMode === 'week') calendarAnchorDate.setDate(calendarAnchorDate.getDate() - 7);
    else calendarAnchorDate.setDate(calendarAnchorDate.getDate() - 1);
    renderCalendar();
});

document.getElementById('calNextBtn')?.addEventListener('click', () => {
    if (calendarMode === 'month') calendarAnchorDate.setMonth(calendarAnchorDate.getMonth() + 1);
    else if (calendarMode === 'week') calendarAnchorDate.setDate(calendarAnchorDate.getDate() + 7);
    else calendarAnchorDate.setDate(calendarAnchorDate.getDate() + 1);
    renderCalendar();
});

function toIsoDate(d) {
    const yr = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const dy = String(d.getDate()).padStart(2, '0');
    return `${yr}-${mo}-${dy}`;
}

function renderCalendar() {
    const container = document.getElementById('calendarContainer');
    const header = document.getElementById('calendarHeaderLabel');
    if (!container || !header) return;

    const year = calendarAnchorDate.getFullYear();
    const month = calendarAnchorDate.getMonth();

    if (calendarMode === 'day') {
        const dateStr = toIsoDate(calendarAnchorDate);
        header.textContent = calendarAnchorDate.toDateString();
        const dayTasks = allTasks.filter((t) => String(t.due_date).split('T')[0] === dateStr);
        if (!dayTasks.length) {
            container.innerHTML = `<div class="empty-state">No tasks scheduled for ${dateStr}.</div>`;
            return;
        }
        container.innerHTML = dayTasks.map((t) => {
            const pClass = `prio-${String(t.priority || 'medium').toLowerCase()}`;
            return `<div class="cal-event ${pClass}" style="padding:10px; font-size:13.5px;" onclick="viewTaskDetails(${t.task_id})">${escapeHtml(t.course_code)} — ${escapeHtml(t.title)} (${escapeHtml(t.status)})</div>`;
        }).join('');
        return;
    }

    if (calendarMode === 'week') {
        const start = new Date(calendarAnchorDate);
        start.setDate(start.getDate() - start.getDay());
        const end = new Date(start);
        end.setDate(start.getDate() + 6);
        header.textContent = `Week: ${toIsoDate(start)} to ${toIsoDate(end)}`;

        let html = '<div class="calendar-grid">';
        for (let i = 0; i < 7; i++) {
            const cur = new Date(start);
            cur.setDate(start.getDate() + i);
            const iso = toIsoDate(cur);
            const dayTasks = allTasks.filter((t) => String(t.due_date).split('T')[0] === iso);
            html += `<div class="cal-day"><div class="cal-day-header">${cur.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</div>`;
            dayTasks.forEach((t) => {
                const pClass = `prio-${String(t.priority || 'medium').toLowerCase()}`;
                html += `<div class="cal-event ${pClass}" onclick="viewTaskDetails(${t.task_id})">${escapeHtml(t.title)}</div>`;
            });
            html += '</div>';
        }
        html += '</div>';
        container.innerHTML = html;
        return;
    }

    // Monthly mode
    header.textContent = calendarAnchorDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    let html = '<div class="calendar-grid">';
    dayNames.forEach((dn) => {
        html += `<div style="font-weight:700; text-align:center; font-size:12.5px; color:var(--text-muted);">${dn}</div>`;
    });

    for (let blank = 0; blank < firstDay; blank++) {
        html += '<div class="cal-day" style="opacity:0.4;"></div>';
    }

    for (let d = 1; d <= daysInMonth; d++) {
        const cur = new Date(year, month, d);
        const iso = toIsoDate(cur);
        const dayTasks = allTasks.filter((t) => String(t.due_date).split('T')[0] === iso);
        html += `<div class="cal-day"><div class="cal-day-header">${d}</div>`;
        dayTasks.forEach((t) => {
            const pClass = `prio-${String(t.priority || 'medium').toLowerCase()}`;
            html += `<div class="cal-event ${pClass}" title="${escapeHtml(t.title)}" onclick="viewTaskDetails(${t.task_id})">${escapeHtml(t.title)}</div>`;
        });
        html += '</div>';
    }
    html += '</div>';
    container.innerHTML = html;
}

/* ==================== 4. MY COURSES ==================== */
async function loadCourses() {
    try {
        allCourses = await apiRequest(`/courses/${currentUser.user_id}`);
        const datalist = document.getElementById('savedCourseCodes');
        if (datalist) {
            datalist.innerHTML = allCourses.map((c) => `<option value="${escapeHtml(c.course_code)}">${escapeHtml(c.course_name)}</option>`).join('');
        }
        renderCoursesTable();
    } catch (error) {
        showAlert(error.message, 'error');
    }
}

function renderCoursesTable() {
    const tbody = document.getElementById('coursesTableBody');
    if (!tbody) return;
    if (!allCourses.length) {
        tbody.innerHTML = '<tr><td colspan="6"><div class="empty-state">No courses added yet.</div></td></tr>';
        return;
    }

    tbody.innerHTML = allCourses.map((c) => {
        const count = allTasks.filter((t) => (t.course_code || '').toLowerCase() === (c.course_code || '').toLowerCase()).length;
        return `
            <tr>
                <td><strong>${escapeHtml(c.course_code)}</strong></td>
                <td>${escapeHtml(c.course_name)}</td>
                <td>${escapeHtml(c.instructor || '—')}</td>
                <td>${escapeHtml(c.semester || '—')}</td>
                <td><button type="button" class="btn btn-sm btn-outline" onclick="viewCourseTasks('${escapeHtml(c.course_code)}')">View (${count})</button></td>
                <td class="action-buttons">
                    <button type="button" class="btn btn-sm" onclick="editCourse(${c.course_id})">Edit</button>
                    <button type="button" class="btn btn-sm btn-danger" onclick="deleteCourse(${c.course_id})">Delete</button>
                </td>
            </tr>
        `;
    }).join('');
}

const courseForm = document.getElementById('courseForm');
if (courseForm) {
    courseForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const editId = document.getElementById('editCourseId').value;
        const payload = {
            user_id: currentUser.user_id,
            course_name: document.getElementById('cName').value.trim(),
            course_code: document.getElementById('cCode').value.trim(),
            instructor: document.getElementById('cInstructor').value.trim(),
            semester: document.getElementById('cSemester').value.trim()
        };

        try {
            const res = await apiRequest(editId ? `/courses/${editId}` : '/courses', editId ? 'PUT' : 'POST', payload);
            showAlert(res.message, 'success');
            resetCourseForm();
            loadCourses();
        } catch (error) {
            showAlert(error.message, 'error');
        }
    });
}

function editCourse(courseId) {
    const c = allCourses.find((item) => item.course_id === courseId);
    if (!c) return;
    document.getElementById('editCourseId').value = c.course_id;
    document.getElementById('cName').value = c.course_name;
    document.getElementById('cCode').value = c.course_code;
    document.getElementById('cInstructor').value = c.instructor || '';
    document.getElementById('cSemester').value = c.semester || '';
    document.getElementById('courseFormHeading').textContent = 'Edit Course';
    document.getElementById('saveCourseBtn').textContent = 'Update Course';
}

async function deleteCourse(courseId) {
    try {
        const res = await apiRequest(`/courses/${courseId}`, 'DELETE');
        showAlert(res.message, 'success');
        loadCourses();
    } catch (error) {
        showAlert(error.message, 'error');
    }
}

function viewCourseTasks(courseCode) {
    const related = allTasks.filter((t) => (t.course_code || '').toLowerCase() === courseCode.toLowerCase());
    if (!related.length) {
        openModal(`Tasks for ${courseCode}`, '<p>No tasks linked to this course code yet.</p>');
        return;
    }
    openModal(
        `Tasks for ${courseCode}`,
        related.map((t) => `<p style="padding:6px 0; border-bottom:1px solid var(--border);"><strong>${escapeHtml(t.title)}</strong> — Due: ${escapeHtml(String(t.due_date).split('T')[0])} (${escapeHtml(t.status)})</p>`).join('')
    );
}

function resetCourseForm() {
    if (!courseForm) return;
    courseForm.reset();
    document.getElementById('editCourseId').value = '';
    document.getElementById('courseFormHeading').textContent = 'Add New Course';
    document.getElementById('saveCourseBtn').textContent = 'Add Course';
}

/* ==================== 5. STUDY SCHEDULE ==================== */
async function loadStudySessions() {
    try {
        allSessions = await apiRequest(`/study-sessions/${currentUser.user_id}`);
        renderStudySessions();
    } catch (error) {
        showAlert(error.message, 'error');
    }
}

function renderStudySessions() {
    const tbody = document.getElementById('studyTableBody');
    const filterDay = document.getElementById('filterStudyDay')?.value || '';
    if (!tbody) return;

    const doneCount = allSessions.filter((s) => s.is_completed).length;
    const summaryEl = document.getElementById('studyCompletionSummary');
    if (summaryEl) {
        summaryEl.textContent = `${doneCount}/${allSessions.length} Completed`;
    }

    const list = filterDay ? allSessions.filter((s) => s.day_of_week === filterDay) : allSessions;
    if (!list.length) {
        tbody.innerHTML = '<tr><td colspan="6"><div class="empty-state">No study sessions scheduled.</div></td></tr>';
        return;
    }

    tbody.innerHTML = list.map((s) => `
        <tr>
            <td><strong>${escapeHtml(s.day_of_week)}</strong>${s.session_date ? `<br><small style="color:var(--text-muted);">${escapeHtml(String(s.session_date).split('T')[0])}</small>` : ''}</td>
            <td>${escapeHtml(String(s.start_time).slice(0, 5))} - ${escapeHtml(String(s.end_time).slice(0, 5))}</td>
            <td>${escapeHtml(s.subject)}</td>
            <td>${escapeHtml(s.description || '—')}</td>
            <td><span class="badge ${s.is_completed ? 'badge-completed' : 'badge-pending'}">${s.is_completed ? 'Completed' : 'Planned'}</span></td>
            <td class="action-buttons">
                <button type="button" class="btn btn-sm btn-success" onclick="toggleStudySession(${s.session_id})">${s.is_completed ? 'Undo' : 'Complete'}</button>
                <button type="button" class="btn btn-sm btn-danger" onclick="deleteStudySession(${s.session_id})">Delete</button>
            </td>
        </tr>
    `).join('');
}

document.getElementById('filterStudyDay')?.addEventListener('change', renderStudySessions);

const studyForm = document.getElementById('studyForm');
if (studyForm) {
    studyForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
            const res = await apiRequest('/study-sessions', 'POST', {
                user_id: currentUser.user_id,
                subject: document.getElementById('studySubject').value.trim(),
                day_of_week: document.getElementById('studyDay').value,
                session_date: document.getElementById('studyDate').value,
                start_time: document.getElementById('studyStart').value,
                end_time: document.getElementById('studyEnd').value,
                description: document.getElementById('studyDesc').value.trim()
            });
            showAlert(res.message, 'success');
            studyForm.reset();
            loadStudySessions();
        } catch (error) {
            showAlert(error.message, 'error');
        }
    });
}

async function toggleStudySession(sessionId) {
    try {
        await apiRequest(`/study-sessions/${sessionId}/toggle`, 'PATCH');
        loadStudySessions();
    } catch (error) {
        showAlert(error.message, 'error');
    }
}

async function deleteStudySession(sessionId) {
    try {
        const res = await apiRequest(`/study-sessions/${sessionId}`, 'DELETE');
        showAlert(res.message, 'success');
        loadStudySessions();
    } catch (error) {
        showAlert(error.message, 'error');
    }
}

/* ==================== 6. PROGRESS REPORT ==================== */
function renderProgressReport() {
    const total = allTasks.length;
    const completedTasks = allTasks.filter((t) => t.status === 'Completed');
    const pendingCount = total - completedTasks.length;
    const pct = total ? Math.round((completedTasks.length / total) * 100) : 0;

    const now = new Date();
    const weekAgo = new Date();
    weekAgo.setDate(now.getDate() - 7);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const weeklyDone = completedTasks.filter((t) => new Date(t.due_date) >= weekAgo).length;
    const monthlyDone = completedTasks.filter((t) => new Date(t.due_date) >= monthStart).length;

    const repPctEl = document.getElementById('repOverallPct');
    const repCompPendEl = document.getElementById('repCompVsPend');
    const repWeeklyEl = document.getElementById('repWeeklyCount');
    const repMonthlyEl = document.getElementById('repMonthlyCount');

    if (repPctEl) repPctEl.textContent = `${pct}%`;
    if (repCompPendEl) repCompPendEl.textContent = `${completedTasks.length} / ${pendingCount}`;
    if (repWeeklyEl) repWeeklyEl.textContent = weeklyDone;
    if (repMonthlyEl) repMonthlyEl.textContent = monthlyDone;

    // Graphical bars for statuses & priorities
    const chartBox = document.getElementById('statusChartContainer');
    if (chartBox) {
        const categories = [
            { label: 'Completed Tasks', count: completedTasks.length, color: '#16a34a' },
            { label: 'In Progress Tasks', count: allTasks.filter((t) => t.status === 'In Progress').length, color: '#2563eb' },
            { label: 'Pending Tasks', count: allTasks.filter((t) => t.status === 'Pending').length, color: '#d97706' },
            { label: 'High Priority Tasks', count: allTasks.filter((t) => t.priority === 'High').length, color: '#dc2626' }
        ];
        chartBox.innerHTML = categories.map((item) => {
            const barPct = total ? Math.round((item.count / total) * 100) : 0;
            return `
                <div style="margin-bottom:12px;">
                    <div style="display:flex; justify-content:space-between; font-size:13.5px; font-weight:600;">
                        <span>${item.label}</span>
                        <span>${item.count} (${barPct}%)</span>
                    </div>
                    <div class="progress-track">
                        <div style="height:100%; width:${barPct}%; background:${item.color}; transition:width 0.3s ease;"></div>
                    </div>
                </div>
            `;
        }).join('');
    }

    // Course-wise breakdown
    const courseBox = document.getElementById('courseProgressList');
    if (!courseBox) return;
    if (!total) {
        courseBox.innerHTML = '<div class="empty-state">Add tasks to see course-wise progress.</div>';
        return;
    }

    const map = new Map();
    allTasks.forEach((t) => {
        const code = t.course_code || 'General';
        if (!map.has(code)) map.set(code, { total: 0, completed: 0 });
        const item = map.get(code);
        item.total++;
        if (t.status === 'Completed') item.completed++;
    });

    courseBox.innerHTML = Array.from(map.entries()).map(([code, data]) => {
        const cPct = Math.round((data.completed / data.total) * 100);
        return `
            <div style="margin-bottom: 14px;">
                <div style="display:flex; justify-content:space-between; font-size:14px; font-weight:600;">
                    <span>${escapeHtml(code)}</span>
                    <span>${data.completed}/${data.total} (${cPct}%)</span>
                </div>
                <div class="progress-track">
                    <div style="height:100%; width:${cPct}%; background:var(--primary); transition:width 0.3s ease;"></div>
                </div>
            </div>
        `;
    }).join('');
}

/* ==================== 7. NOTIFICATIONS ==================== */
async function loadNotifications() {
    try {
        allNotifications = await apiRequest(`/notifications/${currentUser.user_id}`);
        renderNotifications();
    } catch (error) {
        showAlert(error.message, 'error');
    }
}

function renderNotifications() {
    const listBox = document.getElementById('notificationsList');
    const badgeEl = document.getElementById('unreadNotifBadge');

    const unreadCount = allNotifications.filter((n) => !n.is_read).length;
    if (badgeEl) {
        badgeEl.textContent = unreadCount;
        badgeEl.style.display = unreadCount > 0 ? 'inline-block' : 'none';
    }

    if (!listBox) return;
    if (!allNotifications.length) {
        listBox.innerHTML = '<div class="empty-state">No notifications yet.</div>';
        return;
    }

    listBox.innerHTML = allNotifications.map((n) => `
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; padding:12px; border-bottom:1px solid var(--border); opacity:${n.is_read ? '0.65' : '1'};">
            <div>
                <strong>${escapeHtml(n.title || 'Notification')}</strong>
                <div style="font-size:13.5px; color:var(--text-muted); margin-top:4px;">${escapeHtml(n.message || '')}</div>
            </div>
            <div class="action-buttons">
                ${!n.is_read ? `<button type="button" class="btn btn-sm btn-outline" onclick="markNotificationRead(${n.notification_id})">Mark Read</button>` : ''}
                <button type="button" class="btn btn-sm btn-danger" onclick="deleteNotification(${n.notification_id})">Delete</button>
            </div>
        </div>
    `).join('');
}

async function markNotificationRead(notificationId) {
    try {
        await apiRequest(`/notifications/${notificationId}/read`, 'PATCH');
        loadNotifications();
    } catch (error) {
        showAlert(error.message, 'error');
    }
}

async function markAllNotificationsRead() {
    try {
        await apiRequest(`/notifications/read-all/${currentUser.user_id}`, 'PATCH');
        loadNotifications();
    } catch (error) {
        showAlert(error.message, 'error');
    }
}

async function deleteNotification(notificationId) {
    try {
        await apiRequest(`/notifications/${notificationId}`, 'DELETE');
        loadNotifications();
    } catch (error) {
        showAlert(error.message, 'error');
    }
}

/* ==================== 8. PROFILE & SETTINGS ==================== */
function populateProfileForm() {
    const nameInput = document.getElementById('profileFullName');
    const emailInput = document.getElementById('profileEmail');
    const phoneInput = document.getElementById('profilePhone');
    const dobInput = document.getElementById('profileDob');

    if (nameInput) nameInput.value = currentUser.full_name || '';
    if (emailInput) emailInput.value = currentUser.email || '';
    if (phoneInput) phoneInput.value = currentUser.phone || '';
    if (dobInput && currentUser.dob) dobInput.value = String(currentUser.dob).split('T')[0];
}

const profileForm = document.getElementById('profileForm');
if (profileForm) {
    profileForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
            const payload = {
                full_name: document.getElementById('profileFullName').value.trim(),
                phone: document.getElementById('profilePhone').value.trim(),
                dob: document.getElementById('profileDob').value
            };
            const res = await apiRequest(`/users/${currentUser.user_id}`, 'PUT', payload);
            const updatedUser = { ...currentUser, ...payload };
            saveUserSession(updatedUser);
            if (welcomeUserEl) {
                welcomeUserEl.textContent = `Logged in as ${updatedUser.full_name} (${updatedUser.email})`;
            }
            showAlert(res.message || 'Profile updated successfully.', 'success');
        } catch (error) {
            showAlert(error.message, 'error');
        }
    });
}

/* ==================== MODAL & INITIAL LOAD ==================== */
function openModal(title, bodyHtml) {
    const modal = document.getElementById('infoModal');
    if (!modal) return;
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = bodyHtml;
    modal.classList.add('open');
}

function closeModal() {
    const modal = document.getElementById('infoModal');
    if (modal) modal.classList.remove('open');
}

document.addEventListener('DOMContentLoaded', () => {
    loadTasks();
    loadCourses();
    loadNotifications();
});