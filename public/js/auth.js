// Redirect already logged-in users directly to the dashboard
if (getUserSession()) {
    window.location.href = 'index.html';
}

const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');

/**
 * Handles user login form submission
 */
if (loginForm) {
    loginForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        try {
            const email = document.getElementById('loginEmail').value.trim();
            const password = document.getElementById('loginPassword').value;

            const result = await apiRequest('/login', 'POST', { email, password });
            saveUserSession(result.user);
            window.location.href = 'index.html';
        } catch (error) {
            showAlert(error.message, 'error');
        }
    });
}

/**
 * Handles new user registration form submission
 */
if (registerForm) {
    registerForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        try {
            const full_name = document.getElementById('regName').value.trim();
            const email = document.getElementById('regEmail').value.trim();
            const password = document.getElementById('regPassword').value;

            const result = await apiRequest('/register', 'POST', { full_name, email, password });
            showAlert(result.message, 'success');
            registerForm.reset();
        } catch (error) {
            showAlert(error.message, 'error');
        }
    });
}