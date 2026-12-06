const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// MySQL Connection Pool
const pool = mysql.createPool({
    host: 'localhost',
    user: 'root',        // আপনার MySQL ইউজারনেম দিন
    password: '',        // আপনার MySQL পাসওয়ার্ড দিন
    database: 'cse3200_task_db',
    waitForConnections: true,
    connectionLimit: 10
});

// Default route redirects to login
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

/* ==================== AUTHENTICATION ROUTES ==================== */

// Register New User (Parameterized query prevents SQL Injection)
app.post('/api/register', async (req, res) => {
    try {
        const { full_name, email, password } = req.body;
        if (!full_name || !email || !password) {
            return res.status(400).json({ message: 'All fields are required.' });
        }

        const [existing] = await pool.execute('SELECT user_id FROM users WHERE email = ?', [email]);
        if (existing.length > 0) {
            return res.status(409).json({ message: 'Email is already registered.' });
        }

        await pool.execute(
            'INSERT INTO users (full_name, email, password) VALUES (?, ?, ?)',
            [full_name, email, password]
        );

        res.status(201).json({ message: 'Registration successful! Please log in.' });
    } catch (error) {
        console.error('Register Error:', error);
        res.status(500).json({ message: 'Server error during registration.' });
    }
});

// Login Existing User
app.post('/api/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        if (!email || !password) {
            return res.status(400).json({ message: 'Email and password are required.' });
        }

        const [rows] = await pool.execute(
            'SELECT user_id, full_name, email FROM users WHERE email = ? AND password = ?',
            [email, password]
        );

        if (rows.length === 0) {
            return res.status(401).json({ message: 'Invalid email or password!' });
        }

        res.json({ message: 'Login successful', user: rows[0] });
    } catch (error) {
        console.error('Login Error:', error);
        res.status(500).json({ message: 'Server error during login.' });
    }
});

/* ==================== CRUD ROUTES FOR TASKS ==================== */

// 1. READ: Get all tasks for a specific user
app.get('/api/tasks/:userId', async (req, res) => {
    try {
        const { userId } = req.params;
        const [tasks] = await pool.execute(
            'SELECT * FROM tasks WHERE user_id = ? ORDER BY due_date ASC',
            [userId]
        );
        res.json(tasks);
    } catch (error) {
        console.error('Read Tasks Error:', error);
        res.status(500).json({ message: 'Failed to load tasks.' });
    }
});

// 2. CREATE: Add a new task
app.post('/api/tasks', async (req, res) => {
    try {
        const { user_id, title, course_code, due_date } = req.body;
        if (!user_id || !title || !course_code || !due_date) {
            return res.status(400).json({ message: 'All task fields are required.' });
        }

        const [result] = await pool.execute(
            'INSERT INTO tasks (user_id, title, course_code, due_date) VALUES (?, ?, ?, ?)',
            [user_id, title, course_code, due_date]
        );

        res.status(201).json({ message: 'Task added successfully!', taskId: result.insertId });
    } catch (error) {
        console.error('Create Task Error:', error);
        res.status(500).json({ message: 'Failed to create task.' });
    }
});

// 3. UPDATE: Toggle task status or edit details
app.put('/api/tasks/:taskId', async (req, res) => {
    try {
        const { taskId } = req.params;
        const { title, course_code, status, due_date } = req.body;

        await pool.execute(
            'UPDATE tasks SET title = ?, course_code = ?, status = ?, due_date = ? WHERE task_id = ?',
            [title, course_code, status, due_date, taskId]
        );

        res.json({ message: 'Task updated successfully!' });
    } catch (error) {
        console.error('Update Task Error:', error);
        res.status(500).json({ message: 'Failed to update task.' });
    }
});

// 4. DELETE: Remove a task
app.delete('/api/tasks/:taskId', async (req, res) => {
    try {
        const { taskId } = req.params;
        await pool.execute('DELETE FROM tasks WHERE task_id = ?', [taskId]);
        res.json({ message: 'Task deleted successfully!' });
    } catch (error) {
        console.error('Delete Task Error:', error);
        res.status(500).json({ message: 'Failed to delete task.' });
    }
});

app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});