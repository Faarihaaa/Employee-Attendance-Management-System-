import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import db, { getLocalDateString, logAudit } from '../database/db.js';

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function getSettingsObject() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = {};
  for (const row of rows) {
    map[row.key] = row.value;
  }

  let departments = [];
  try {
    departments = JSON.parse(map.departments || '[]');
    if (!Array.isArray(departments)) departments = [];
  } catch {
    departments = [];
  }

  return {
    organization_name: map.organization_name || 'Horizon Systems Pvt. Ltd.',
    admin_name: map.admin_name || 'Ananya Verma',
    admin_email: map.admin_email || 'admin@horizonsystems.edu',
    work_start_time: map.work_start_time || '09:00',
    work_end_time: map.work_end_time || '18:00',
    late_after_time: map.late_after_time || '09:15',
    theme: map.theme === 'dark' ? 'dark' : 'light',
    departments,
  };
}

// GET /api/settings
router.get('/', (req, res, next) => {
  try {
    const settings = getSettingsObject();
    const dbStats = db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM employees) AS total_employees,
        (SELECT COUNT(*) FROM employees WHERE is_sample = 1) AS sample_employees,
        (SELECT COUNT(*) FROM attendance) AS total_attendance_records
    `).get();

    res.json({ settings, dbStats });
  } catch (err) {
    next(err);
  }
});

// GET /api/settings/audit-logs - Paginated & filterable administrative audit log
router.get('/audit-logs', (req, res, next) => {
  try {
    const entityType = typeof req.query.entityType === 'string' ? req.query.entityType.trim() : 'All';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const pageNum = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const limitNum = Math.min(100, Math.max(5, Number.parseInt(String(req.query.limit || '15'), 10) || 15));
    const offset = (pageNum - 1) * limitNum;

    const conditions = [];
    const params = [];

    if (entityType && entityType !== 'All') {
      conditions.push('entity_type = ?');
      params.push(entityType);
    }

    if (search) {
      const term = `%${search}%`;
      conditions.push('(actor_name LIKE ? OR action LIKE ? OR entity_id LIKE ? OR summary LIKE ? OR details LIKE ?)');
      params.push(term, term, term, term, term);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const totalRow = db.prepare(`SELECT COUNT(*) AS total FROM audit_logs ${whereClause}`).get(...params);

    const logs = db.prepare(`
      SELECT id, actor_name, action, entity_type, entity_id, summary, details, created_at
      FROM audit_logs
      ${whereClause}
      ORDER BY id DESC
      LIMIT ? OFFSET ?
    `).all(...params, limitNum, offset);

    res.json({
      logs,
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

// GET /api/settings/backup - Stream a consistent SQLite database snapshot
router.get('/backup', async (req, res, next) => {
  const tempFile = path.resolve(os.tmpdir(), `attendease-backup-${crypto.randomUUID()}.db`);
  try {
    await db.backup(tempFile);
    const filename = `attendease-backup-${getLocalDateString()}.db`;
    logAudit({
      action: 'DOWNLOAD_DB_BACKUP',
      entityType: 'Database',
      entityId: filename,
      summary: `Downloaded SQLite database snapshot (${filename})`,
      details: 'Full online SQLite backup exported from Settings',
    });
    res.setHeader('Content-Type', 'application/x-sqlite3');
    res.download(tempFile, filename, (err) => {
      fs.unlink(tempFile, () => {});
      if (err && !res.headersSent) {
        next(err);
      }
    });
  } catch (err) {
    fs.unlink(tempFile, () => {});
    next(err);
  }
});

// PUT /api/settings
router.put('/', (req, res, next) => {
  try {
    const organization_name = typeof req.body.organization_name === 'string'
      ? req.body.organization_name.trim() : '';
    const admin_name = typeof req.body.admin_name === 'string'
      ? req.body.admin_name.trim() : '';
    const admin_email = typeof req.body.admin_email === 'string'
      ? req.body.admin_email.trim().toLowerCase() : '';
    const work_start_time = typeof req.body.work_start_time === 'string'
      ? req.body.work_start_time.trim() : '09:00';
    const work_end_time = typeof req.body.work_end_time === 'string'
      ? req.body.work_end_time.trim() : '18:00';
    const late_after_time = typeof req.body.late_after_time === 'string'
      ? req.body.late_after_time.trim() : '09:15';
    const currentSettings = getSettingsObject();
    const theme = typeof req.body.theme === 'string'
      ? (req.body.theme.trim() === 'dark' ? 'dark' : 'light')
      : currentSettings.theme;

    if (!organization_name || organization_name.length < 2) {
      return res.status(400).json({ error: 'Organization name must be at least 2 characters.' });
    }
    if (!admin_name || admin_name.length < 2) {
      return res.status(400).json({ error: 'Admin name must be at least 2 characters.' });
    }
    if (!EMAIL_REGEX.test(admin_email)) {
      return res.status(400).json({ error: 'Valid admin email is required.' });
    }
    if (!TIME_REGEX.test(work_start_time) || !TIME_REGEX.test(work_end_time) || !TIME_REGEX.test(late_after_time)) {
      return res.status(400).json({ error: 'Working times must be in HH:MM format.' });
    }

    let departments = Array.isArray(req.body.departments)
      ? req.body.departments.map((d) => String(d).trim()).filter(Boolean)
      : getSettingsObject().departments;

    // Deduplicate case-insensitively while preserving casing
    const seen = new Set();
    departments = departments.filter((dept) => {
      const lower = dept.toLowerCase();
      if (seen.has(lower)) return false;
      seen.add(lower);
      return true;
    });

    if (departments.length === 0) {
      return res.status(400).json({ error: 'At least one department is required.' });
    }

    const upsert = db.prepare(`
      INSERT INTO settings (key, value, updated_at)
      VALUES (?, ?, datetime('now', 'localtime'))
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `);

    const tx = db.transaction(() => {
      upsert.run('organization_name', organization_name);
      upsert.run('admin_name', admin_name);
      upsert.run('admin_email', admin_email);
      upsert.run('work_start_time', work_start_time);
      upsert.run('work_end_time', work_end_time);
      upsert.run('late_after_time', late_after_time);
      upsert.run('theme', theme);
      upsert.run('departments', JSON.stringify(departments));
    });

    tx();

    const changed = [];
    if (currentSettings.organization_name !== organization_name) {
      changed.push(`Org: ${currentSettings.organization_name} → ${organization_name}`);
    }
    if (currentSettings.admin_name !== admin_name) {
      changed.push(`Admin: ${currentSettings.admin_name} → ${admin_name}`);
    }
    if (currentSettings.theme !== theme) {
      changed.push(`Theme: ${currentSettings.theme} → ${theme}`);
    }
    if (
      currentSettings.work_start_time !== work_start_time ||
      currentSettings.work_end_time !== work_end_time ||
      currentSettings.late_after_time !== late_after_time
    ) {
      changed.push(`Hours: ${work_start_time}–${work_end_time} (late > ${late_after_time})`);
    }
    if (JSON.stringify(currentSettings.departments) !== JSON.stringify(departments)) {
      changed.push(`Departments (${departments.length} configured)`);
    }

    logAudit({
      actorName: admin_name,
      action: 'UPDATE_SETTINGS',
      entityType: 'Settings',
      entityId: 'system',
      summary: 'Updated system settings',
      details: changed.length > 0 ? changed.join(' · ') : 'Saved system configuration',
    });

    res.json({
      settings: getSettingsObject(),
      message: 'Settings saved successfully.',
    });
  } catch (err) {
    next(err);
  }
});

export default router;
