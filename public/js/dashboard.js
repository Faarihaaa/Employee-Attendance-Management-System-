window.AttendEase.dashboard = {
  weeklyChart: null,
  breakdownChart: null,
  lastData: null,

  init() {
    document.getElementById('dash-refresh-btn')?.addEventListener('click', () => {
      this.load();
      window.AttendEase.showToast('Dashboard refreshed.', 'info');
    });

    document.getElementById('dash-mark-attendance-btn')?.addEventListener('click', () => {
      window.AttendEase.navigateTo('attendance');
    });

    document.getElementById('dash-view-all-attendance')?.addEventListener('click', () => {
      window.AttendEase.navigateTo('attendance');
    });
  },

  async load() {
    const app = window.AttendEase;
    const today = app.getTodayDate();

    try {
      const data = await app.apiFetch(`/api/dashboard?date=${encodeURIComponent(today)}`);
      this.lastData = data;
      this.renderKpis(data.stats);
      this.renderCharts(data.weekly_trend, data.stats);
      this.renderDepartmentSummary(data.department_summary);
      this.renderRecentActivity(data.recent_activity);
      this.renderTodayTable(data.today_attendance);
      app.refreshIcons();
    } catch (err) {
      app.showToast(err.message || 'Failed to load dashboard data.', 'error');
    }
  },

  renderKpis(stats) {
    document.getElementById('kpi-total-employees').textContent = stats.total_employees;
    document.getElementById('kpi-active-sub').textContent = `${stats.active_employees} active staff`;

    document.getElementById('kpi-present-today').textContent = stats.present_today;
    document.getElementById('kpi-present-sub').textContent =
      stats.half_day_today > 0 ? `+ ${stats.half_day_today} half-day` : 'On-time check-ins';

    document.getElementById('kpi-absent-today').textContent = stats.absent_today;
    document.getElementById('kpi-absent-sub').textContent =
      stats.unmarked_today > 0 ? `${stats.unmarked_today} unmarked` : 'All staff accounted for';

    document.getElementById('kpi-late-today').textContent = stats.late_today;
    document.getElementById('kpi-late-sub').textContent =
      `Past ${window.AttendEase.state.settings.late_after_time} threshold`;

    document.getElementById('kpi-attendance-rate').textContent = `${stats.attendance_rate}%`;
    document.getElementById('kpi-rate-sub').textContent =
      `${stats.marked_today} of ${stats.active_employees} marked today`;
  },

  renderCharts(weeklyTrend, stats) {
    if (typeof window.Chart === 'undefined') return;

    const isDark = document.documentElement.classList.contains('dark');
    const textColor = isDark ? '#cbd5e1' : '#334155';
    const tickColor = isDark ? '#94a3b8' : '#64748b';
    const gridColor = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.06)';
    const surfaceBg = isDark ? '#111a2e' : '#ffffff';
    const unmarkedColor = isDark ? '#334155' : '#cbd5e1';

    // 1. Weekly Attendance Stacked/Grouped Bar Chart
    const weeklyCtx = document.getElementById('weekly-attendance-chart');
    if (weeklyCtx) {
      const labels = weeklyTrend.map((d) => {
        const parts = d.date.split('-');
        const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        return dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
      });

      if (this.weeklyChart) this.weeklyChart.destroy();
      this.weeklyChart = new window.Chart(weeklyCtx, {
        type: 'bar',
        data: {
          labels,
          datasets: [
            {
              label: 'Present',
              data: weeklyTrend.map((d) => d.present),
              backgroundColor: '#16a34a',
              borderRadius: 4,
            },
            {
              label: 'Late',
              data: weeklyTrend.map((d) => d.late),
              backgroundColor: '#d97706',
              borderRadius: 4,
            },
            {
              label: 'Half-day',
              data: weeklyTrend.map((d) => d.half_day),
              backgroundColor: '#2563eb',
              borderRadius: 4,
            },
            {
              label: 'Absent',
              data: weeklyTrend.map((d) => d.absent),
              backgroundColor: '#dc2626',
              borderRadius: 4,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'bottom',
              labels: {
                color: textColor,
                boxWidth: 12,
                padding: 16,
                font: { family: 'Plus Jakarta Sans', size: 12 },
              },
            },
          },
          scales: {
            x: {
              stacked: true,
              grid: { display: false },
              ticks: { color: tickColor },
            },
            y: {
              stacked: true,
              beginAtZero: true,
              grid: { color: gridColor },
              ticks: { precision: 0, color: tickColor },
            },
          },
        },
      });
    }

    // 2. Today's Present vs Absent Doughnut Chart
    const breakdownCtx = document.getElementById('today-breakdown-chart');
    if (breakdownCtx) {
      if (this.breakdownChart) this.breakdownChart.destroy();
      this.breakdownChart = new window.Chart(breakdownCtx, {
        type: 'doughnut',
        data: {
          labels: ['Present', 'Absent', 'Late', 'Half-day', 'Unmarked'],
          datasets: [
            {
              data: [
                stats.present_today,
                stats.absent_today,
                stats.late_today,
                stats.half_day_today,
                stats.unmarked_today,
              ],
              backgroundColor: ['#16a34a', '#dc2626', '#d97706', '#2563eb', unmarkedColor],
              borderWidth: 2,
              borderColor: surfaceBg,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '66%',
          plugins: {
            legend: {
              position: 'bottom',
              labels: {
                color: textColor,
                boxWidth: 12,
                padding: 14,
                font: { family: 'Plus Jakarta Sans', size: 12 },
              },
            },
          },
        },
      });
    }
  },

  renderDepartmentSummary(rows) {
    const app = window.AttendEase;
    const tbody = document.getElementById('dash-dept-tbody');
    if (!tbody) return;

    if (!rows || rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No active departments found.</td></tr>';
      return;
    }

    tbody.innerHTML = rows
      .map(
        (d) => `
      <tr>
        <td class="font-semibold">${app.escapeHtml(d.department)}</td>
        <td class="text-right tabular-nums">${d.total_active}</td>
        <td class="text-right tabular-nums text-green">${d.present_count}</td>
        <td class="text-right tabular-nums text-amber">${d.late_count}</td>
        <td class="text-right tabular-nums text-red">${d.absent_count}</td>
        <td class="text-right tabular-nums font-semibold">${d.attendance_rate}%</td>
      </tr>`
      )
      .join('');
  },

  renderRecentActivity(items) {
    const app = window.AttendEase;
    const container = document.getElementById('dash-activity-list');
    if (!container) return;

    if (!items || items.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-title">No activity recorded yet</div>
          <p class="empty-state-desc">Attendance updates will appear here once saved.</p>
        </div>`;
      return;
    }

    container.innerHTML = items
      .map(
        (item) => `
      <div class="activity-item">
        <div class="activity-main">
          <button class="emp-cell-link activity-title" data-detail-id="${item.employee_id}">
            ${app.escapeHtml(item.name)} (${app.escapeHtml(item.employee_code)})
          </button>
          <span class="activity-sub">${app.escapeHtml(item.department)} · ${app.formatDisplayDate(item.attendance_date)}</span>
        </div>
        <div>${app.renderStatusBadge(item.status)}</div>
      </div>`
      )
      .join('');

    container.querySelectorAll('[data-detail-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.employees?.openDetails(Number(btn.dataset.detailId));
      });
    });
  },

  renderTodayTable(rows) {
    const app = window.AttendEase;
    const tbody = document.getElementById('dash-today-tbody');
    if (!tbody) return;

    if (!rows || rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No active employees found.</td></tr>';
      return;
    }

    tbody.innerHTML = rows
      .map(
        (r) => `
      <tr>
        <td class="font-mono tabular-nums">${app.escapeHtml(r.employee_code)}</td>
        <td>
          <button class="emp-cell-link" data-detail-id="${r.employee_id}">
            ${app.escapeHtml(r.name)}
          </button>
          <div class="text-xs text-muted">${app.escapeHtml(r.designation)}</div>
        </td>
        <td>${app.escapeHtml(r.department)}</td>
        <td>${app.renderStatusBadge(r.status)}</td>
        <td class="font-mono tabular-nums">${app.escapeHtml(r.check_in_time || '—')}</td>
        <td class="font-mono tabular-nums">${app.escapeHtml(r.check_out_time || '—')}</td>
        <td class="text-muted">${app.escapeHtml(r.remarks || '—')}</td>
      </tr>`
      )
      .join('');

    tbody.querySelectorAll('[data-detail-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.employees?.openDetails(Number(btn.dataset.detailId));
      });
    });
  },
};
