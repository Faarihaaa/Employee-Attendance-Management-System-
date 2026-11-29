window.AttendEase.history = {
  page: 1,
  totalPages: 1,
  records: [],

  init() {
    const app = window.AttendEase;
    const startEl = document.getElementById('hist-start-date');
    const endEl = document.getElementById('hist-end-date');

    if (startEl && !startEl.value) startEl.value = app.getRelativeDate(-30);
    if (endEl && !endEl.value) endEl.value = app.getTodayDate();

    const triggerReload = () => {
      this.page = 1;
      this.load();
    };

    startEl?.addEventListener('change', triggerReload);
    endEl?.addEventListener('change', triggerReload);
    document.getElementById('hist-emp-filter')?.addEventListener('change', triggerReload);
    document.getElementById('hist-dept-filter')?.addEventListener('change', triggerReload);
    document.getElementById('hist-status-filter')?.addEventListener('change', triggerReload);
    document.getElementById('hist-search-input')?.addEventListener('input', triggerReload);

    document.getElementById('hist-clear-filters-btn')?.addEventListener('click', () => {
      startEl.value = app.getRelativeDate(-30);
      endEl.value = app.getTodayDate();
      document.getElementById('hist-emp-filter').value = 'All';
      document.getElementById('hist-dept-filter').value = 'All';
      document.getElementById('hist-status-filter').value = 'All';
      document.getElementById('hist-search-input').value = '';
      this.page = 1;
      this.load();
    });

    document.getElementById('hist-prev-btn')?.addEventListener('click', () => {
      if (this.page > 1) {
        this.page--;
        this.load();
      }
    });

    document.getElementById('hist-next-btn')?.addEventListener('click', () => {
      if (this.page < this.totalPages) {
        this.page++;
        this.load();
      }
    });
  },

  async load() {
    const app = window.AttendEase;
    const params = new URLSearchParams({
      startDate: document.getElementById('hist-start-date')?.value || '',
      endDate: document.getElementById('hist-end-date')?.value || '',
      employeeId: document.getElementById('hist-emp-filter')?.value || 'All',
      department: document.getElementById('hist-dept-filter')?.value || 'All',
      status: document.getElementById('hist-status-filter')?.value || 'All',
      search: document.getElementById('hist-search-input')?.value.trim() || '',
      page: String(this.page),
      limit: '15',
    });

    try {
      const data = await app.apiFetch(`/api/attendance/history?${params.toString()}`);
      this.records = data.records || [];
      const pag = data.pagination || { total: 0, page: 1, totalPages: 1 };
      this.page = pag.page;
      this.totalPages = pag.totalPages;

      document.getElementById('hist-total-label').textContent =
        `${pag.total} attendance record${pag.total === 1 ? '' : 's'} found`;
      document.getElementById('hist-page-info').textContent = `Page ${pag.page} of ${pag.totalPages}`;

      document.getElementById('hist-prev-btn').disabled = pag.page <= 1;
      document.getElementById('hist-next-btn').disabled = pag.page >= pag.totalPages;

      this.renderTable();
    } catch (err) {
      app.showToast(err.message || 'Failed to load attendance history.', 'error');
    }
  },

  renderTable() {
    const app = window.AttendEase;
    const tbody = document.getElementById('history-tbody');
    if (!tbody) return;

    if (this.records.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="9">
            <div class="empty-state">
              <div class="empty-state-title">No attendance history records</div>
              <p class="empty-state-desc">Try widening the date range or clearing active filters.</p>
            </div>
          </td>
        </tr>`;
      return;
    }

    tbody.innerHTML = this.records
      .map(
        (r) => `
      <tr>
        <td class="tabular-nums font-semibold">${app.formatDisplayDate(r.attendance_date)}</td>
        <td class="font-mono tabular-nums">${app.escapeHtml(r.employee_code)}</td>
        <td>
          <button class="emp-cell-link" data-detail-id="${r.employee_id}">${app.escapeHtml(r.name)}</button>
        </td>
        <td>${app.escapeHtml(r.department)}</td>
        <td>${app.renderStatusBadge(r.status)}</td>
        <td class="font-mono tabular-nums">${app.escapeHtml(r.check_in_time || '—')}</td>
        <td class="font-mono tabular-nums">${app.escapeHtml(r.check_out_time || '—')}</td>
        <td class="text-muted">${app.escapeHtml(r.remarks || '—')}</td>
        <td class="text-right">
          <div class="row-actions">
            <button class="icon-btn" title="Edit Record" aria-label="Edit attendance record" data-edit-id="${r.id}">
              <i data-lucide="pencil"></i>
            </button>
            <button class="icon-btn text-red" title="Delete Record" aria-label="Delete attendance record" data-del-id="${r.id}">
              <i data-lucide="trash-2"></i>
            </button>
          </div>
        </td>
      </tr>`
      )
      .join('');

    tbody.querySelectorAll('[data-detail-id]').forEach((btn) => {
      btn.addEventListener('click', () => app.employees?.openDetails(Number(btn.dataset.detailId)));
    });

    tbody.querySelectorAll('[data-edit-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rec = this.records.find((x) => x.id === Number(btn.dataset.editId));
        if (rec) app.attendance?.openSingleModal(rec);
      });
    });

    tbody.querySelectorAll('[data-del-id]').forEach((btn) => {
      btn.addEventListener('click', () => this.deleteRecord(Number(btn.dataset.delId)));
    });

    app.refreshIcons();
  },

  async deleteRecord(id) {
    const app = window.AttendEase;
    const confirmed = await app.confirmDialog({
      title: 'Delete Attendance Record',
      message: 'Remove this saved attendance entry from the database?',
      confirmText: 'Delete Record',
      isDanger: true,
    });
    if (!confirmed) return;

    try {
      const res = await app.apiFetch(`/api/attendance/${id}`, { method: 'DELETE' });
      app.showToast(res.message || 'Record removed.', 'success');
      await this.load();
      app.refreshNotifications();
    } catch (err) {
      app.showToast(err.message || 'Failed to delete record.', 'error');
    }
  },
};
