const express = require('express');
const mysql = require('mysql2/promise');
const path = require('path');
const fs = require('fs');
const multer = require('multer');

const app = express();
const PORT = process.env.PORT || 3000;

const uploadDir = path.join(__dirname, 'public', 'uploads');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
        const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
        cb(null, `${Date.now()}-${safeName}`);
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
            cb(new Error('Only PDF, DOCX, JPG, and PNG files are allowed.'));
        }
    }
});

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

async function createNotification(userId, type, title, message) {
    if (!userId) return;
    try {
        await db.query(
            'INSERT INTO notifications (user_id, type, title, message) VALUES (?, ?, ?, ?)',
            [userId, type, title, message]
        );
    } catch (err) {
        console.error('Notification insert error:', err);
    }
}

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
            expiresAt: Date.now() + 5 * 60 * 1000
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
        const full_name = `${first_name.trim()} ${last_name.trim()}`;
        const [result] = await db.query(
            'INSERT INTO users (first_name, last_name, full_name, email, phone, dob, password, is_verified) VALUES (?, ?, ?, ?, ?, ?, ?, 1)',
            [first_name.trim(), last_name.trim(), full_name, email.trim(), phone.trim(), dob, password]
        );

        otpStore.delete(email);
        await createNotification(
            result.insertId,
            'info',
            'Welcome to CSE 3200 Task Manager',
            'Your account is verified and ready for academic planning.'
        );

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
        const [rows] = await db.query('SELECT * FROM users WHERE email = ?', [email.trim()]);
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
                email: user.email,
                phone: user.phone,
                dob: user.dob
            }
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Server error during login.' });
    }
});

// 4. Update User Profile
app.put('/api/users/:userId', async (req, res) => {
    const { userId } = req.params;
    const { first_name, last_name, phone, dob, password } = req.body;

    if (!first_name || !last_name || !phone || !dob) {
        return res.status(400).json({ message: 'First name, last name, phone, and date of birth are required.' });
    }

    try {
        const full_name = `${first_name.trim()} ${last_name.trim()}`;
        if (password && password.trim().length >= 6) {
            await db.query(
                'UPDATE users SET first_name = ?, last_name = ?, full_name = ?, phone = ?, dob = ?, password = ? WHERE user_id = ?',
                [first_name.trim(), last_name.trim(), full_name, phone.trim(), dob, password.trim(), userId]
            );
        } else {
            await db.query(
                'UPDATE users SET first_name = ?, last_name = ?, full_name = ?, phone = ?, dob = ? WHERE user_id = ?',
                [first_name.trim(), last_name.trim(), full_name, phone.trim(), dob, userId]
            );
        }

        const [rows] = await db.query(
            'SELECT user_id, first_name, last_name, full_name, email, phone, dob FROM users WHERE user_id = ?',
            [userId]
        );
        if (!rows.length) {
            return res.status(404).json({ message: 'User not found.' });
        }

        res.json({ message: 'Profile updated successfully!', user: rows[0] });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to update profile.' });
    }
});

// 5. Tasks CRUD (Supports JSON or multipart/form-data with attachment)
app.get('/api/tasks/:userId', async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT * FROM tasks WHERE user_id = ? ORDER BY due_date ASC, task_id DESC',
            [req.params.userId]
        );
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to load tasks.' });
    }
});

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
        return res.status(400).json({ message: 'Task title, course code, and due date are required.' });
    }

    const attachmentPath = req.file ? `/uploads/${req.file.filename}` : null;
    const taskStatus = ['Pending', 'In Progress', 'Completed'].includes(status) ? status : 'Pending';
    const taskPriority = ['Low', 'Medium', 'High'].includes(priority) ? priority : 'Medium';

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
                taskPriority,
                start_date || null,
                due_date,
                taskStatus,
                reminder_at ? reminder_at.replace('T', ' ') : null,
                attachmentPath
            ]
        );

        await createNotification(
            user_id,
            reminder_at ? 'reminder' : 'deadline',
            `New Task: ${title.trim()}`,
            `Due on ${due_date} (${course_code.trim()}).`
        );

        res.status(201).json({
            message: 'Task added successfully!',
            task_id: result.insertId
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to create task.' });
    }
});

app.put('/api/tasks/:id', upload.single('attachment'), async (req, res) => {
    const taskId = req.params.id;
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
        if (!existingRows.length) {
            return res.status(404).json({ message: 'Task not found.' });
        }

        const existingTask = existingRows[0];
        const nextStatus = ['Pending', 'In Progress', 'Completed'].includes(status) ? status : existingTask.status;
        const nextPriority = ['Low', 'Medium', 'High'].includes(priority) ? priority : existingTask.priority;
        const nextAttachment = req.file ? `/uploads/${req.file.filename}` : existingTask.attachment_path;

        await db.query(
            `UPDATE tasks SET
                title = ?, course_name = ?, course_code = ?, description = ?,
                category = ?, priority = ?, start_date = ?, due_date = ?,
                status = ?, reminder_at = ?, attachment_path = ?
            WHERE task_id = ?`,
            [
                title.trim(),
                course_name !== undefined ? course_name.trim() : existingTask.course_name,
                course_code.trim(),
                description !== undefined ? description.trim() : existingTask.description,
                category || existingTask.category,
                nextPriority,
                start_date !== undefined ? (start_date || null) : existingTask.start_date,
                due_date,
                nextStatus,
                reminder_at !== undefined ? (reminder_at ? reminder_at.replace('T', ' ') : null) : existingTask.reminder_at,
                nextAttachment,
                taskId
            ]
        );

        if (existingTask.status !== 'Completed' && nextStatus === 'Completed') {
            await createNotification(
                existingTask.user_id,
                'completed',
                `Task Completed: ${title.trim()}`,
                `Marked as completed under ${course_code.trim()}.`
            );
        }

        res.json({ message: 'Task updated successfully!' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to update task.' });
    }
});

app.delete('/api/tasks/:id', async (req, res) => {
    try {
        const [result] = await db.query('DELETE FROM tasks WHERE task_id = ?', [req.params.id]);
        if (!result.affectedRows) {
            return res.status(404).json({ message: 'Task not found.' });
        }
        res.json({ message: 'Task deleted successfully.' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to delete task.' });
    }
});

// 6. Courses CRUD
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
        return res.status(400).json({ message: 'Course name and course code are required.' });
    }

    try {
        const [result] = await db.query(
            'INSERT INTO courses (user_id, course_name, course_code, instructor, semester) VALUES (?, ?, ?, ?, ?)',
            [user_id, course_name.trim(), course_code.trim(), (instructor || '').trim(), (semester || '').trim()]
        );
        res.status(201).json({ message: 'Course added successfully!', course_id: result.insertId });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to add course.' });
    }
});

app.put('/api/courses/:id', async (req, res) => {
    const { course_name, course_code, instructor, semester } = req.body;
    if (!course_name || !course_code) {
        return res.status(400).json({ message: 'Course name and course code are required.' });
    }

    try {
        const [result] = await db.query(
            'UPDATE courses SET course_name = ?, course_code = ?, instructor = ?, semester = ? WHERE course_id = ?',
            [course_name.trim(), course_code.trim(), (instructor || '').trim(), (semester || '').trim(), req.params.id]
        );
        if (!result.affectedRows) {
            return res.status(404).json({ message: 'Course not found.' });
        }
        res.json({ message: 'Course updated successfully!' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to update course.' });
    }
});

app.delete('/api/courses/:id', async (req, res) => {
    try {
        const [result] = await db.query('DELETE FROM courses WHERE course_id = ?', [req.params.id]);
        if (!result.affectedRows) {
            return res.status(404).json({ message: 'Course not found.' });
        }
        res.json({ message: 'Course deleted successfully.' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to delete course.' });
    }
});

// 7. Study Sessions CRUD
app.get('/api/study-sessions/:userId', async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT * FROM study_sessions WHERE user_id = ? ORDER BY start_time ASC, session_id DESC',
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
            `INSERT INTO study_sessions
            (user_id, subject, day_of_week, session_date, start_time, end_time, description)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [user_id, subject.trim(), day_of_week, session_date || null, start_time, end_time, (description || '').trim()]
        );
        res.status(201).json({ message: 'Study session scheduled!', session_id: result.insertId });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to create study session.' });
    }
});

app.patch('/api/study-sessions/:id/toggle', async (req, res) => {
    try {
        const [rows] = await db.query('SELECT is_completed FROM study_sessions WHERE session_id = ?', [req.params.id]);
        if (!rows.length) {
            return res.status(404).json({ message: 'Study session not found.' });
        }
        const nextVal = rows[0].is_completed ? 0 : 1;
        await db.query('UPDATE study_sessions SET is_completed = ? WHERE session_id = ?', [nextVal, req.params.id]);
        res.json({ message: 'Session status updated.', is_completed: nextVal });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to update study session.' });
    }
});

app.delete('/api/study-sessions/:id', async (req, res) => {
    try {
        const [result] = await db.query('DELETE FROM study_sessions WHERE session_id = ?', [req.params.id]);
        if (!result.affectedRows) {
            return res.status(404).json({ message: 'Study session not found.' });
        }
        res.json({ message: 'Study session deleted.' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to delete study session.' });
    }
});

// 8. Notifications Endpoints
app.get('/api/notifications/:userId', async (req, res) => {
    const userId = req.params.userId;
    try {
        // Sync dynamic deadline/overdue notifications from tasks without duplicating recent ones
        const [tasks] = await db.query(
            "SELECT task_id, title, due_date, status FROM tasks WHERE user_id = ? AND status != 'Completed'",
            [userId]
        );
        const todayStr = new Date().toISOString().split('T')[0];

        for (const t of tasks) {
            const dueStr = String(t.due_date).split('T')[0];
            if (dueStr < todayStr) {
                const msg = `Task "${t.title}" was due on ${dueStr}.`;
                const [dup] = await db.query(
                    'SELECT notification_id FROM notifications WHERE user_id = ? AND type = ? AND message = ? AND is_read = 0',
                    [userId, 'overdue', msg]
                );
                if (!dup.length) {
                    await createNotification(userId, 'overdue', 'Overdue Task Alert', msg);
                }
            } else if (dueStr === todayStr) {
                const msg = `Task "${t.title}" is due today (${dueStr}).`;
                const [dup] = await db.query(
                    'SELECT notification_id FROM notifications WHERE user_id = ? AND type = ? AND message = ? AND is_read = 0',
                    [userId, 'deadline', msg]
                );
                if (!dup.length) {
                    await createNotification(userId, 'deadline', 'Deadline Today', msg);
                }
            }
        }

        const [rows] = await db.query(
            'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, notification_id DESC',
            [userId]
        );
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to load notifications.' });
    }
});

app.patch('/api/notifications/:id/read', async (req, res) => {
    try {
        await db.query('UPDATE notifications SET is_read = 1 WHERE notification_id = ?', [req.params.id]);
        res.json({ message: 'Notification marked as read.' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to update notification.' });
    }
});

app.patch('/api/notifications/user/:userId/read-all', async (req, res) => {
    try {
        await db.query('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.params.userId]);
        res.json({ message: 'All notifications marked as read.' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Failed to mark all as read.' });
    }
});

// Multer & general error handler
app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError || err.message.includes('PDF, DOCX')) {
        return res.status(400).json({ message: err.message });
    }
    console.error(err);
    res.status(500).json({ message: 'Unexpected server error.' });
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});