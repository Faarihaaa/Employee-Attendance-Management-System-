window.AttendEase.attendance = {
  rows: [],
  drafts: {}, // employee_id -> { status, check_in_time, check_out_time, remarks, dirty }

  init() {
    const app = window.AttendEase;
    const dateInput = document.getElementById('att-date-input');
    if (dateInput && !dateInput.value) {
      dateInput.value = app.getTodayDate();
    }

    dateInput?.addEventListener('change', () => this.load());
    document.getElementById('att-today-btn')?.addEventListener('click', () => {
      dateInput.value = app.getTodayDate();
      this.load();
    });

    document.getElementById('att-search-input')?.addEventListener('input', () => this.load());
    document.getElementById('att-dept-filter')?.addEventListener('change', () => this.load());

    document.getElementById('att-mark-all-present-btn')?.addEventListener('click', () => this.markAllPresent());
    document.getElementById('att-reset-unsaved-btn')?.addEventListener('click', () => this.resetUnsaved());
    document.getElementById('att-clear-date-btn')?.addEventListener('click', () => this.clearDateAttendance());
    document.getElementById('att-save-all-btn')?.addEventListener('click', () => this.saveAll());

    document.getElementById('att-single-entry-btn')?.addEventListener('click', () => this.openSingleModal());
    document.getElementById('attendance-single-form')?.addEventListener('submit', (e) => this.handleSingleFormSubmit(e));
  },

  async load() {
    const app = window.AttendEase;
    const date = document.getElementById('att-date-input')?.value || app.getTodayDate();
    const search = document.getElementById('att-search-input')?.value.trim() || '';
    const department = document.getElementById('att-dept-filter')?.value || 'All';

    const params = new URLSearchParams({ date, search, department });

    try {
      const data = await app.apiFetch(`/api/attendance?${params.toString()}`);
      this.rows = data.records || [];
      this.drafts = {};
      for (const r of this.rows) {
        this.drafts[r.employee_id] = {
          status: r.attendance_status || '',
          check_in_time: r.check_in_time || '',
          check_out_time: r.check_out_time || '',
          remarks: r.remarks || '',
          dirty: false,
        };
      }
      this.renderTable();
      this.updateSummaryStrip();
    } catch (err) {
      app.showToast(err.message || 'Failed to load attendance sheet.', 'error');
    }
  },

  updateSummaryStrip() {
    let total = this.rows.length;
    let saved = 0;
    let present = 0;
    let absent = 0;
    let late = 0;
    let halfday = 0;

    for (const r of this.rows) {
      if (r.attendance_status) saved++;
      const draft = this.drafts[r.employee_id];
      const st = draft ? draft.status : r.attendance_status;
      if (st === 'Present') present++;
      if (st === 'Absent') absent++;
      if (st === 'Late') late++;
      if (st === 'Half-day') halfday++;
    }

    document.getElementById('att-sum-total').textContent = total;
    document.getElementById('att-sum-marked').textContent = saved;
    document.getElementById('att-sum-present').textContent = present;
    document.getElementById('att-sum-absent').textContent = absent;
    document.getElementById('att-sum-late').textContent = late;
    document.getElementById('att-sum-halfday').textContent = halfday;
  },

  renderTable() {
    const app = window.AttendEase;
    const tbody = document.getElementById('attendance-tbody');
    if (!tbody) return;

    if (this.rows.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8">
            <div class="empty-state">
              <div class="empty-state-title">No employees match your filters</div>
              <p class="empty-state-desc">Adjust search or department filters to view active staff.</p>
            </div>
          </td>
        </tr>`;
      return;
    }

    const statuses = [
      { value: 'Present', cls: 'active-present' },
      { value: 'Absent', cls: 'active-absent' },
      { value: 'Late', cls: 'active-late' },
      { value: 'Half-day', cls: 'active-halfday' },
    ];

    tbody.innerHTML = this.rows
      .map((r) => {
        const draft = this.drafts[r.employee_id];
        const isSaved = Boolean(r.attendance_id);
        let stateLabel = '<span class="text-xs text-muted">Not marked</span>';
        if (draft.dirty) {
          stateLabel = '<span class="text-xs text-amber font-semibold">Unsaved changes</span>';
        } else if (isSaved) {
          stateLabel = `<span class="text-xs text-green font-semibold">Saved (${app.escapeHtml(r.attendance_status)})</span>`;
        }

        const statusBtns = statuses
          .map(
            (s) => `
          <button
            type="button"
            class="status-choice-btn ${draft.status === s.value ? s.cls : ''}"
            data-emp-id="${r.employee_id}"
            data-status="${s.value}"
          >${s.value}</button>`
          )
          .join('');

        return `
        <tr data-row-emp="${r.employee_id}">
          <td>
            <button class="emp-cell-link" data-detail-id="${r.employee_id}">${app.escapeHtml(r.name)}</button>
            <div class="text-xs text-muted font-mono">${app.escapeHtml(r.employee_code)} · ${app.escapeHtml(r.designation)}</div>
          </td>
          <td>${app.escapeHtml(r.department)}</td>
          <td>
            <div class="status-btn-group" role="group" aria-label="Status for ${app.escapeHtml(r.name)}">
              ${statusBtns}
            </div>
          </td>
          <td>
            <input type="time" class="form-input table-time-input" data-field="check_in_time" data-emp-id="${r.employee_id}" value="${app.escapeHtml(draft.check_in_time)}" ${draft.status === 'Absent' ? 'disabled' : ''} />
          </td>
          <td>
            <input type="time" class="form-input table-time-input" data-field="check_out_time" data-emp-id="${r.employee_id}" value="${app.escapeHtml(draft.check_out_time)}" ${draft.status === 'Absent' ? 'disabled' : ''} />
          </td>
          <td>
            <input type="text" class="form-input table-remarks-input" data-field="remarks" data-emp-id="${r.employee_id}" placeholder="Optional remarks..." value="${app.escapeHtml(draft.remarks)}" />
          </td>
          <td data-state-cell="${r.employee_id}">${stateLabel}</td>
          <td class="text-right">
            <button type="button" class="btn btn-secondary btn-sm" data-save-row="${r.employee_id}">
              ${isSaved ? 'Update' : 'Save'}
            </button>
          </td>
        </tr>`;
      })
      .join('');

    // Wire row status buttons
    tbody.querySelectorAll('.status-choice-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const empId = Number(btn.dataset.empId);
        const status = btn.dataset.status;
        this.setDraftStatus(empId, status);
      });
    });

    // Wire inputs
    tbody.querySelectorAll('[data-field]').forEach((input) => {
      input.addEventListener('input', () => {
        const empId = Number(input.dataset.empId);
        const field = input.dataset.field;
        if (this.drafts[empId]) {
          this.drafts[empId][field] = input.value;
          this.drafts[empId].dirty = true;
          this.refreshRowStateCell(empId);
        }
      });
    });

    // Wire per-row save
    tbody.querySelectorAll('[data-save-row]').forEach((btn) => {
      btn.addEventListener('click', () => this.saveSingleRow(Number(btn.dataset.saveRow)));
    });

    // Wire employee detail click
    tbody.querySelectorAll('[data-detail-id]').forEach((btn) => {
      btn.addEventListener('click', () => app.employees?.openDetails(Number(btn.dataset.detailId)));
    });
  },

  setDraftStatus(empId, status) {
    const app = window.AttendEase;
    const draft = this.drafts[empId];
    if (!draft) return;

    draft.status = status;
    draft.dirty = true;

    const settings = app.state.settings;
    if (status === 'Absent') {
      draft.check_in_time = '';
      draft.check_out_time = '';
    } else if (!draft.check_in_time) {
      draft.check_in_time = status === 'Late' ? settings.late_after_time : settings.work_start_time;
      if (!draft.check_out_time && status !== 'Half-day') {
        draft.check_out_time = settings.work_end_time;
      }
    }

    this.renderTable();
    this.updateSummaryStrip();
  },

  refreshRowStateCell(empId) {
    const cell = document.querySelector(`[data-state-cell="${empId}"]`);
    const row = this.rows.find((r) => r.employee_id === empId);
    const draft = this.drafts[empId];
    if (!cell || !draft) return;

    if (draft.dirty) {
      cell.innerHTML = '<span class="text-xs text-amber font-semibold">Unsaved changes</span>';
    } else if (row && row.attendance_id) {
      cell.innerHTML = `<span class="text-xs text-green font-semibold">Saved (${window.AttendEase.escapeHtml(row.attendance_status)})</span>`;
    } else {
      cell.innerHTML = '<span class="text-xs text-muted">Not marked</span>';
    }
  },

  markAllPresent() {
    const settings = window.AttendEase.state.settings;
    for (const r of this.rows) {
      const draft = this.drafts[r.employee_id];
      draft.status = 'Present';
      if (!draft.check_in_time) draft.check_in_time = settings.work_start_time;
      if (!draft.check_out_time) draft.check_out_time = settings.work_end_time;
      draft.dirty = true;
    }
    this.renderTable();
    this.updateSummaryStrip();
    window.AttendEase.showToast('Marked visible employees as Present. Click "Save All Changes" to persist.', 'info');
  },

  resetUnsaved() {
    for (const r of this.rows) {
      this.drafts[r.employee_id] = {
        status: r.attendance_status || '',
        check_in_time: r.check_in_time || '',
        check_out_time: r.check_out_time || '',
        remarks: r.remarks || '',
        dirty: false,
      };
    }
    this.renderTable();
    this.updateSummaryStrip();
    window.AttendEase.showToast('Reverted unsaved changes.', 'info');
  },

  async saveSingleRow(empId) {
    const app = window.AttendEase;
    const date = document.getElementById('att-date-input')?.value || app.getTodayDate();
    const row = this.rows.find((r) => r.employee_id === empId);
    const draft = this.drafts[empId];
    if (!row || !draft) return;

    if (!draft.status) {
      app.showToast(`Please select a status for ${row.name} before saving.`, 'error');
      return;
    }

    try {
      if (row.attendance_id) {
        const res = await app.apiFetch(`/api/attendance/${row.attendance_id}`, {
          method: 'PUT',
          body: JSON.stringify({
            status: draft.status,
            check_in_time: draft.check_in_time,
            check_out_time: draft.check_out_time,
            remarks: draft.remarks,
          }),
        });
        app.showToast(res.message || `Updated attendance for ${row.name}.`, 'success');
      } else {
        const res = await app.apiFetch('/api/attendance', {
          method: 'POST',
          body: JSON.stringify({
            employee_id: empId,
            attendance_date: date,
            status: draft.status,
            check_in_time: draft.check_in_time,
            check_out_time: draft.check_out_time,
            remarks: draft.remarks,
          }),
        });
        app.showToast(res.message || `Saved attendance for ${row.name}.`, 'success');
      }
      await this.load();
      app.refreshNotifications();
    } catch (err) {
      app.showToast(err.message || 'Failed to save attendance.', 'error');
    }
  },

  async saveAll() {
    const app = window.AttendEase;
    const date = document.getElementById('att-date-input')?.value || app.getTodayDate();

    const toSave = [];
    for (const r of this.rows) {
      const draft = this.drafts[r.employee_id];
      if (draft && draft.status && (draft.dirty || !r.attendance_id)) {
        toSave.push({
          employee_id: r.employee_id,
          status: draft.status,
          check_in_time: draft.check_in_time,
          check_out_time: draft.check_out_time,
          remarks: draft.remarks,
        });
      }
    }

    if (toSave.length === 0) {
      app.showToast('No marked or modified records to save.', 'info');
      return;
    }

    try {
      const res = await app.apiFetch('/api/attendance/bulk', {
        method: 'POST',
        body: JSON.stringify({ date, records: toSave, allowOverwrite: true }),
      });
      app.showToast(res.message || 'Attendance saved successfully.', 'success');
      await this.load();
      app.refreshNotifications();
    } catch (err) {
      app.showToast(err.message || 'Failed to save attendance.', 'error');
    }
  },

  async clearDateAttendance() {
    const app = window.AttendEase;
    const date = document.getElementById('att-date-input')?.value || app.getTodayDate();
    const confirmed = await app.confirmDialog({
      title: 'Clear Saved Attendance',
      message: `Are you sure you want to delete all saved attendance records for ${app.formatDisplayDate(date)}?`,
      confirmText: 'Clear Date Records',
      isDanger: true,
    });

    if (!confirmed) return;

    try {
      const res = await app.apiFetch(`/api/attendance/date/${encodeURIComponent(date)}`, {
        method: 'DELETE',
      });
      app.showToast(res.message || 'Attendance cleared.', 'success');
      await this.load();
      app.refreshNotifications();
    } catch (err) {
      app.showToast(err.message || 'Failed to clear attendance.', 'error');
    }
  },

  openSingleModal(existingRecord = null) {
    const app = window.AttendEase;
    const errEl = document.getElementById('att-modal-error');
    errEl.textContent = '';
    errEl.classList.add('hidden');

    app.populateEmployeeSelect('att-modal-emp', false);
    const empSelect = document.getElementById('att-modal-emp');
    const dateInput = document.getElementById('att-modal-date');

    if (existingRecord) {
      document.getElementById('att-modal-title').textContent = 'Edit Attendance Record';
      document.getElementById('att-modal-id').value = existingRecord.id;
      empSelect.value = String(existingRecord.employee_id);
      empSelect.disabled = true;
      dateInput.value = existingRecord.attendance_date;
      dateInput.disabled = true;
      document.getElementById('att-modal-status').value = existingRecord.status;
      document.getElementById('att-modal-checkin').value = existingRecord.check_in_time || '';
      document.getElementById('att-modal-checkout').value = existingRecord.check_out_time || '';
      document.getElementById('att-modal-remarks').value = existingRecord.remarks || '';
      document.getElementById('att-modal-submit-btn').textContent = 'Update Record';
    } else {
      document.getElementById('att-modal-title').textContent = 'Add Single Attendance Record';
      document.getElementById('att-modal-id').value = '';
      empSelect.disabled = false;
      dateInput.value = document.getElementById('att-date-input')?.value || app.getTodayDate();
      dateInput.disabled = false;
      document.getElementById('att-modal-status').value = 'Present';
      document.getElementById('att-modal-checkin').value = app.state.settings.work_start_time;
      document.getElementById('att-modal-checkout').value = app.state.settings.work_end_time;
      document.getElementById('att-modal-remarks').value = '';
      document.getElementById('att-modal-submit-btn').textContent = 'Save Record';
    }

    app.openModal('attendance-edit-modal');
  },

  async handleSingleFormSubmit(e) {
    e.preventDefault();
    const app = window.AttendEase;
    const errEl = document.getElementById('att-modal-error');
    errEl.classList.add('hidden');

    const recordId = document.getElementById('att-modal-id').value.trim();
    const payload = {
      employee_id: Number(document.getElementById('att-modal-emp').value),
      attendance_date: document.getElementById('att-modal-date').value,
      status: document.getElementById('att-modal-status').value,
      check_in_time: document.getElementById('att-modal-checkin').value,
      check_out_time: document.getElementById('att-modal-checkout').value,
      remarks: document.getElementById('att-modal-remarks').value.trim(),
    };

    try {
      if (recordId) {
        const res = await app.apiFetch(`/api/attendance/${recordId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        app.showToast(res.message || 'Attendance updated.', 'success');
      } else {
        const res = await app.apiFetch('/api/attendance', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        app.showToast(res.message || 'Attendance recorded.', 'success');
      }

      app.closeModal('attendance-edit-modal');
      if (app.state.currentView === 'attendance') await this.load();
      if (app.state.currentView === 'history') await app.history?.load();
      app.refreshNotifications();
    } catch (err) {
      errEl.textContent = err.message || 'Could not save attendance record.';
      errEl.classList.remove('hidden');
    }
  },
};
