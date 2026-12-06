const API_BASE_URL = 'http://localhost:3000/api';

async function apiRequest(endpoint, method = 'GET', bodyData = null, isFormData = false) {
    const options = { method };

    if (bodyData) {
        if (isFormData) {
            options.body = bodyData;
        } else {
            options.headers = { 'Content-Type': 'application/json' };
            options.body = JSON.stringify(bodyData);
        }
    }

    const response = await fetch(`${API_BASE_URL}${endpoint}`, options);
    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || 'Something went wrong');
    }
    return data;
}

function showAlert(message, type = 'error') {
    const box = document.getElementById('messageBox');
    if (!box) return;
    box.textContent = message;
    box.className = `alert alert-${type}`;
    clearTimeout(showAlert._timer);
    showAlert._timer = setTimeout(() => {
        box.className = 'alert';
        box.textContent = '';
    }, 4500);
}

function saveUserSession(user) {
    localStorage.setItem('cse3200_user', JSON.stringify(user));
}

function getUserSession() {
    const raw = localStorage.getItem('cse3200_user');
    return raw ? JSON.parse(raw) : null;
}

function logoutUser() {
    localStorage.removeItem('cse3200_user');
    window.location.href = 'login.html';
}

function applySavedTheme() {
    const theme = localStorage.getItem('cse3200_theme') || 'light';
    document.body.classList.toggle('dark-mode', theme === 'dark');
    const toggleBtn = document.getElementById('themeToggleBtn');
    if (toggleBtn) {
        toggleBtn.textContent = theme === 'dark' ? 'Light Mode' : 'Dark Mode';
    }
}

function toggleTheme() {
    const isDark = document.body.classList.toggle('dark-mode');
    localStorage.setItem('cse3200_theme', isDark ? 'dark' : 'light');
    const toggleBtn = document.getElementById('themeToggleBtn');
    if (toggleBtn) {
        toggleBtn.textContent = isDark ? 'Light Mode' : 'Dark Mode';
    }
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text ?? '';
    return div.innerHTML;
}

document.addEventListener('DOMContentLoaded', applySavedTheme);