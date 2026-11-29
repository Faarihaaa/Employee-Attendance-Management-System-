import express from 'express';
import db, { getLocalDateString } from '../database/db.js';

const router = express.Router();
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_REGEX = /^\d{4}-\d{2}$/;

function resolveDateRange(query) {
  const type = ['daily', 'monthly', 'employee', 'department'].includes(query.type)
    ? query.type
    : 'employee';

  let startDate = typeof query.startDate === 'string' && DATE_REGEX.test(query.startDate)
    ? query.startDate
    : '';
  let endDate = typeof query.endDate === 'string' && DATE_REGEX.test(query.endDate)
    ? query.endDate
    : '';

  if (type === 'monthly' && typeof query.month === 'string' && MONTH_REGEX.test(query.month)) {
    const [y, m] = query.month.split('-').map(Number);
    const firstDay = `${query.month}-01`;
    const lastDayDate = new Date(y, m, 0);
    const lastDay = getLocalDateString(lastDayDate);
    startDate = firstDay;
    endDate = lastDay;
  } else if (!startDate || !endDate) {
    const now = new Date();
    const thirtyAgo = new Date(now);
    thirtyAgo.setDate(now.getDate() - 30);
    if (!startDate) startDate = getLocalDateString(thirtyAgo);
    if (!endDate) endDate = getLocalDateString(now);
  }

  return { type, startDate, endDate };
}

function buildFilterClause(query, startDate, endDate) {
  const conditions = ['a.attendance_date >= ?', 'a.attendance_date <= ?'];
  const params = [startDate, endDate];

  if (typeof query.department === 'string' && query.department.trim() && query.department !== 'All') {
    conditions.push('e.department = ?');
    params.push(query.department.trim());
  }

  if (query.employeeId && query.employeeId !== 'All') {
    const empId = Number.parseInt(String(query.employeeId), 10);
    if (Number.isInteger(empId) && empId > 0) {
      conditions.push('e.id = ?');
      params.push(empId);
    }
  }

  return {
    whereClause: `WHERE ${conditions.join(' AND ')}`,
    params,
  };
}

function escapeCsvCell(val) {
  let str = val === null || val === undefined ? '' : String(val);
  // Neutralize CSV formula injection if exported cells begin with formula triggers
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// GET /api/reports
router.get('/', (req, res, next) => {
  try {
    const { type, startDate, endDate } = resolveDateRange(req.query);
    const { whereClause, params } = buildFilterClause(req.query, startDate, endDate);

    const summary = db.prepare(`
      SELECT
        COUNT(DISTINCT a.attendance_date) AS total_working_days,
        COUNT(a.id) AS total_records,
        COALESCE(SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END), 0) AS present_count,
        COALESCE(SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END), 0) AS absent_count,
        COALESCE(SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END), 0) AS late_count,
        COALESCE(SUM(CASE WHEN a.status = 'Half-day' THEN 1 ELSE 0 END), 0) AS half_day_count
      FROM attendance a
      INNER JOIN employees e ON e.id = a.employee_id
      ${whereClause}
    `).get(...params);

    const effective = summary.present_count + summary.late_count + summary.half_day_count * 0.5;
    const attendancePercentage =
      summary.total_records > 0
        ? Math.round((effective / summary.total_records) * 1000) / 10
        : 0;

    let rows = [];

    if (type === 'daily') {
      rows = db.prepare(`
        SELECT
          a.attendance_date AS label,
          COUNT(a.id) AS total_records,
          COALESCE(SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END), 0) AS present_count,
          COALESCE(SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END), 0) AS absent_count,
          COALESCE(SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END), 0) AS late_count,
          COALESCE(SUM(CASE WHEN a.status = 'Half-day' THEN 1 ELSE 0 END), 0) AS half_day_count
        FROM attendance a
        INNER JOIN employees e ON e.id = a.employee_id
        ${whereClause}
        GROUP BY a.attendance_date
        ORDER BY a.attendance_date DESC
      `).all(...params);
    } else if (type === 'monthly') {
      rows = db.prepare(`
        SELECT
          substr(a.attendance_date, 1, 7) AS label,
          COUNT(DISTINCT a.attendance_date) AS working_days,
          COUNT(a.id) AS total_records,
          COALESCE(SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END), 0) AS present_count,
          COALESCE(SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END), 0) AS absent_count,
          COALESCE(SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END), 0) AS late_count,
          COALESCE(SUM(CASE WHEN a.status = 'Half-day' THEN 1 ELSE 0 END), 0) AS half_day_count
        FROM attendance a
        INNER JOIN employees e ON e.id = a.employee_id
        ${whereClause}
        GROUP BY substr(a.attendance_date, 1, 7)
        ORDER BY label DESC
      `).all(...params);
    } else if (type === 'department') {
      rows = db.prepare(`
        SELECT
          e.department AS label,
          COUNT(DISTINCT e.id) AS employee_count,
          COUNT(a.id) AS total_records,
          COALESCE(SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END), 0) AS present_count,
          COALESCE(SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END), 0) AS absent_count,
          COALESCE(SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END), 0) AS late_count,
          COALESCE(SUM(CASE WHEN a.status = 'Half-day' THEN 1 ELSE 0 END), 0) AS half_day_count
        FROM attendance a
        INNER JOIN employees e ON e.id = a.employee_id
        ${whereClause}
        GROUP BY e.department
        ORDER BY e.department ASC
      `).all(...params);
    } else {
      // employee-wise report
      rows = db.prepare(`
        SELECT
          e.id AS employee_id,
          e.employee_code,
          e.name AS label,
          e.department,
          e.designation,
          COUNT(a.id) AS total_records,
          COALESCE(SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END), 0) AS present_count,
          COALESCE(SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END), 0) AS absent_count,
          COALESCE(SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END), 0) AS late_count,
          COALESCE(SUM(CASE WHEN a.status = 'Half-day' THEN 1 ELSE 0 END), 0) AS half_day_count
        FROM attendance a
        INNER JOIN employees e ON e.id = a.employee_id
        ${whereClause}
        GROUP BY e.id
        ORDER BY e.employee_code ASC
      `).all(...params);
    }

    const enrichedRows = rows.map((r) => {
      const eff = r.present_count + r.late_count + r.half_day_count * 0.5;
      return {
        ...r,
        attendance_percentage: r.total_records > 0 ? Math.round((eff / r.total_records) * 1000) / 10 : 0,
      };
    });

    res.json({
      type,
      startDate,
      endDate,
      summary: {
        ...summary,
        attendance_percentage: attendancePercentage,
      },
      rows: enrichedRows,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/reports/export - Export exact filtered attendance records as CSV
router.get('/export', (req, res, next) => {
  try {
    const { startDate, endDate } = resolveDateRange(req.query);
    const { whereClause, params } = buildFilterClause(req.query, startDate, endDate);

    const records = db.prepare(`
      SELECT
        a.attendance_date,
        e.employee_code,
        e.name,
        e.department,
        e.designation,
        a.status,
        a.check_in_time,
        a.check_out_time,
        a.remarks
      FROM attendance a
      INNER JOIN employees e ON e.id = a.employee_id
      ${whereClause}
      ORDER BY a.attendance_date DESC, e.employee_code ASC
    `).all(...params);

    const headers = [
      'Date',
      'Employee ID',
      'Employee Name',
      'Department',
      'Designation',
      'Status',
      'Check-In',
      'Check-Out',
      'Remarks',
    ];

    const lines = [headers.map(escapeCsvCell).join(',')];
    for (const r of records) {
      lines.push([
        r.attendance_date,
        r.employee_code,
        r.name,
        r.department,
        r.designation,
        r.status,
        r.check_in_time || '-',
        r.check_out_time || '-',
        r.remarks || '',
      ].map(escapeCsvCell).join(','));
    }

    const filename = `attendease-report-${startDate}-to-${endDate}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(lines.join('\r\n'));
  } catch (err) {
    next(err);
  }
});

export default router;
