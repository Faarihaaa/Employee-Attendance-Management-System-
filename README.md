# AttendEase – Employee Attendance Management System

AttendEase is a full-stack Employee Attendance Management System built with **HTML5, CSS3, Vanilla JavaScript, Node.js, Express.js, SQLite (`better-sqlite3`), Chart.js, and Lucide Icons**.

## Features

- **Live Dashboard**: Real-time SQLite KPIs (Total Employees, Present Today, Absent Today, Late Today, Attendance Rate), 7-day stacked bar chart, Today's Breakdown doughnut chart, Department-wise summary, Today's Attendance Roster, and Recent Activity feed.
- **Employee Directory (CRUD)**: Add, edit, view details, and delete employees with automatic sequential Employee ID generation (`EMP-1001`, `EMP-1002`, ...), required-field and email validation, search, department/status filters, and table sorting.
- **Daily Attendance Management**: Mark Present, Absent, Late, or Half-day with check-in/check-out times and optional remarks, bulk actions (`Mark All Present`, `Reset Unsaved`, `Clear Saved Date`), edit saved records, and strict duplicate prevention per employee per date (`UNIQUE(employee_id, attendance_date)`).
- **Attendance History**: Paginated attendance logs filterable by date range, employee, department, status, and keyword search, with inline edit/delete actions.
- **Reports & CSV Export**: Daily, Monthly, Employee-wise, and Department-wise attendance summaries with date-range filtering and working CSV export of filtered records.
- **Settings**: Persistent organization profile, administrator details, working hours / late threshold, and dynamic department management stored in SQLite.

## Folder Structure

```text
├── database/
│   └── db.js               # SQLite initialization, schema, constraints, and sample seed data
├── routes/
│   ├── attendance.js       # Daily attendance, bulk save, history, and duplicate checks
│   ├── dashboard.js        # Live dashboard stats, 7-day trend, and department summary
│   ├── employees.js        # Employee CRUD and detailed attendance summary
│   ├── reports.js          # Aggregated reports and CSV export
│   └── settings.js         # Organization & department settings
├── public/
│   ├── css/style.css       # Responsive HR dashboard styles
│   ├── js/
│   │   ├── app.js          # Core navigation, API client, modals, toasts, global search
│   │   ├── attendance.js   # Daily attendance sheet & single-record modal
│   │   ├── dashboard.js    # Dashboard KPIs & Chart.js graphs
│   │   ├── employees.js    # Employee CRUD & detail modal
│   │   ├── history.js      # Attendance history filters & pagination
│   │   ├── reports.js      # Report views & CSV export
│   │   └── settings.js     # Organization & department configuration
│   └── index.html          # Single-page application shell
├── server.js               # Express server entry point (port 3000)
└── package.json
```

## Installation & Running Locally

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Start the application**:
   ```bash
   npm start
   ```
   (Or `npm run dev` / `node server.js`.)

3. **Open in your browser**:
   Visit `http://localhost:3000`.

On first startup, `database/db.js` automatically creates `attendease.db`, enforces foreign keys and unique constraints, and seeds 14 clearly labeled sample employees along with 7 days of sample attendance data. All edits and new records persist permanently in SQLite across page refreshes and server restarts.
