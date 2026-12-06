if (getUserSession()) {
    window.location.href = 'index.html';
}

const loginForm = document.getElementById('loginForm');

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