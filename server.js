const express = require('express');
const mysql = require('mysql2/promise');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

const db = mysql.createPool({
    host: 'localhost',
    user: 'root',
    password: '',
    database: 'cse3200_task_db',
    waitForConnections: true,
    connectionLimit: 10
});

// In-memory OTP store (email -> { otp, expiresAt })
const otpStore = new Map();

// 1. Send / Resend Email OTP
app.post('/api/send-otp', async (req, res) => {
    const { email } = req.body;
    if (!email) {
        return res.status(400).json({ message: 'Email address is required.' });
    }

    try {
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

// 3. Login User
app.post('/api/login', async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({ message: 'Email and password are required.' });
    }

    try {
        const [rows] = await db.query('SELECT * FROM users WHERE email = ?', [email]);
        if (rows.length === 0 || rows[0].password !== password) {
            return res.status(401).json({ message: 'Invalid email or password.' });
        }

        const user = rows[0];
        res.json({
            message: 'Login successful!',
            user: {
                user_id: user.user_id,
                first_name: user.first_name,
                last_name: user.last_name,
                full_name: user.full_name,
                email: user.email
            }
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Server error during login.' });
    }
});

// 4. Get Tasks for a User
app.get('/api/tasks/:userId', async (req, res) => {
    const userId = req.params.userId;

    try {
        const [rows] = await db.query(
            'SELECT task_id, user_id, title, course_code, status, due_date FROM tasks WHERE user_id = ? ORDER BY due_date ASC, task_id DESC',
            [userId]
        );
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to load tasks.' });
    }
});

// 5. Create New Task
app.post('/api/tasks', async (req, res) => {
    const { user_id, title, course_code, due_date, status } = req.body;

    if (!user_id || !title || !course_code || !due_date) {
        return res.status(400).json({ message: 'Task title, course code, and due date are required.' });
    }

    const taskStatus = status === 'Completed' ? 'Completed' : 'Pending';

    try {
        const [result] = await db.query(
            'INSERT INTO tasks (user_id, title, course_code, status, due_date) VALUES (?, ?, ?, ?, ?)',
            [user_id, title.trim(), course_code.trim(), taskStatus, due_date]
        );

        res.status(201).json({
            message: 'Task added successfully!',
            task: {
                task_id: result.insertId,
                user_id,
                title: title.trim(),
                course_code: course_code.trim(),
                status: taskStatus,
                due_date
            }
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to create task.' });
    }
});

// 6. Update Task (Title, Course, Status, Due Date)
app.put('/api/tasks/:id', async (req, res) => {
    const taskId = req.params.id;
    const { title, course_code, status, due_date } = req.body;

    if (!title || !course_code || !due_date) {
        return res.status(400).json({ message: 'Task title, course code, and due date are required.' });
    }

    const taskStatus = status === 'Completed' ? 'Completed' : 'Pending';

    try {
        const [result] = await db.query(
            'UPDATE tasks SET title = ?, course_code = ?, status = ?, due_date = ? WHERE task_id = ?',
            [title.trim(), course_code.trim(), taskStatus, due_date, taskId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Task not found.' });
        }

        res.json({ message: 'Task updated successfully!' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to update task.' });
    }
});

// 7. Delete Task
app.delete('/api/tasks/:id', async (req, res) => {
    const taskId = req.params.id;

    try {
        const [result] = await db.query('DELETE FROM tasks WHERE task_id = ?', [taskId]);
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Task not found.' });
        }

        res.json({ message: 'Task deleted successfully.' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to delete task.' });
    }
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});