const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// Ensure upload directory exists
const uploadDir = path.join(__dirname, 'public', 'uploads');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Multer storage configuration for task attachments
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
        const ext = path.extname(file.originalname).toLowerCase();
        cb(null, `task-${uniqueSuffix}${ext}`);
    }
});

const allowedMimeTypes = new Set([
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg',
    'image/png'
]);

const upload = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
    fileFilter: (req, file, cb) => {
        if (allowedMimeTypes.has(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Only PDF, DOC, DOCX, JPG, and PNG files are allowed.'));
        }
    }
});

// MySQL Connection Pool
const db = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'cse3200_task_db',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

// In-memory OTP store (registration & password reset)
const otpStore = new Map();

// Helper to create notifications safely
async function createNotification(userId, type, title, message) {
    try {
        await db.query(
            'INSERT INTO notifications (user_id, type, title, message) VALUES (?, ?, ?, ?)',
            [userId, type, title, message]
        );
    } catch (err) {
        console.error('Notification insert error:', err.message);
    }
}

/* ==================== 1. AUTH & USER ROUTES ==================== */

// Send OTP for Registration
app.post('/api/register/send-otp', async (req, res) => {
    const { email } = req.body;
    if (!email || !email.trim()) {
        return res.status(400).json({ message: 'Email address is required.' });
    }

    const cleanEmail = email.trim();
    try {
        const [existing] = await db.query('SELECT user_id FROM users WHERE email = ?', [cleanEmail]);
        if (existing.length > 0) {
            return res.status(409).json({ message: 'An account with this email already exists.' });
        }

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        otpStore.set(`reg_${cleanEmail}`, {
            otp,
            expiresAt: Date.now() + 5 * 60 * 1000
        });

        console.log(`[OTP] Verification code for ${cleanEmail}: ${otp}`);
        res.json({
            message: `Verification OTP sent to ${cleanEmail} (Demo OTP: ${otp})`
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to send verification OTP.' });
    }
});

// Verify OTP & Complete Registration
app.post('/api/register/verify', async (req, res) => {
    const { first_name, last_name, full_name, email, phone, dob, password, otp } = req.body;

    if (!email || !password || !otp) {
        return res.status(400).json({ message: 'Email, password, and OTP are required.' });
    }

    const cleanEmail = email.trim();
    const record = otpStore.get(`reg_${cleanEmail}`);
    if (!record || record.otp !== String(otp).trim() || Date.now() > record.expiresAt) {
        return res.status(400).json({ message: 'Invalid or expired OTP.' });
    }

    const fName = (first_name || '').trim();
    const lName = (last_name || '').trim();
    const combinedName = (full_name || `${fName} ${lName}`).trim() || cleanEmail.split('@')[0];

    try {
        const [existing] = await db.query('SELECT user_id FROM users WHERE email = ?', [cleanEmail]);
        if (existing.length > 0) {
            return res.status(409).json({ message: 'Email is already registered.' });
        }

        const [result] = await db.query(
            `INSERT INTO users (first_name, last_name, full_name, email, phone, dob, password, is_verified)
             VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
            [fName, lName, combinedName, cleanEmail, (phone || '').trim(), dob || null, password]
        );

        otpStore.delete(`reg_${cleanEmail}`);
        await createNotification(
            result.insertId,
            'info',
            'Welcome to CSE 3200 Manager',
            'Your account has been created. Start by adding your courses and academic tasks.'
        );

        res.status(201).json({ message: 'Registration successful! You can now log in.' });
    } catch (err) {
        console.error(err);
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
        const [rows] = await db.query(
            'SELECT user_id, first_name, last_name, full_name, email, phone, dob, password FROM users WHERE email = ?',
            [email.trim()]
        );

        if (rows.length === 0 || rows[0].password !== password) {
            return res.status(401).json({ message: 'Invalid email or password.' });
        }

        const user = rows[0];
        delete user.password;

        res.json({
            message: 'Login successful.',
            user
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Server error during login.' });
    }
});

// 3A. Send OTP for Password Reset
app.post('/api/forgot-password/send-otp', async (req, res) => {
    const { email } = req.body;
    if (!email) {
        return res.status(400).json({ message: 'Email address is required.' });
    }

    const cleanEmail = email.trim();
    try {
        const [rows] = await db.query('SELECT user_id FROM users WHERE email = ?', [cleanEmail]);
        if (rows.length === 0) {
            return res.status(404).json({ message: 'No account found with this email.' });
        }

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        otpStore.set(`reset_${cleanEmail}`, {
            otp,
            expiresAt: Date.now() + 5 * 60 * 1000
        });

        console.log(`[PASSWORD RESET OTP] Code for ${cleanEmail}: ${otp}`);
        res.json({
            message: `Reset OTP sent to ${cleanEmail} (Demo OTP: ${otp})`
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

    if (String(new_password).trim().length < 6) {
        return res.status(400).json({ message: 'Password must be at least 6 characters.' });
    }

    const cleanEmail = email.trim();
    const key = `reset_${cleanEmail}`;
    const record = otpStore.get(key);
    if (!record || record.otp !== String(otp).trim() || Date.now() > record.expiresAt) {
        return res.status(400).json({ message: 'Invalid or expired reset OTP.' });
    }

    try {
        await db.query('UPDATE users SET password = ? WHERE email = ?', [String(new_password).trim(), cleanEmail]);
        otpStore.delete(key);
        res.json({ message: 'Password reset successful! You can now log in.' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to reset password.' });
    }
});

// Update User Profile
app.put('/api/users/:userId', async (req, res) => {
    const { userId } = req.params;
    const { first_name, last_name, phone, dob, password } = req.body;

    if (!first_name || !last_name) {
        return res.status(400).json({ message: 'First name and last name are required.' });
    }

    const fName = first_name.trim();
    const lName = last_name.trim();
    const fullName = `${fName} ${lName}`.trim();

    try {
        if (password && password.trim().length > 0) {
            if (password.trim().length < 6) {
                return res.status(400).json({ message: 'New password must be at least 6 characters.' });
            }
            await db.query(
                `UPDATE users SET first_name = ?, last_name = ?, full_name = ?, phone = ?, dob = ?, password = ?
                 WHERE user_id = ?`,
                [fName, lName, fullName, (phone || '').trim(), dob || null, password.trim(), userId]
            );
        } else {
            await db.query(
                `UPDATE users SET first_name = ?, last_name = ?, full_name = ?, phone = ?, dob = ?
                 WHERE user_id = ?`,
                [fName, lName, fullName, (phone || '').trim(), dob || null, userId]
            );
        }

        const [rows] = await db.query(
            'SELECT user_id, first_name, last_name, full_name, email, phone, dob FROM users WHERE user_id = ?',
            [userId]
        );

        res.json({
            message: 'Profile updated successfully.',
            user: rows[0]
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to update profile.' });
    }
});

/* ==================== 2. TASKS ROUTES ==================== */

// Get all tasks for a user
app.get('/api/tasks/:userId', async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT * FROM tasks WHERE user_id = ? ORDER BY due_date ASC, task_id DESC',
            [req.params.userId]
        );
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to fetch tasks.' });
    }
});

// Create a new task (supports optional file attachment)
app.post('/api/tasks', upload.single('attachment'), async (req, res) => {
    const {
        user_id,
        title,
        course_name,
        course_code,
        description,
        category,
        priority,
        start_date,
        due_date,
        status,
        reminder_at
    } = req.body;

    if (!user_id || !title || !course_code || !due_date) {
        return res.status(400).json({ message: 'User ID, task title, course code, and due date are required.' });
    }

    const attachmentPath = req.file ? `/uploads/${req.file.filename}` : null;

    try {
        const [result] = await db.query(
            `INSERT INTO tasks
             (user_id, title, course_name, course_code, description, category, priority, start_date, due_date, status, reminder_at, attachment_path)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                user_id,
                title.trim(),
                (course_name || '').trim(),
                course_code.trim(),
                (description || '').trim(),
                category || 'Assignment',
                priority || 'Medium',
                start_date || null,
                due_date,
                status || 'Pending',
                reminder_at ? reminder_at.replace('T', ' ') : null,
                attachmentPath
            ]
        );

        await createNotification(
            user_id,
            'deadline',
            `New Task: ${title.trim()}`,
            `${course_code.trim()} task due on ${due_date}.`
        );

        res.status(201).json({
            message: 'Task created successfully.',
            task_id: result.insertId
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to create task.' });
    }
});

// Update an existing task
app.put('/api/tasks/:taskId', upload.single('attachment'), async (req, res) => {
    const { taskId } = req.params;
    const {
        title,
        course_name,
        course_code,
        description,
        category,
        priority,
        start_date,
        due_date,
        status,
        reminder_at
    } = req.body;

    if (!title || !course_code || !due_date) {
        return res.status(400).json({ message: 'Task title, course code, and due date are required.' });
    }

    try {
        const [existingRows] = await db.query('SELECT * FROM tasks WHERE task_id = ?', [taskId]);
        if (existingRows.length === 0) {
            return res.status(404).json({ message: 'Task not found.' });
        }

        const current = existingRows[0];
        const nextAttachment = req.file ? `/uploads/${req.file.filename}` : current.attachment_path;

        await db.query(
            `UPDATE tasks
             SET title = ?, course_name = ?, course_code = ?, description = ?, category = ?,
                 priority = ?, start_date = ?, due_date = ?, status = ?, reminder_at = ?, attachment_path = ?
             WHERE task_id = ?`,
            [
                title.trim(),
                course_name !== undefined ? String(course_name).trim() : current.course_name,
                course_code.trim(),
                description !== undefined ? String(description).trim() : current.description,
                category || current.category,
                priority || current.priority,
                start_date !== undefined ? (start_date || null) : current.start_date,
                due_date,
                status || current.status,
                reminder_at !== undefined ? (reminder_at ? String(reminder_at).replace('T', ' ') : null) : current.reminder_at,
                nextAttachment,
                taskId
            ]
        );

        if (current.status !== 'Completed' && status === 'Completed') {
            await createNotification(
                current.user_id,
                'completed',
                `Task Completed: ${title.trim()}`,
                `You marked "${title.trim()}" (${course_code.trim()}) as completed.`
            );
        }

        res.json({ message: 'Task updated successfully.' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to update task.' });
    }
});

// Delete a task
app.delete('/api/tasks/:taskId', async (req, res) => {
    try {
        const [result] = await db.query('DELETE FROM tasks WHERE task_id = ?', [req.params.taskId]);
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Task not found.' });
        }
        res.json({ message: 'Task deleted successfully.' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to delete task.' });
    }
});

/* ==================== 3. COURSES ROUTES ==================== */

app.get('/api/courses/:userId', async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT * FROM courses WHERE user_id = ? ORDER BY course_id DESC',
            [req.params.userId]
        );
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to load courses.' });
    }
});

app.post('/api/courses', async (req, res) => {
    const { user_id, course_name, course_code, instructor, semester } = req.body;
    if (!user_id || !course_name || !course_code) {
        return res.status(400).json({ message: 'User ID, course name, and course code are required.' });
    }

    try {
        const [result] = await db.query(
            'INSERT INTO courses (user_id, course_name, course_code, instructor, semester) VALUES (?, ?, ?, ?, ?)',
            [user_id, course_name.trim(), course_code.trim(), (instructor || '').trim(), (semester || '').trim()]
        );
        res.status(201).json({ message: 'Course added successfully.', course_id: result.insertId });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to add course.' });
    }
});

app.put('/api/courses/:courseId', async (req, res) => {
    const { course_name, course_code, instructor, semester } = req.body;
    if (!course_name || !course_code) {
        return res.status(400).json({ message: 'Course name and course code are required.' });
    }

    try {
        const [result] = await db.query(
            'UPDATE courses SET course_name = ?, course_code = ?, instructor = ?, semester = ? WHERE course_id = ?',
            [course_name.trim(), course_code.trim(), (instructor || '').trim(), (semester || '').trim(), req.params.courseId]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Course not found.' });
        }
        res.json({ message: 'Course updated successfully.' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to update course.' });
    }
});

app.delete('/api/courses/:courseId', async (req, res) => {
    try {
        const [result] = await db.query('DELETE FROM courses WHERE course_id = ?', [req.params.courseId]);
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Course not found.' });
        }
        res.json({ message: 'Course deleted successfully.' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to delete course.' });
    }
});

/* ==================== 4. STUDY SESSIONS ROUTES ==================== */

app.get('/api/study-sessions/:userId', async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT * FROM study_sessions
             WHERE user_id = ?
             ORDER BY FIELD(day_of_week, 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'), start_time ASC`,
            [req.params.userId]
        );
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to load study sessions.' });
    }
});

app.post('/api/study-sessions', async (req, res) => {
    const { user_id, subject, day_of_week, session_date, start_time, end_time, description } = req.body;
    if (!user_id || !subject || !day_of_week || !start_time || !end_time) {
        return res.status(400).json({ message: 'Subject, day, start time, and end time are required.' });
    }

    try {
        const [result] = await db.query(
            `INSERT INTO study_sessions (user_id, subject, day_of_week, session_date, start_time, end_time, description)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [user_id, subject.trim(), day_of_week, session_date || null, start_time, end_time, (description || '').trim()]
        );
        res.status(201).json({ message: 'Study session scheduled.', session_id: result.insertId });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to schedule study session.' });
    }
});

app.patch('/api/study-sessions/:sessionId/toggle', async (req, res) => {
    try {
        const [rows] = await db.query('SELECT is_completed FROM study_sessions WHERE session_id = ?', [req.params.sessionId]);
        if (rows.length === 0) {
            return res.status(404).json({ message: 'Study session not found.' });
        }
        const nextVal = rows[0].is_completed ? 0 : 1;
        await db.query('UPDATE study_sessions SET is_completed = ? WHERE session_id = ?', [nextVal, req.params.sessionId]);
        res.json({ message: 'Study session status updated.', is_completed: nextVal });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to toggle study session.' });
    }
});

app.delete('/api/study-sessions/:sessionId', async (req, res) => {
    try {
        const [result] = await db.query('DELETE FROM study_sessions WHERE session_id = ?', [req.params.sessionId]);
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Study session not found.' });
        }
        res.json({ message: 'Study session deleted.' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to delete study session.' });
    }
});

/* ==================== 5. NOTIFICATIONS ROUTES ==================== */

app.get('/api/notifications/:userId', async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT * FROM notifications WHERE user_id = ? ORDER BY notification_id DESC LIMIT 50',
            [req.params.userId]
        );
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to fetch notifications.' });
    }
});

app.patch('/api/notifications/:id/read', async (req, res) => {
    try {
        await db.query('UPDATE notifications SET is_read = 1 WHERE notification_id = ?', [req.params.id]);
        res.json({ message: 'Notification marked as read.' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to mark notification as read.' });
    }
});

app.patch('/api/notifications/user/:userId/read-all', async (req, res) => {
    try {
        await db.query('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.params.userId]);
        res.json({ message: 'All notifications marked as read.' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to mark all notifications as read.' });
    }
});

// Multer & general error handler
app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError || err.message?.includes('Only PDF')) {
        return res.status(400).json({ message: err.message });
    }
    console.error(err);
    res.status(500).json({ message: 'Unexpected server error.' });
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});