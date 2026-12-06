// Route Guard: Prevent unauthenticated access to the application
const currentUser = getUserSession();
if (!currentUser) {
    window.location.href = 'login.html';
}

document.getElementById('welcomeUser').textContent = `Hi, ${currentUser.full_name}`;
document.getElementById('logoutBtn').addEventListener('click', logoutUser);

const taskForm = document.getElementById('taskForm');
const taskTableBody = document.getElementById('taskTableBody');
let allTasks = [];

/**
 * READ: Fetches and renders all tasks belonging to the logged-in user
 */
async function loadTasks() {
    try {
        allTasks = await apiRequest(`/tasks/${currentUser.user_id}`);
        renderTaskTable(allTasks);
    } catch (error) {
        showAlert(error.message, 'error');
    }
}

/**
 * Renders task rows dynamically into the HTML table
 */
function renderTaskTable(tasks) {
    taskTableBody.innerHTML = '';
    if (tasks.length === 0) {
        taskTableBody.innerHTML = '<tr><td colspan="5">No tasks added yet.</td></tr>';
        return;
    }

    tasks.forEach((task) => {
        const formattedDate = task.due_date.split('T')[0];
        const statusClass = task.status === 'Completed' ? 'badge-completed' : 'badge-pending';

        const row = document.createElement('tr');
        row.innerHTML = `
            <td>${task.title}</td>
            <td>${task.course_code}</td>
            <td>${formattedDate}</td>
            <td><span class="badge ${statusClass}">${task.status}</span></td>
            <td>
                <button class="btn btn-sm btn-success" onclick="toggleStatus(${task.task_id})">Toggle</button>
                <button class="btn btn-sm" onclick="populateEditForm(${task.task_id})">Edit</button>
                <button class="btn btn-sm btn-danger" onclick="deleteTask(${task.task_id})">Delete</button>
            </td>
        `;
        taskTableBody.appendChild(row);
    });
}

/**
 * CREATE & UPDATE: Submits new task or saves edits to an existing task
 */
taskForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
        const editId = document.getElementById('editTaskId').value;
        const payload = {
            user_id: currentUser.user_id,
            title: document.getElementById('taskTitle').value.trim(),
            course_code: document.getElementById('courseCode').value.trim(),
            due_date: document.getElementById('dueDate').value,
            status: 'Pending'
        };

        if (editId) {
            const existing = allTasks.find((t) => t.task_id == editId);
            payload.status = existing ? existing.status : 'Pending';
            const res = await apiRequest(`/tasks/${editId}`, 'PUT', payload);
            showAlert(res.message, 'success');
        } else {
            const res = await apiRequest('/tasks', 'POST', payload);
            showAlert(res.message, 'success');
        }

        resetForm();
        loadTasks();
    } catch (error) {
        showAlert(error.message, 'error');
    }
});

/**
 * Fills the form with selected task details for editing
 */
function populateEditForm(taskId) {
    const task = allTasks.find((t) => t.task_id === taskId);
    if (!task) return;

    document.getElementById('editTaskId').value = task.task_id;
    document.getElementById('taskTitle').value = task.title;
    document.getElementById('courseCode').value = task.course_code;
    document.getElementById('dueDate').value = task.due_date.split('T')[0];
    document.getElementById('formHeading').textContent = 'Edit Task';
    document.getElementById('saveTaskBtn').textContent = 'Update Task';
}

/**
 * UPDATE: Toggles task status between Pending and Completed
 */
async function toggleStatus(taskId) {
    try {
        const task = allTasks.find((t) => t.task_id === taskId);
        if (!task) return;

        const updatedStatus = task.status === 'Pending' ? 'Completed' : 'Pending';
        await apiRequest(`/tasks/${taskId}`, 'PUT', {
            title: task.title,
            course_code: task.course_code,
            status: updatedStatus,
            due_date: task.due_date.split('T')[0]
        });

        loadTasks();
    } catch (error) {
        showAlert(error.message, 'error');
    }
}

/**
 * DELETE: Deletes a task by ID
 */
async function deleteTask(taskId) {
    try {
        const res = await apiRequest(`/tasks/${taskId}`, 'DELETE');
        showAlert(res.message, 'success');
        loadTasks();
    } catch (error) {
        showAlert(error.message, 'error');
    }
}

/**
 * Resets the task form back to Create mode
 */
function resetForm() {
    taskForm.reset();
    document.getElementById('editTaskId').value = '';
    document.getElementById('formHeading').textContent = 'Add New Academic Task';
    document.getElementById('saveTaskBtn').textContent = 'Add Task';
}

// Initial load
loadTasks();