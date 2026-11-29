import express from 'express';
import db, { logAudit } from '../database/db.js';

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function generateNextEmployeeCode() {
  const rows = db.prepare('SELECT employee_code FROM employees').all();
  let maxNum = 1000;
  for (const row of rows) {
    const match = /^EMP-(\d+)$/i.exec(row.employee_code || '');
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `EMP-${maxNum + 1}`;
}

function validateEmployeePayload(body, isUpdate = false) {
  const errors = [];
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const department = typeof body.department === 'string' ? body.department.trim() : '';
  const designation = typeof body.designation === 'string' ? body.designation.trim() : '';
  const joining_date = typeof body.joining_date === 'string' ? body.joining_date.trim() : '';
  const status = typeof body.status === 'string' ? body.status.trim() : 'Active';

  if (!name || name.length < 2) {
    errors.push('Full name must be at least 2 characters.');
  }
  if (!email || !EMAIL_REGEX.test(email)) {
    errors.push('A valid email address is required.');
  }
  if (!department) {
    errors.push('Department is required.');
  }
  if (!designation) {
    errors.push('Designation is required.');
  }
  if (!joining_date || !DATE_REGEX.test(joining_date)) {
    errors.push('Joining date must be in YYYY-MM-DD format.');
  }
  if (!['Active', 'Inactive'].includes(status)) {
    errors.push('Status must be Active or Inactive.');
  }

  return {
    errors,
    data: { name, email, phone, department, designation, joining_date, status },
  };
}

// GET /api/employees - List employees with search, department, status, and sort
router.get('/', (req, res, next) => {
  try {
    const {
      search = '',
      department = '',
      status = '',
      sortBy = 'employee_code',
      sortOrder = 'asc',
    } = req.query;

    const conditions = [];
    const params = [];

    if (typeof search === 'string' && search.trim()) {
      const term = `%${search.trim()}%`;
      conditions.push('(name LIKE ? OR email LIKE ? OR employee_code LIKE ? OR designation LIKE ?)');
      params.push(term, term, term, term);
    }

    if (typeof department === 'string' && department.trim() && department !== 'All') {
      conditions.push('department = ?');
      params.push(department.trim());
    }

    if (typeof status === 'string' && status.trim() && status !== 'All') {
      conditions.push('status = ?');
      params.push(status.trim());
    }

    const allowedSort = {
      employee_code: 'employee_code',
      name: 'name',
      department: 'department',
      designation: 'designation',
      joining_date: 'joining_date',
      status: 'status',
    };
    const sortColumn = allowedSort[sortBy] || 'employee_code';
    const order = String(sortOrder).toLowerCase() === 'desc' ? 'DESC' : 'ASC';

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `
      SELECT id, employee_code, name, email, phone, department, designation, joining_date, status, is_sample, created_at
      FROM employees
      ${whereClause}
      ORDER BY ${sortColumn} ${order}, id ASC
    `;

    const employees = db.prepare(sql).all(...params);
    res.json({ employees });
  } catch (err) {
    next(err);
  }
});

// GET /api/employees/:id - Get single employee + attendance summary & history
router.get('/:id', (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid employee ID.' });
    }

    const employee = db.prepare(`
      SELECT id, employee_code, name, email, phone, department, designation, joining_date, status, is_sample, created_at
      FROM employees
      WHERE id = ?
    `).get(id);

    if (!employee) {
      return res.status(404).json({ error: 'Employee not found.' });
    }

    const summary = db.prepare(`
      SELECT
        COUNT(*) AS total_days,
        COALESCE(SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END), 0) AS present_days,
        COALESCE(SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END), 0) AS absent_days,
        COALESCE(SUM(CASE WHEN status = 'Late' THEN 1 ELSE 0 END), 0) AS late_days,
        COALESCE(SUM(CASE WHEN status = 'Half-day' THEN 1 ELSE 0 END), 0) AS half_days
      FROM attendance
      WHERE employee_id = ?
    `).get(id);

    const effectivePresent = summary.present_days + summary.late_days + summary.half_days * 0.5;
    const attendancePercentage =
      summary.total_days > 0
        ? Math.round((effectivePresent / summary.total_days) * 1000) / 10
        : 0;

    const history = db.prepare(`
      SELECT id, attendance_date, status, check_in_time, check_out_time, remarks, updated_at
      FROM attendance
      WHERE employee_id = ?
      ORDER BY attendance_date DESC, id DESC
    `).all(id);

    res.json({
      employee,
      summary: {
        ...summary,
        attendance_percentage: attendancePercentage,
      },
      history,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/employees - Create new employee
router.post('/', (req, res, next) => {
  try {
    const { errors, data } = validateEmployeePayload(req.body, false);
    if (errors.length > 0) {
      return res.status(400).json({ error: errors[0], errors });
    }

    const existingEmail = db.prepare('SELECT id FROM employees WHERE LOWER(email) = ?').get(data.email);
    if (existingEmail) {
      return res.status(409).json({ error: 'An employee with this email already exists.' });
    }

    const employeeCode = generateNextEmployeeCode();

    const result = db.prepare(`
      INSERT INTO employees (
        employee_code, name, email, phone, department, designation, joining_date, status, is_sample
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
    `).run(
      employeeCode,
      data.name,
      data.email,
      data.phone,
      data.department,
      data.designation,
      data.joining_date,
      data.status
    );

    const created = db.prepare('SELECT * FROM employees WHERE id = ?').get(result.lastInsertRowid);
    logAudit({
      action: 'CREATE_EMPLOYEE',
      entityType: 'Employee',
      entityId: created.employee_code,
      summary: `Added employee ${created.name} (${created.employee_code})`,
      details: `Department: ${created.department} · Designation: ${created.designation} · Status: ${created.status}`,
    });
    res.status(201).json({ employee: created, message: 'Employee added successfully.' });
  } catch (err) {
    next(err);
  }
});

// PUT /api/employees/:id - Update employee
router.put('/:id', (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid employee ID.' });
    }

    const existing = db.prepare('SELECT * FROM employees WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Employee not found.' });
    }

    const { errors, data } = validateEmployeePayload(req.body, true);
    if (errors.length > 0) {
      return res.status(400).json({ error: errors[0], errors });
    }

    const duplicateEmail = db.prepare('SELECT id FROM employees WHERE LOWER(email) = ? AND id != ?').get(data.email, id);
    if (duplicateEmail) {
      return res.status(409).json({ error: 'Another employee already uses this email address.' });
    }

    db.prepare(`
      UPDATE employees
      SET name = ?, email = ?, phone = ?, department = ?, designation = ?, joining_date = ?, status = ?
      WHERE id = ?
    `).run(
      data.name,
      data.email,
      data.phone,
      data.department,
      data.designation,
      data.joining_date,
      data.status,
      id
    );

    const updated = db.prepare('SELECT * FROM employees WHERE id = ?').get(id);
    const changes = [];
    if (existing.name !== updated.name) changes.push(`Name: ${existing.name} → ${updated.name}`);
    if (existing.email !== updated.email) changes.push(`Email: ${existing.email} → ${updated.email}`);
    if (existing.department !== updated.department) changes.push(`Dept: ${existing.department} → ${updated.department}`);
    if (existing.designation !== updated.designation) changes.push(`Role: ${existing.designation} → ${updated.designation}`);
    if (existing.status !== updated.status) changes.push(`Status: ${existing.status} → ${updated.status}`);

    logAudit({
      action: 'UPDATE_EMPLOYEE',
      entityType: 'Employee',
      entityId: updated.employee_code,
      summary: `Edited employee ${updated.name} (${updated.employee_code})`,
      details: changes.length > 0 ? changes.join(' · ') : 'Contact or joining details updated',
    });

    res.json({ employee: updated, message: 'Employee updated successfully.' });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/employees/:id - Delete employee (cascades attendance)
router.delete('/:id', (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid employee ID.' });
    }

    const existing = db.prepare('SELECT id, employee_code, name, department FROM employees WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Employee not found.' });
    }

    db.prepare('DELETE FROM employees WHERE id = ?').run(id);
    logAudit({
      action: 'DELETE_EMPLOYEE',
      entityType: 'Employee',
      entityId: existing.employee_code,
      summary: `Deleted employee ${existing.name} (${existing.employee_code})`,
      details: `Department: ${existing.department} · Associated attendance records removed`,
    });
    res.json({ message: `${existing.name} has been removed.` });
  } catch (err) {
    next(err);
  }
});

export default router;
