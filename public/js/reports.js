window.AttendEase.reports = {
  reportType: 'employee',

  init() {
    const app = window.AttendEase;
    const startEl = document.getElementById('rep-start-date');
    const endEl = document.getElementById('rep-end-date');
    const monthEl = document.getElementById('rep-month-input');

    if (startEl && !startEl.value) startEl.value = app.getRelativeDate(-30);
    if (endEl && !endEl.value) endEl.value = app.getTodayDate();
    if (monthEl && !monthEl.value) monthEl.value = app.getTodayDate().slice(0, 7);

    document.querySelectorAll('.seg-tab[data-report-type]').forEach((tab) => {
      tab.addEventListener('click', () => {
        this.reportType = tab.dataset.reportType;
        document.querySelectorAll('.seg-tab[data-report-type]').forEach((t) => {
          t.classList.toggle('active', t === tab);
        });
        this.toggleDateInputs();
        this.load();
      });
    });

    document.getElementById('rep-generate-btn')?.addEventListener('click', () => this.load());
    document.getElementById('rep-dept-filter')?.addEventListener('change', () => this.load());
    document.getElementById('rep-emp-filter')?.addEventListener('change', () => this.load());
    document.getElementById('rep-export-csv-btn')?.addEventListener('click', () => this.exportCsv());

    this.toggleDateInputs();
  },

  toggleDateInputs() {
    const isMonthly = this.reportType === 'monthly';
    document.getElementById('rep-start-group')?.classList.toggle('hidden', isMonthly);
    document.getElementById('rep-end-group')?.classList.toggle('hidden', isMonthly);
    document.getElementById('rep-month-group')?.classList.toggle('hidden', !isMonthly);
  },

  buildQueryParams() {
    return new URLSearchParams({
      type: this.reportType,
      startDate: document.getElementById('rep-start-date')?.value || '',
      endDate: document.getElementById('rep-end-date')?.value || '',
      month: document.getElementById('rep-month-input')?.value || '',
      department: document.getElementById('rep-dept-filter')?.value || 'All',
      employeeId: document.getElementById('rep-emp-filter')?.value || 'All',
    });
  },

  async load() {
    const app = window.AttendEase;
    const params = this.buildQueryParams();

    try {
      const data = await app.apiFetch(`/api/reports?${params.toString()}`);
      this.renderSummary(data.summary);
      this.renderTable(data.type, data.rows || []);
    } catch (err) {
      app.showToast(err.message || 'Failed to generate report.', 'error');
    }
  },

  renderSummary(sum) {
    document.getElementById('rep-kpi-days').textContent = sum.total_working_days;
    document.getElementById('rep-kpi-present').textContent = sum.present_count;
    document.getElementById('rep-kpi-absent').textContent = sum.absent_count;
    document.getElementById('rep-kpi-late').textContent = sum.late_count;
    document.getElementById('rep-kpi-halfday').textContent = sum.half_day_count;
    document.getElementById('rep-kpi-rate').textContent = `${sum.attendance_percentage}%`;
  },

  renderTable(type, rows) {
    const app = window.AttendEase;
    const thead = document.getElementById('reports-thead');
    const tbody = document.getElementById('reports-tbody');
    if (!thead || !tbody) return;

    if (type === 'daily') {
      thead.innerHTML = `
        <tr>
          <th>Date</th>
          <th class="text-right">Records</th>
          <th class="text-right">Present</th>
          <th class="text-right">Absent</th>
          <th class="text-right">Late</th>
          <th class="text-right">Half-day</th>
          <th class="text-right">Attendance %</th>
        </tr>`;
    } else if (type === 'monthly') {
      thead.innerHTML = `
        <tr>
          <th>Month</th>
          <th class="text-right">Working Days</th>
          <th class="text-right">Records</th>
          <th class="text-right">Present</th>
          <th class="text-right">Absent</th>
          <th class="text-right">Late</th>
          <th class="text-right">Half-day</th>
          <th class="text-right">Attendance %</th>
        </tr>`;
    } else if (type === 'department') {
      thead.innerHTML = `
        <tr>
          <th>Department</th>
          <th class="text-right">Employees</th>
          <th class="text-right">Records</th>
          <th class="text-right">Present</th>
          <th class="text-right">Absent</th>
          <th class="text-right">Late</th>
          <th class="text-right">Half-day</th>
          <th class="text-right">Attendance %</th>
        </tr>`;
    } else {
      thead.innerHTML = `
        <tr>
          <th>Employee ID</th>
          <th>Employee Name</th>
          <th>Department</th>
          <th class="text-right">Recorded Days</th>
          <th class="text-right">Present</th>
          <th class="text-right">Absent</th>
          <th class="text-right">Late</th>
          <th class="text-right">Half-day</th>
          <th class="text-right">Attendance %</th>
        </tr>`;
    }

    if (rows.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="9">
            <div class="empty-state">
              <div class="empty-state-title">No records in this report range</div>
              <p class="empty-state-desc">Adjust the date range or filters to analyze saved attendance records.</p>
            </div>
          </td>
        </tr>`;
      return;
    }

    if (type === 'daily') {
      tbody.innerHTML = rows
        .map(
          (r) => `
        <tr>
          <td class="tabular-nums font-semibold">${app.formatDisplayDate(r.label)}</td>
          <td class="text-right tabular-nums">${r.total_records}</td>
          <td class="text-right tabular-nums text-green">${r.present_count}</td>
          <td class="text-right tabular-nums text-red">${r.absent_count}</td>
          <td class="text-right tabular-nums text-amber">${r.late_count}</td>
          <td class="text-right tabular-nums text-blue">${r.half_day_count}</td>
          <td class="text-right tabular-nums font-semibold">${r.attendance_percentage}%</td>
        </tr>`
        )
        .join('');
    } else if (type === 'monthly') {
      tbody.innerHTML = rows
        .map(
          (r) => `
        <tr>
          <td class="font-mono tabular-nums font-semibold">${app.escapeHtml(r.label)}</td>
          <td class="text-right tabular-nums">${r.working_days}</td>
          <td class="text-right tabular-nums">${r.total_records}</td>
          <td class="text-right tabular-nums text-green">${r.present_count}</td>
          <td class="text-right tabular-nums text-red">${r.absent_count}</td>
          <td class="text-right tabular-nums text-amber">${r.late_count}</td>
          <td class="text-right tabular-nums text-blue">${r.half_day_count}</td>
          <td class="text-right tabular-nums font-semibold">${r.attendance_percentage}%</td>
        </tr>`
        )
        .join('');
    } else if (type === 'department') {
      tbody.innerHTML = rows
        .map(
          (r) => `
        <tr>
          <td class="font-semibold">${app.escapeHtml(r.label)}</td>
          <td class="text-right tabular-nums">${r.employee_count}</td>
          <td class="text-right tabular-nums">${r.total_records}</td>
          <td class="text-right tabular-nums text-green">${r.present_count}</td>
          <td class="text-right tabular-nums text-red">${r.absent_count}</td>
          <td class="text-right tabular-nums text-amber">${r.late_count}</td>
          <td class="text-right tabular-nums text-blue">${r.half_day_count}</td>
          <td class="text-right tabular-nums font-semibold">${r.attendance_percentage}%</td>
        </tr>`
        )
        .join('');
    } else {
      tbody.innerHTML = rows
        .map(
          (r) => `
        <tr>
          <td class="font-mono tabular-nums">${app.escapeHtml(r.employee_code)}</td>
          <td>
            <button class="emp-cell-link" data-detail-id="${r.employee_id}">${app.escapeHtml(r.label)}</button>
            <div class="text-xs text-muted">${app.escapeHtml(r.designation)}</div>
          </td>
          <td>${app.escapeHtml(r.department)}</td>
          <td class="text-right tabular-nums">${r.total_records}</td>
          <td class="text-right tabular-nums text-green">${r.present_count}</td>
          <td class="text-right tabular-nums text-red">${r.absent_count}</td>
          <td class="text-right tabular-nums text-amber">${r.late_count}</td>
          <td class="text-right tabular-nums text-blue">${r.half_day_count}</td>
          <td class="text-right tabular-nums font-semibold">${r.attendance_percentage}%</td>
        </tr>`
        )
        .join('');

      tbody.querySelectorAll('[data-detail-id]').forEach((btn) => {
        btn.addEventListener('click', () => app.employees?.openDetails(Number(btn.dataset.detailId)));
      });
    }
  },

  exportCsv() {
    const app = window.AttendEase;
    const params = this.buildQueryParams();
    const url = `/api/reports/export?${params.toString()}`;

    const link = document.createElement('a');
    link.href = url;
    link.download = `attendease-report.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();

    app.showToast('CSV export started with current filtered records.', 'success');
  },
};
