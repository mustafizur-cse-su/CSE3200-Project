const API_BASE_URL = 'http://localhost:3000/api';

async function apiRequest(endpoint, method = 'GET', bodyData = null) {
    const options = {
        method,
        headers: { 'Content-Type': 'application/json' }
    };
    if (bodyData) {
        options.body = JSON.stringify(bodyData);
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