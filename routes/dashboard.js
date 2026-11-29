import express from 'express';
import db, { getLocalDateString } from '../database/db.js';

const router = express.Router();
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function buildLast7Days(baseDateStr) {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const base = new Date(y, m - 1, d);
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const dt = new Date(base);
    dt.setDate(base.getDate() - i);
    days.push(getLocalDateString(dt));
  }
  return days;
}

// GET /api/dashboard?date=YYYY-MM-DD
router.get('/', (req, res, next) => {
  try {
    const today = typeof req.query.date === 'string' && DATE_REGEX.test(req.query.date)
      ? req.query.date
      : getLocalDateString();

    const empStats = db.prepare(`
      SELECT
        COUNT(*) AS total_employees,
        COALESCE(SUM(CASE WHEN status = 'Active' THEN 1 ELSE 0 END), 0) AS active_employees,
        COALESCE(SUM(CASE WHEN status = 'Inactive' THEN 1 ELSE 0 END), 0) AS inactive_employees
      FROM employees
    `).get();

    const todayCounts = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END), 0) AS present_today,
        COALESCE(SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END), 0) AS absent_today,
        COALESCE(SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END), 0) AS late_today,
        COALESCE(SUM(CASE WHEN a.status = 'Half-day' THEN 1 ELSE 0 END), 0) AS half_day_today,
        COUNT(a.id) AS marked_today
      FROM attendance a
      INNER JOIN employees e ON e.id = a.employee_id
      WHERE a.attendance_date = ? AND e.status = 'Active'
    `).get(today);

    const unmarkedToday = Math.max(0, empStats.active_employees - todayCounts.marked_today);
    const effectivePresent =
      todayCounts.present_today + todayCounts.late_today + todayCounts.half_day_today * 0.5;
    const attendanceRate =
      empStats.active_employees > 0
        ? Math.round((effectivePresent / empStats.active_employees) * 1000) / 10
        : 0;

    // 7-day weekly attendance trend
    const weekDates = buildLast7Days(today);
    const weekStart = weekDates[0];
    const weekRows = db.prepare(`
      SELECT
        a.attendance_date,
        COALESCE(SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END), 0) AS present,
        COALESCE(SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END), 0) AS absent,
        COALESCE(SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END), 0) AS late,
        COALESCE(SUM(CASE WHEN a.status = 'Half-day' THEN 1 ELSE 0 END), 0) AS half_day
      FROM attendance a
      WHERE a.attendance_date >= ? AND a.attendance_date <= ?
      GROUP BY a.attendance_date
    `).all(weekStart, today);

    const weekMap = new Map(weekRows.map((r) => [r.attendance_date, r]));
    const weeklyTrend = weekDates.map((d) => {
      const row = weekMap.get(d);
      return {
        date: d,
        present: row ? row.present : 0,
        absent: row ? row.absent : 0,
        late: row ? row.late : 0,
        half_day: row ? row.half_day : 0,
      };
    });

    // Today's attendance table
    const todayAttendance = db.prepare(`
      SELECT
        e.id AS employee_id,
        e.employee_code,
        e.name,
        e.department,
        e.designation,
        COALESCE(a.status, 'Unmarked') AS status,
        COALESCE(a.check_in_time, '') AS check_in_time,
        COALESCE(a.check_out_time, '') AS check_out_time,
        COALESCE(a.remarks, '') AS remarks
      FROM employees e
      LEFT JOIN attendance a
        ON a.employee_id = e.id AND a.attendance_date = ?
      WHERE e.status = 'Active'
      ORDER BY
        CASE COALESCE(a.status, 'Unmarked')
          WHEN 'Late' THEN 1
          WHEN 'Absent' THEN 2
          WHEN 'Half-day' THEN 3
          WHEN 'Unmarked' THEN 4
          ELSE 5
        END,
        e.employee_code ASC
    `).all(today);

    // Department-wise summary for today
    const departmentSummary = db.prepare(`
      SELECT
        e.department,
        COUNT(e.id) AS total_active,
        COALESCE(SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END), 0) AS present_count,
        COALESCE(SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END), 0) AS late_count,
        COALESCE(SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END), 0) AS absent_count,
        COALESCE(SUM(CASE WHEN a.status = 'Half-day' THEN 1 ELSE 0 END), 0) AS half_day_count
      FROM employees e
      LEFT JOIN attendance a
        ON a.employee_id = e.id AND a.attendance_date = ?
      WHERE e.status = 'Active'
      GROUP BY e.department
      ORDER BY total_active DESC, e.department ASC
    `).all(today).map((dept) => {
      const eff = dept.present_count + dept.late_count + dept.half_day_count * 0.5;
      return {
        ...dept,
        attendance_rate: dept.total_active > 0 ? Math.round((eff / dept.total_active) * 1000) / 10 : 0,
      };
    });

    // Recent activity from real attendance updates and employee creations
    const recentAttendance = db.prepare(`
      SELECT
        'attendance' AS type,
        e.id AS employee_id,
        e.employee_code,
        e.name,
        e.department,
        a.status,
        a.attendance_date,
        a.updated_at AS timestamp
      FROM attendance a
      INNER JOIN employees e ON e.id = a.employee_id
      ORDER BY a.updated_at DESC, a.id DESC
      LIMIT 8
    `).all();

    res.json({
      date: today,
      stats: {
        total_employees: empStats.total_employees,
        active_employees: empStats.active_employees,
        inactive_employees: empStats.inactive_employees,
        present_today: todayCounts.present_today,
        absent_today: todayCounts.absent_today,
        late_today: todayCounts.late_today,
        half_day_today: todayCounts.half_day_today,
        unmarked_today: unmarkedToday,
        marked_today: todayCounts.marked_today,
        attendance_rate: attendanceRate,
      },
      weekly_trend: weeklyTrend,
      today_attendance: todayAttendance,
      department_summary: departmentSummary,
      recent_activity: recentAttendance,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
