import express from 'express';
import db, { getLocalDateString, logAudit } from '../database/db.js';

const router = express.Router();

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_STATUSES = ['Present', 'Absent', 'Late', 'Half-day'];

// GET /api/attendance?date=YYYY-MM-DD&search=&department=&includeInactive=false
// Returns employees along with their saved attendance record (if any) for the selected date
router.get('/', (req, res, next) => {
  try {
    const date = typeof req.query.date === 'string' && DATE_REGEX.test(req.query.date)
      ? req.query.date
      : getLocalDateString();
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const department = typeof req.query.department === 'string' ? req.query.department.trim() : '';
    const includeInactive = req.query.includeInactive === 'true';

    const conditions = [];
    const params = [date];

    if (!includeInactive) {
      conditions.push("e.status = 'Active'");
    }
    if (search) {
      const term = `%${search}%`;
      conditions.push('(e.name LIKE ? OR e.employee_code LIKE ? OR e.designation LIKE ?)');
      params.push(term, term, term);
    }
    if (department && department !== 'All') {
      conditions.push('e.department = ?');
      params.push(department);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const rows = db.prepare(`
      SELECT
        e.id AS employee_id,
        e.employee_code,
        e.name,
        e.email,
        e.department,
        e.designation,
        e.status AS employee_status,
        a.id AS attendance_id,
        a.attendance_date,
        a.status AS attendance_status,
        a.check_in_time,
        a.check_out_time,
        a.remarks,
        a.updated_at
      FROM employees e
      LEFT JOIN attendance a
        ON a.employee_id = e.id AND a.attendance_date = ?
      ${whereClause}
      ORDER BY e.employee_code ASC
    `).all(...params);

    const summary = {
      date,
      total: rows.length,
      marked: rows.filter((r) => Boolean(r.attendance_status)).length,
      present: rows.filter((r) => r.attendance_status === 'Present').length,
      absent: rows.filter((r) => r.attendance_status === 'Absent').length,
      late: rows.filter((r) => r.attendance_status === 'Late').length,
      half_day: rows.filter((r) => r.attendance_status === 'Half-day').length,
    };

    res.json({ date, summary, records: rows });
  } catch (err) {
    next(err);
  }
});

// GET /api/attendance/history - Paginated & filterable attendance history
router.get('/history', (req, res, next) => {
  try {
    const {
      date = '',
      startDate = '',
      endDate = '',
      employeeId = '',
      department = '',
      status = '',
      search = '',
      page = '1',
      limit = '20',
    } = req.query;

    const conditions = [];
    const params = [];

    if (typeof date === 'string' && DATE_REGEX.test(date)) {
      conditions.push('a.attendance_date = ?');
      params.push(date);
    } else {
      if (typeof startDate === 'string' && DATE_REGEX.test(startDate)) {
        conditions.push('a.attendance_date >= ?');
        params.push(startDate);
      }
      if (typeof endDate === 'string' && DATE_REGEX.test(endDate)) {
        conditions.push('a.attendance_date <= ?');
        params.push(endDate);
      }
    }

    if (employeeId && employeeId !== 'All') {
      const empIdNum = Number.parseInt(String(employeeId), 10);
      if (Number.isInteger(empIdNum) && empIdNum > 0) {
        conditions.push('a.employee_id = ?');
        params.push(empIdNum);
      }
    }

    if (typeof department === 'string' && department.trim() && department !== 'All') {
      conditions.push('e.department = ?');
      params.push(department.trim());
    }

    if (typeof status === 'string' && VALID_STATUSES.includes(status)) {
      conditions.push('a.status = ?');
      params.push(status);
    }

    if (typeof search === 'string' && search.trim()) {
      const term = `%${search.trim()}%`;
      conditions.push('(e.name LIKE ? OR e.employee_code LIKE ? OR a.remarks LIKE ?)');
      params.push(term, term, term);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const pageNum = Math.max(1, Number.parseInt(String(page), 10) || 1);
    const limitNum = Math.min(100, Math.max(5, Number.parseInt(String(limit), 10) || 20));
    const offset = (pageNum - 1) * limitNum;

    const totalRow = db.prepare(`
      SELECT COUNT(*) AS total
      FROM attendance a
      INNER JOIN employees e ON e.id = a.employee_id
      ${whereClause}
    `).get(...params);

    const rows = db.prepare(`
      SELECT
        a.id,
        a.employee_id,
        a.attendance_date,
        a.status,
        a.check_in_time,
        a.check_out_time,
        a.remarks,
        a.updated_at,
        e.employee_code,
        e.name,
        e.department,
        e.designation
      FROM attendance a
      INNER JOIN employees e ON e.id = a.employee_id
      ${whereClause}
      ORDER BY a.attendance_date DESC, e.employee_code ASC
      LIMIT ? OFFSET ?
    `).all(...params, limitNum, offset);

    res.json({
      records: rows,
      pagination: {
        total: totalRow.total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.max(1, Math.ceil(totalRow.total / limitNum)),
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/attendance - Create a single attendance record (explicitly rejects duplicates with 409)
router.post('/', (req, res, next) => {
  try {
    const employeeId = Number.parseInt(req.body.employee_id, 10);
    const attendanceDate = typeof req.body.attendance_date === 'string' ? req.body.attendance_date.trim() : '';
    const status = typeof req.body.status === 'string' ? req.body.status.trim() : '';
    const checkInTime = typeof req.body.check_in_time === 'string' ? req.body.check_in_time.trim() : '';
    const checkOutTime = typeof req.body.check_out_time === 'string' ? req.body.check_out_time.trim() : '';
    const remarks = typeof req.body.remarks === 'string' ? req.body.remarks.trim() : '';

    if (!Number.isInteger(employeeId) || employeeId <= 0) {
      return res.status(400).json({ error: 'Valid employee is required.' });
    }
    if (!DATE_REGEX.test(attendanceDate)) {
      return res.status(400).json({ error: 'Attendance date must be in YYYY-MM-DD format.' });
    }
    if (!VALID_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Invalid attendance status.' });
    }

    const emp = db.prepare('SELECT id, name FROM employees WHERE id = ?').get(employeeId);
    if (!emp) {
      return res.status(404).json({ error: 'Employee not found.' });
    }

    const duplicate = db.prepare(
      'SELECT id FROM attendance WHERE employee_id = ? AND attendance_date = ?'
    ).get(employeeId, attendanceDate);

    if (duplicate) {
      return res.status(409).json({
        error: `Duplicate attendance prevented: ${emp.name} already has a saved record for ${attendanceDate}. Edit the existing record instead.`,
      });
    }

    const result = db.prepare(`
      INSERT INTO attendance (employee_id, attendance_date, status, check_in_time, check_out_time, remarks)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(employeeId, attendanceDate, status, checkInTime, checkOutTime, remarks);

    const record = db.prepare('SELECT * FROM attendance WHERE id = ?').get(result.lastInsertRowid);
    logAudit({
      action: 'MARK_ATTENDANCE',
      entityType: 'Attendance',
      entityId: String(record.id),
      summary: `Marked ${status} for ${emp.name} on ${attendanceDate}`,
      details: remarks ? `Remarks: ${remarks}` : `Check-in: ${checkInTime || '—'} · Check-out: ${checkOutTime || '—'}`,
    });
    res.status(201).json({ record, message: `Attendance saved for ${emp.name}.` });
  } catch (err) {
    next(err);
  }
});

// POST /api/attendance/bulk - Save or update multiple attendance records for a given date
router.post('/bulk', (req, res, next) => {
  try {
    const attendanceDate = typeof req.body.date === 'string' ? req.body.date.trim() : '';
    const records = Array.isArray(req.body.records) ? req.body.records : [];
    const allowOverwrite = req.body.allowOverwrite !== false;

    if (!DATE_REGEX.test(attendanceDate)) {
      return res.status(400).json({ error: 'Valid attendance date (YYYY-MM-DD) is required.' });
    }
    if (records.length === 0) {
      return res.status(400).json({ error: 'No attendance records provided to save.' });
    }

    for (const item of records) {
      const empId = Number.parseInt(item.employee_id, 10);
      if (!Number.isInteger(empId) || empId <= 0) {
        return res.status(400).json({ error: 'Each record must specify a valid employee.' });
      }
      if (!VALID_STATUSES.includes(item.status)) {
        return res.status(400).json({ error: `Invalid status "${item.status}" provided.` });
      }
    }

    const findExisting = db.prepare(
      'SELECT id FROM attendance WHERE employee_id = ? AND attendance_date = ?'
    );
    const insertStmt = db.prepare(`
      INSERT INTO attendance (employee_id, attendance_date, status, check_in_time, check_out_time, remarks)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const updateStmt = db.prepare(`
      UPDATE attendance
      SET status = ?, check_in_time = ?, check_out_time = ?, remarks = ?, updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `);

    let insertedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;

    const tx = db.transaction(() => {
      for (const item of records) {
        const empId = Number.parseInt(item.employee_id, 10);
        const checkIn = typeof item.check_in_time === 'string' ? item.check_in_time.trim() : '';
        const checkOut = typeof item.check_out_time === 'string' ? item.check_out_time.trim() : '';
        const remarks = typeof item.remarks === 'string' ? item.remarks.trim() : '';

        const existing = findExisting.get(empId, attendanceDate);
        if (existing) {
          if (allowOverwrite) {
            updateStmt.run(item.status, checkIn, checkOut, remarks, existing.id);
            updatedCount++;
          } else {
            skippedCount++;
          }
        } else {
          insertStmt.run(empId, attendanceDate, item.status, checkIn, checkOut, remarks);
          insertedCount++;
        }
      }
    });

    tx();

    logAudit({
      action: 'BULK_SAVE_ATTENDANCE',
      entityType: 'Attendance',
      entityId: attendanceDate,
      summary: `Saved bulk attendance for ${attendanceDate}`,
      details: `${insertedCount} new · ${updatedCount} updated${skippedCount > 0 ? ` · ${skippedCount} skipped` : ''}`,
    });

    res.json({
      message: `Saved attendance for ${attendanceDate} (${insertedCount} new, ${updatedCount} updated${skippedCount > 0 ? `, ${skippedCount} skipped` : ''}).`,
      inserted: insertedCount,
      updated: updatedCount,
      skipped: skippedCount,
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/attendance/:id - Update an existing saved attendance record
router.put('/:id', (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid attendance record ID.' });
    }

    const existing = db.prepare(`
      SELECT a.*, e.name AS employee_name, e.employee_code
      FROM attendance a
      INNER JOIN employees e ON e.id = a.employee_id
      WHERE a.id = ?
    `).get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Attendance record not found.' });
    }

    const status = typeof req.body.status === 'string' ? req.body.status.trim() : '';
    const checkInTime = typeof req.body.check_in_time === 'string' ? req.body.check_in_time.trim() : '';
    const checkOutTime = typeof req.body.check_out_time === 'string' ? req.body.check_out_time.trim() : '';
    const remarks = typeof req.body.remarks === 'string' ? req.body.remarks.trim() : '';

    if (!VALID_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Invalid attendance status.' });
    }

    db.prepare(`
      UPDATE attendance
      SET status = ?, check_in_time = ?, check_out_time = ?, remarks = ?, updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(status, checkInTime, checkOutTime, remarks, id);

    const updated = db.prepare('SELECT * FROM attendance WHERE id = ?').get(id);
    logAudit({
      action: 'UPDATE_ATTENDANCE',
      entityType: 'Attendance',
      entityId: String(id),
      summary: `Updated attendance for ${existing.employee_name} (${existing.employee_code}) on ${existing.attendance_date}`,
      details: `Status: ${existing.status} → ${status}${remarks ? ` · Remarks: ${remarks}` : ''}`,
    });
    res.json({ record: updated, message: 'Attendance record updated.' });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/attendance/:id - Delete a single saved attendance record
router.delete('/:id', (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid attendance record ID.' });
    }

    const existing = db.prepare(`
      SELECT a.id, a.attendance_date, a.status, e.name AS employee_name, e.employee_code
      FROM attendance a
      INNER JOIN employees e ON e.id = a.employee_id
      WHERE a.id = ?
    `).get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Attendance record not found.' });
    }

    db.prepare('DELETE FROM attendance WHERE id = ?').run(id);
    logAudit({
      action: 'DELETE_ATTENDANCE',
      entityType: 'Attendance',
      entityId: String(id),
      summary: `Deleted attendance record for ${existing.employee_name} (${existing.employee_code}) on ${existing.attendance_date}`,
      details: `Previous status: ${existing.status}`,
    });
    res.json({ message: 'Attendance record cleared.' });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/attendance/date/:date - Reset all attendance records for a specific date
router.delete('/date/:date', (req, res, next) => {
  try {
    const { date } = req.params;
    if (!DATE_REGEX.test(date)) {
      return res.status(400).json({ error: 'Invalid date format. Use YYYY-MM-DD.' });
    }

    const info = db.prepare('DELETE FROM attendance WHERE attendance_date = ?').run(date);
    if (info.changes > 0) {
      logAudit({
        action: 'CLEAR_DATE_ATTENDANCE',
        entityType: 'Attendance',
        entityId: date,
        summary: `Cleared ${info.changes} saved attendance record(s) for ${date}`,
        details: 'Bulk date reset from Daily Attendance sheet',
      });
    }
    res.json({ message: `Cleared ${info.changes} saved attendance record(s) for ${date}.`, deleted: info.changes });
  } catch (err) {
    next(err);
  }
});

export default router;
