// In-memory OTP store (email -> { otp, expiresAt })
const otpStore = new Map();

// 1. Send / Resend Email OTP
app.post('/api/send-otp', async (req, res) => {
    const { email } = req.body;
    if (!email) {
        return res.status(400).json({ message: 'Email address is required.' });
    }

    try {
        // Check if email already exists
        const [existing] = await db.query('SELECT user_id FROM users WHERE email = ?', [email]);
        if (existing.length > 0) {
            return res.status(409).json({ message: 'Email is already registered.' });
        }

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        otpStore.set(email, {
            otp,
            expiresAt: Date.now() + 5 * 60 * 1000 // 5 minutes
        });

        console.log(`[OTP] Verification code for ${email}: ${otp}`);
        res.json({
            message: `OTP sent to ${email} (Demo OTP: ${otp})`
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Server error while generating OTP.' });
    }
});

// 2. Verify OTP & Register User
app.post('/api/register', async (req, res) => {
    const { first_name, last_name, email, phone, dob, password, otp } = req.body;

    if (!first_name || !last_name || !email || !phone || !dob || !password || !otp) {
        return res.status(400).json({ message: 'All fields and OTP are required.' });
    }

    const record = otpStore.get(email);
    if (!record || record.otp !== otp || Date.now() > record.expiresAt) {
        return res.status(400).json({ message: 'Invalid or expired OTP.' });
    }

    try {
        const full_name = `${first_name} ${last_name}`;
        await db.query(
            'INSERT INTO users (first_name, last_name, full_name, email, phone, dob, password, is_verified) VALUES (?, ?, ?, ?, ?, ?, ?, 1)',
            [first_name, last_name, full_name, email, phone, dob, password]
        );

        otpStore.delete(email);
        res.status(201).json({ message: 'User registered successfully!' });
    } catch (err) {
        console.error(err);
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: 'Email already exists.' });
        }
        res.status(500).json({ message: 'Server error during registration.' });
    }
});