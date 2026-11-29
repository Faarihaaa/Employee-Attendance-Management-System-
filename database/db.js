import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_PATH = path.resolve(__dirname, '..', 'attendease.db');

const db = new Database(DB_PATH);

// Enable foreign key constraints and WAL journal mode for reliability
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getRelativeDateString(daysOffset) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return getLocalDateString(d);
}

export function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS employees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL DEFAULT '',
      department TEXT NOT NULL,
      designation TEXT NOT NULL,
      joining_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('Active', 'Inactive')) DEFAULT 'Active',
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL,
      attendance_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('Present', 'Absent', 'Late', 'Half-day')),
      check_in_time TEXT NOT NULL DEFAULT '',
      check_out_time TEXT NOT NULL DEFAULT '',
      remarks TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
      UNIQUE(employee_id, attendance_date)
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_name TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(attendance_date);
    CREATE INDEX IF NOT EXISTS idx_attendance_emp ON attendance(employee_id);
    CREATE INDEX IF NOT EXISTS idx_employees_dept ON employees(department);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC, id DESC);
  `);

  seedDefaultSettings();
  seedSampleDataIfEmpty();
}

export function logAudit({ actorName = '', action, entityType, entityId = '', summary, details = '' }) {
  try {
    let actor = typeof actorName === 'string' ? actorName.trim() : '';
    if (!actor) {
      const row = db.prepare("SELECT value FROM settings WHERE key = 'admin_name'").get();
      actor = row && row.value ? row.value : 'HR Administrator';
    }
    db.prepare(`
      INSERT INTO audit_logs (actor_name, action, entity_type, entity_id, summary, details)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(actor, action, entityType, String(entityId || ''), summary, details);
  } catch (err) {
    console.error('Audit log error:', err);
  }
}

function seedDefaultSettings() {
  const defaults = {
    organization_name: 'Horizon Systems Pvt. Ltd.',
    admin_name: 'Ananya Verma',
    admin_email: 'admin@horizonsystems.edu',
    work_start_time: '09:00',
    work_end_time: '18:00',
    late_after_time: '09:15',
    theme: 'light',
    departments: JSON.stringify([
      'Engineering',
      'Product & Design',
      'Human Resources',
      'Finance & Ops',
      'Sales & Marketing',
      'Customer Success',
    ]),
  };

  const insertSetting = db.prepare(`
    INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)
  `);

  const tx = db.transaction(() => {
    for (const [key, value] of Object.entries(defaults)) {
      insertSetting.run(key, value);
    }
  });
  tx();
}

function seedSampleDataIfEmpty() {
  const countRow = db.prepare('SELECT COUNT(*) AS count FROM employees').get();
  if (countRow.count > 0) {
    return;
  }

  const sampleEmployees = [
    {
      employee_code: 'EMP-1001',
      name: 'Aarav Sharma',
      email: 'aarav.sharma@horizonsystems.edu',
      phone: '+91 98201 11201',
      department: 'Engineering',
      designation: 'Senior Software Engineer',
      joining_date: '2023-02-14',
      status: 'Active',
    },
    {
      employee_code: 'EMP-1002',
      name: 'Priya Nair',
      email: 'priya.nair@horizonsystems.edu',
      phone: '+91 98201 11202',
      department: 'Engineering',
      designation: 'Backend Developer',
      joining_date: '2023-06-01',
      status: 'Active',
    },
    {
      employee_code: 'EMP-1003',
      name: 'Rohan Kulkarni',
      email: 'rohan.kulkarni@horizonsystems.edu',
      phone: '+91 98201 11203',
      department: 'Engineering',
      designation: 'QA Automation Lead',
      joining_date: '2022-11-10',
      status: 'Active',
    },
    {
      employee_code: 'EMP-1004',
      name: 'Meera Iyer',
      email: 'meera.iyer@horizonsystems.edu',
      phone: '+91 98201 11204',
      department: 'Product & Design',
      designation: 'Product Designer',
      joining_date: '2023-04-18',
      status: 'Active',
    },
    {
      employee_code: 'EMP-1005',
      name: 'Kabir Mehta',
      email: 'kabir.mehta@horizonsystems.edu',
      phone: '+91 98201 11205',
      department: 'Product & Design',
      designation: 'Product Manager',
      joining_date: '2022-08-22',
      status: 'Active',
    },
    {
      employee_code: 'EMP-1006',
      name: 'Sneha Joshi',
      email: 'sneha.joshi@horizonsystems.edu',
      phone: '+91 98201 11206',
      department: 'Human Resources',
      designation: 'HR Generalist',
      joining_date: '2023-01-09',
      status: 'Active',
    },
    {
      employee_code: 'EMP-1007',
      name: 'Vikram Desai',
      email: 'vikram.desai@horizonsystems.edu',
      phone: '+91 98201 11207',
      department: 'Finance & Ops',
      designation: 'Finance Analyst',
      joining_date: '2022-05-15',
      status: 'Active',
    },
    {
      employee_code: 'EMP-1008',
      name: 'Divya Krishnan',
      email: 'divya.krishnan@horizonsystems.edu',
      phone: '+91 98201 11208',
      department: 'Finance & Ops',
      designation: 'Operations Coordinator',
      joining_date: '2024-01-12',
      status: 'Active',
    },
    {
      employee_code: 'EMP-1009',
      name: 'Siddharth Rao',
      email: 'siddharth.rao@horizonsystems.edu',
      phone: '+91 98201 11209',
      department: 'Sales & Marketing',
      designation: 'Account Executive',
      joining_date: '2023-09-04',
      status: 'Active',
    },
    {
      employee_code: 'EMP-1010',
      name: 'Neha Kapoor',
      email: 'neha.kapoor@horizonsystems.edu',
      phone: '+91 98201 11210',
      department: 'Sales & Marketing',
      designation: 'Growth Specialist',
      joining_date: '2024-03-19',
      status: 'Active',
    },
    {
      employee_code: 'EMP-1011',
      name: 'Arjun Malhotra',
      email: 'arjun.malhotra@horizonsystems.edu',
      phone: '+91 98201 11211',
      department: 'Customer Success',
      designation: 'Customer Success Lead',
      joining_date: '2022-09-30',
      status: 'Active',
    },
    {
      employee_code: 'EMP-1012',
      name: 'Tanvi Bansal',
      email: 'tanvi.bansal@horizonsystems.edu',
      phone: '+91 98201 11212',
      department: 'Customer Success',
      designation: 'Support Specialist',
      joining_date: '2024-06-10',
      status: 'Active',
    },
    {
      employee_code: 'EMP-1013',
      name: 'Karan Chatterjee',
      email: 'karan.chatterjee@horizonsystems.edu',
      phone: '+91 98201 11213',
      department: 'Engineering',
      designation: 'DevOps Engineer',
      joining_date: '2024-08-01',
      status: 'Active',
    },
    {
      employee_code: 'EMP-1014',
      name: 'Ishita Sen',
      email: 'ishita.sen@horizonsystems.edu',
      phone: '+91 98201 11214',
      department: 'Product & Design',
      designation: 'UX Researcher',
      joining_date: '2022-03-11',
      status: 'Inactive',
    },
  ];

  const insertEmp = db.prepare(`
    INSERT INTO employees (
      employee_code, name, email, phone, department, designation, joining_date, status, is_sample
    ) VALUES (
      @employee_code, @name, @email, @phone, @department, @designation, @joining_date, @status, 1
    )
  `);

  const insertAtt = db.prepare(`
    INSERT INTO attendance (
      employee_id, attendance_date, status, check_in_time, check_out_time, remarks
    ) VALUES (?, ?, ?, ?, ?, ?)
  `);

  const seedTx = db.transaction(() => {
    const insertedIds = [];
    for (const emp of sampleEmployees) {
      const res = insertEmp.run(emp);
      if (emp.status === 'Active') {
        insertedIds.push(Number(res.lastInsertRowid));
      }
    }

    // Seed 7 days of attendance (6 prior days + today) for active sample employees
    const statusPatterns = [
      ['Present', '08:55', '18:02', 'Sample record'],
      ['Present', '08:58', '18:05', 'Sample record'],
      ['Late', '09:32', '18:20', 'Traffic delay (sample)'],
      ['Present', '09:01', '17:58', 'Sample record'],
      ['Present', '08:50', '18:10', 'Sample record'],
      ['Absent', '', '', 'Planned leave (sample)'],
      ['Present', '09:04', '18:00', 'Sample record'],
      ['Half-day', '09:05', '13:15', 'Medical appointment (sample)'],
      ['Present', '08:57', '18:08', 'Sample record'],
      ['Present', '09:02', '18:00', 'Sample record'],
      ['Late', '09:24', '18:15', 'Transit delay (sample)'],
      ['Present', '08:52', '17:59', 'Sample record'],
      ['Present', '09:00', '18:03', 'Sample record'],
    ];

    for (let dayOffset = -6; dayOffset <= 0; dayOffset++) {
      const dateStr = getRelativeDateString(dayOffset);
      insertedIds.forEach((empId, idx) => {
        // Rotate pattern deterministically across days so each day looks realistic
        const pattern = statusPatterns[(idx + Math.abs(dayOffset) * 2) % statusPatterns.length];
        insertAtt.run(
          empId,
          dateStr,
          pattern[0],
          pattern[1],
          pattern[2],
          pattern[3]
        );
      });
    }
  });

  seedTx();
}

export default db;
