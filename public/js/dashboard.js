const currentUser = getUserSession();
if (!currentUser) {
    window.location.href = 'login.html';
}

document.getElementById('welcomeUser').textContent = `Logged in as ${currentUser.full_name} (${currentUser.email})`;
document.getElementById('logoutBtn').addEventListener('click', logoutUser);

const taskForm = document.getElementById('taskForm');
const taskTableBody = document.getElementById('taskTableBody');
let allTasks = [];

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

// Navigation switching
document.querySelectorAll('.nav-item[data-section]').forEach((btn) => {
    btn.addEventListener('click', () => {
        const targetId = btn.dataset.section;
        document.querySelectorAll('.nav-item[data-section]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');

        document.querySelectorAll('.app-section').forEach((sec) => {
            sec.style.display = sec.id === targetId ? 'block' : 'none';
        });
        document.getElementById('pageTitle').textContent = sectionTitles[targetId] || 'Dashboard';

        if (typeof onSectionChanged === 'function') {
            onSectionChanged(targetId);
        }
    });
});

function getTodayDateString() {
    return new Date().toISOString().split('T')[0];
}

function isTaskOverdue(task) {
    if (task.status === 'Completed') return false;
    const dueStr = String(task.due_date || '').split('T')[0];
    return dueStr && dueStr < getTodayDateString();
}

async function loadTasks() {
    try {
        allTasks = await apiRequest(`/tasks/${currentUser.user_id}`);
        updateStatsAndProgress();
        renderDashboardRecent();
        renderCourseProgress();
        applyFiltersAndSort();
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

    const upcoming = allTasks.slice(0, 5);
    container.innerHTML = upcoming.map((t) => {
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

function renderCourseProgress() {
    const container = document.getElementById('courseProgressList');
    if (!container) return;

    if (!allTasks.length) {
        container.innerHTML = '<div class="empty-state">Add tasks to see course-wise progress.</div>';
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

    container.innerHTML = Array.from(map.entries()).map(([code, data]) => {
        const pct = Math.round((data.completed / data.total) * 100);
        return `
            <div style="margin-bottom: 14px;">
                <div style="display:flex; justify-content:space-between; font-size:14px; font-weight:600;">
                    <span>${escapeHtml(code)} (${data.completed}/${data.total} completed)</span>
                    <span>${pct}%</span>
                </div>
                <div class="progress-track">
                    <div class="progress-fill" style="width:${pct}%;"></div>
                </div>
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

    let filtered = allTasks.filter((t) => {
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
    if (el) el.addEventListener('input', applyFiltersAndSort);
    if (el) el.addEventListener('change', applyFiltersAndSort);
});

document.getElementById('clearFiltersBtn').addEventListener('click', () => {
    document.getElementById('searchInput').value = '';
    document.getElementById('filterCategory').value = '';
    document.getElementById('filterPriority').value = '';
    document.getElementById('filterStatus').value = '';
    document.getElementById('filterDueDate').value = '';
    document.getElementById('sortTasks').value = 'upcoming';
    applyFiltersAndSort();
});

function renderTaskTable(tasks) {
    taskTableBody.innerHTML = '';
    if (!tasks.length) {
        taskTableBody.innerHTML = '<tr><td colspan="7"><div class="empty-state">No matching academic tasks found.</div></td></tr>';
        return;
    }

    tasks.forEach((task) => {
        const dueStr = String(task.due_date).split('T')[0];
        const statusClass = task.status === 'Completed'
            ? 'badge-completed'
            : (task.status === 'In Progress' ? 'badge-progress' : 'badge-pending');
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
            <td><span class="badge ${statusClass}">${escapeHtml(task.status)}</span></td>
            <td class="action-buttons no-print">
                <button type="button" class="btn btn-sm btn-outline" onclick="viewTaskDetails(${task.task_id})">Details</button>
                <button type="button" class="btn btn-sm btn-success" onclick="markCompleted(${task.task_id})">Complete</button>
                <button type="button" class="btn btn-sm" onclick="populateEditForm(${task.task_id})">Edit</button>
                <button type="button" class="btn btn-sm btn-danger" onclick="confirmDeleteTask(${task.task_id})">Delete</button>
            </td>
        `;
        taskTableBody.appendChild(tr);
    });
}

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
        if (fileInput.files && fileInput.files[0]) {
            formData.append('attachment', fileInput.files[0]);
        }

        const endpoint = editId ? `/tasks/${editId}` : '/tasks';
        const method = editId ? 'PUT' : 'POST';
        const res = await apiRequest(endpoint, method, formData, true);

        showAlert(res.message, 'success');
        resetTaskForm();
        loadTasks();
    } catch (error) {
        showAlert(error.message, 'error');
    }
});

function populateEditForm(taskId) {
    const task = allTasks.find((t) => t.task_id === taskId);
    if (!task) return;

    document.querySelector('.nav-item[data-section="tasksSection"]').click();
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

async function markCompleted(taskId) {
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
            status: 'Completed',
            reminder_at: task.reminder_at || ''
        });
        showAlert('Task marked as Completed!', 'success');
        loadTasks();
    } catch (error) {
        showAlert(error.message, 'error');
    }
}

function viewTaskDetails(taskId) {
    const task = allTasks.find((t) => t.task_id === taskId);
    if (!task) return;

    const attachmentHtml = task.attachment_path
        ? `<p style="margin-top:8px;"><strong>Attachment:</strong> <a href="${escapeHtml(task.attachment_path)}" target="_blank">Download / View File</a></p>`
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

function openModal(title, htmlContent) {
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = htmlContent;
    document.getElementById('appModal').classList.add('open');
}

function closeModal() {
    document.getElementById('appModal').classList.remove('open');
}

function closeModalOnBackdrop(event) {
    if (event.target.id === 'appModal') closeModal();
}

function resetTaskForm() {
    taskForm.reset();
    document.getElementById('editTaskId').value = '';
    document.getElementById('formHeading').textContent = 'Add New Academic Task';
    document.getElementById('saveTaskBtn').textContent = 'Add Task';
}

loadTasks();