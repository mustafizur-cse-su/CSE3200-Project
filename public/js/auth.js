if (getUserSession()) {
    window.location.href = 'index.html';
}

const loginForm = document.getElementById('loginForm');

if (loginForm) {
    const emailInput = document.getElementById('loginEmail');
    const passwordInput = document.getElementById('loginPassword');
    const rememberMeInput = document.getElementById('rememberMe');
    const toggleLoginPassBtn = document.getElementById('toggleLoginPass');

    // Remember Me: load saved email
    const savedEmail = localStorage.getItem('cse3200_remembered_email');
    if (savedEmail && emailInput) {
        emailInput.value = savedEmail;
        if (rememberMeInput) rememberMeInput.checked = true;
    }

    // Show / Hide Password on Login form
    if (toggleLoginPassBtn && passwordInput) {
        toggleLoginPassBtn.addEventListener('click', () => {
            const isPassword = passwordInput.type === 'password';
            passwordInput.type = isPassword ? 'text' : 'password';
            toggleLoginPassBtn.textContent = isPassword ? 'Hide' : 'Show';
        });
    }

    // Show / Hide Password on Reset form
    const toggleResetPassBtn = document.getElementById('toggleResetPass');
    const newResetPasswordInput = document.getElementById('newResetPassword');
    if (toggleResetPassBtn && newResetPasswordInput) {
        toggleResetPassBtn.addEventListener('click', () => {
            const isPassword = newResetPasswordInput.type === 'password';
            newResetPasswordInput.type = isPassword ? 'text' : 'password';
            toggleResetPassBtn.textContent = isPassword ? 'Hide' : 'Show';
        });
    }

    // Login submit
    loginForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        try {
            const email = emailInput.value.trim();
            const password = passwordInput.value;

            const result = await apiRequest('/login', 'POST', { email, password });

            if (rememberMeInput && rememberMeInput.checked) {
                localStorage.setItem('cse3200_remembered_email', email);
            } else {
                localStorage.removeItem('cse3200_remembered_email');
            }

            saveUserSession(result.user);
            window.location.href = 'index.html';
        } catch (error) {
            showAlert(error.message, 'error');
        }
    });

    // Forgot Password Modal & OTP Reset
    const resetModal = document.getElementById('resetModal');
    const openResetModalBtn = document.getElementById('openResetModalBtn');
    const closeResetModalBtn = document.getElementById('closeResetModalBtn');
    const sendResetOtpForm = document.getElementById('sendResetOtpForm');
    const confirmResetForm = document.getElementById('confirmResetForm');
    const resetAlertBox = document.getElementById('resetAlertBox');

    function setResetAlert(msg, type = 'error') {
        if (!resetAlertBox) return;
        resetAlertBox.textContent = msg;
        resetAlertBox.className = `alert alert-${type}`;
    }

    if (openResetModalBtn && resetModal) {
        openResetModalBtn.addEventListener('click', () => {
            if (resetAlertBox) {
                resetAlertBox.textContent = '';
                resetAlertBox.className = 'alert';
            }
            if (confirmResetForm) confirmResetForm.style.display = 'none';
            const resetEmailInput = document.getElementById('resetEmail');
            if (resetEmailInput && emailInput) {
                resetEmailInput.value = emailInput.value.trim();
            }
            resetModal.classList.add('open');
        });
    }

    if (closeResetModalBtn && resetModal) {
        closeResetModalBtn.addEventListener('click', () => {
            resetModal.classList.remove('open');
        });

        resetModal.addEventListener('click', (e) => {
            if (e.target === resetModal) resetModal.classList.remove('open');
        });
    }

    if (sendResetOtpForm) {
        sendResetOtpForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('resetEmail').value.trim();
            try {
                const res = await apiRequest('/forgot-password/send-otp', 'POST', { email });
                setResetAlert(res.message, 'success');
                if (confirmResetForm) confirmResetForm.style.display = 'block';
            } catch (error) {
                setResetAlert(error.message, 'error');
            }
        });
    }

    if (confirmResetForm) {
        confirmResetForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('resetEmail').value.trim();
            const otp = document.getElementById('resetOtp').value.trim();
            const new_password = newResetPasswordInput.value;

            try {
                const res = await apiRequest('/forgot-password/reset', 'POST', { email, otp, new_password });
                resetModal.classList.remove('open');
                confirmResetForm.reset();
                sendResetOtpForm.reset();
                if (emailInput) emailInput.value = email;
                showAlert(res.message, 'success');
            } catch (error) {
                setResetAlert(error.message, 'error');
            }
        });
    }
}