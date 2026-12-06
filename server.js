// 3A. Send OTP for Password Reset
app.post('/api/forgot-password/send-otp', async (req, res) => {
    const { email } = req.body;
    if (!email) {
        return res.status(400).json({ message: 'Email address is required.' });
    }

    try {
        const [rows] = await db.query('SELECT user_id FROM users WHERE email = ?', [email.trim()]);
        if (rows.length === 0) {
            return res.status(404).json({ message: 'No account found with this email.' });
        }

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        otpStore.set(`reset_${email.trim()}`, {
            otp,
            expiresAt: Date.now() + 5 * 60 * 1000
        });

        console.log(`[PASSWORD RESET OTP] Code for ${email.trim()}: ${otp}`);
        res.json({
            message: `Reset OTP sent to ${email.trim()} (Demo OTP: ${otp})`
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Server error while sending reset OTP.' });
    }
});

// 3B. Verify OTP & Reset Password
app.post('/api/forgot-password/reset', async (req, res) => {
    const { email, otp, new_password } = req.body;
    if (!email || !otp || !new_password) {
        return res.status(400).json({ message: 'Email, OTP, and new password are required.' });
    }

    if (new_password.trim().length < 6) {
        return res.status(400).json({ message: 'Password must be at least 6 characters.' });
    }

    const key = `reset_${email.trim()}`;
    const record = otpStore.get(key);
    if (!record || record.otp !== otp.trim() || Date.now() > record.expiresAt) {
        return res.status(400).json({ message: 'Invalid or expired reset OTP.' });
    }

    try {
        await db.query('UPDATE users SET password = ? WHERE email = ?', [new_password.trim(), email.trim()]);
        otpStore.delete(key);
        res.json({ message: 'Password reset successful! You can now log in.' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to reset password.' });
    }
});