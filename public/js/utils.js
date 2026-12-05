const API_BASE_URL = 'http://localhost:3000/api';

/**
 * Reusable helper function to make HTTP requests with error handling (DRY principle)
 */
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

/**
 * Displays feedback alerts (success or error) in the UI
 */
function showAlert(message, type = 'error') {
    const box = document.getElementById('messageBox');
    if (!box) return;
    box.textContent = message;
    box.className = `alert alert-${type}`;
}

/**
 * Saves logged-in user session into localStorage for cross-page persistence
 */
function saveUserSession(user) {
    localStorage.setItem('cse3200_user', JSON.stringify(user));
}

/**
 * Retrieves current logged-in user from localStorage
 */
function getUserSession() {
    const raw = localStorage.getItem('cse3200_user');
    return raw ? JSON.parse(raw) : null;
}

/**
 * Clears session and redirects unauthenticated users to login page
 */
function logoutUser() {
    localStorage.removeItem('cse3200_user');
    window.location.href = 'login.html';
}