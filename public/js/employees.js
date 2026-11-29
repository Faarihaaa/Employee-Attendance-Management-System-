window.AttendEase.employees = {
  items: [],

  init() {
    const searchEl = document.getElementById('emp-search-input');
    const deptEl = document.getElementById('emp-dept-filter');
    const statusEl = document.getElementById('emp-status-filter');
    const sortEl = document.getElementById('emp-sort-select');

    searchEl?.addEventListener('input', () => this.load());
    deptEl?.addEventListener('change', () => this.load());
    statusEl?.addEventListener('change', () => this.load());
    sortEl?.addEventListener('change', () => this.load());

    document.getElementById('add-employee-btn')?.addEventListener('click', () => this.openAddModal());
    document.getElementById('employee-form')?.addEventListener('submit', (e) => this.handleFormSubmit(e));
  },

  async load() {
    const app = window.AttendEase;
    const search = document.getElementById('emp-search-input')?.value.trim() || '';
    const department = document.getElementById('emp-dept-filter')?.value || 'All';
    const status = document.getElementById('emp-status-filter')?.value || 'All';
    const sortVal = document.getElementById('emp-sort-select')?.value || 'employee_code:asc';
    const [sortBy, sortOrder] = sortVal.split(':');

    const params = new URLSearchParams({ search, department, status, sortBy, sortOrder });

    try {
      const data = await app.apiFetch(`/api/employees?${params.toString()}`);
      this.items = data.employees || [];
      this.renderTable();
    } catch (err) {
      app.showToast(err.message || 'Failed to load employees.', 'error');
    }
  },

  renderTable() {
    const app = window.AttendEase;
    const tbody = document.getElementById('employees-tbody');
    const countLabel = document.getElementById('emp-count-label');
    if (!tbody) return;

    if (countLabel) {
      countLabel.textContent = `Showing ${this.items.length} employee${this.items.length === 1 ? '' : 's'}`;
    }

    if (this.items.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8">
            <div class="empty-state">
              <div class="empty-state-title">No matching employees found</div>
              <p class="empty-state-desc">Try clearing filters or click "Add Employee" to create a new profile.</p>
            </div>
          </td>
        </tr>`;
      return;
    }

    tbody.innerHTML = this.items
      .map(
        (emp) => `
      <tr>
        <td class="font-mono tabular-nums">
          ${app.escapeHtml(emp.employee_code)}
          ${emp.is_sample ? '<div class="text-xs text-muted">Sample</div>' : ''}
        </td>
        <td>
          <button class="emp-cell-link" data-action="view" data-id="${emp.id}">${app.escapeHtml(emp.name)}</button>
          <div class="text-xs text-muted">${app.escapeHtml(emp.email)}</div>
        </td>
        <td>${app.escapeHtml(emp.department)}</td>
        <td>${app.escapeHtml(emp.designation)}</td>
        <td class="tabular-nums">${app.escapeHtml(emp.phone || '—')}</td>
        <td class="tabular-nums">${app.formatDisplayDate(emp.joining_date)}</td>
        <td>${app.renderStatusBadge(emp.status)}</td>
        <td class="text-right">
          <div class="row-actions">
            <button class="icon-btn" title="View Details" aria-label="View details for ${app.escapeHtml(emp.name)}" data-action="view" data-id="${emp.id}">
              <i data-lucide="eye"></i>
            </button>
            <button class="icon-btn" title="Edit Employee" aria-label="Edit ${app.escapeHtml(emp.name)}" data-action="edit" data-id="${emp.id}">
              <i data-lucide="pencil"></i>
            </button>
            <button class="icon-btn text-red" title="Delete Employee" aria-label="Delete ${app.escapeHtml(emp.name)}" data-action="delete" data-id="${emp.id}">
              <i data-lucide="trash-2"></i>
            </button>
          </div>
        </td>
      </tr>`
      )
      .join('');

    tbody.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.id);
        const action = btn.dataset.action;
        if (action === 'view') this.openDetails(id);
        if (action === 'edit') this.openEditModal(id);
        if (action === 'delete') this.deleteEmployee(id);
      });
    });

    app.refreshIcons();
  },

  openAddModal() {
    const app = window.AttendEase;
    document.getElementById('emp-modal-title').textContent = 'Add Employee';
    document.getElementById('emp-form-submit-btn').textContent = 'Add Employee';
    document.getElementById('emp-form-id').value = '';
    document.getElementById('emp-form-name').value = '';
    document.getElementById('emp-form-email').value = '';
    document.getElementById('emp-form-phone').value = '';
    document.getElementById('emp-form-designation').value = '';
    document.getElementById('emp-form-joining').value = app.getTodayDate();
    document.getElementById('emp-form-status').value = 'Active';
    document.getElementById('emp-form-code').value = 'Auto-generated';
    app.populateDepartmentSelect('emp-form-dept', false);
    this.hideFormError();
    app.openModal('employee-modal');
  },

  openEditModal(id) {
    const app = window.AttendEase;
    const emp = this.items.find((e) => e.id === id) || app.state.allEmployees.find((e) => e.id === id);
    if (!emp) return;

    document.getElementById('emp-modal-title').textContent = 'Edit Employee';
    document.getElementById('emp-form-submit-btn').textContent = 'Save Changes';
    document.getElementById('emp-form-id').value = emp.id;
    document.getElementById('emp-form-name').value = emp.name;
    document.getElementById('emp-form-email').value = emp.email;
    document.getElementById('emp-form-phone').value = emp.phone || '';
    app.populateDepartmentSelect('emp-form-dept', false, emp.department);
    document.getElementById('emp-form-designation').value = emp.designation;
    document.getElementById('emp-form-joining').value = emp.joining_date;
    document.getElementById('emp-form-status').value = emp.status;
    document.getElementById('emp-form-code').value = emp.employee_code;
    this.hideFormError();
    app.openModal('employee-modal');
  },

  showFormError(msg) {
    const el = document.getElementById('emp-form-error');
    if (el) {
      el.textContent = msg;
      el.classList.remove('hidden');
    }
  },

  hideFormError() {
    const el = document.getElementById('emp-form-error');
    if (el) {
      el.textContent = '';
      el.classList.add('hidden');
    }
  },

  async handleFormSubmit(e) {
    e.preventDefault();
    const app = window.AttendEase;
    this.hideFormError();

    const id = document.getElementById('emp-form-id').value.trim();
    const payload = {
      name: document.getElementById('emp-form-name').value.trim(),
      email: document.getElementById('emp-form-email').value.trim(),
      phone: document.getElementById('emp-form-phone').value.trim(),
      department: document.getElementById('emp-form-dept').value.trim(),
      designation: document.getElementById('emp-form-designation').value.trim(),
      joining_date: document.getElementById('emp-form-joining').value.trim(),
      status: document.getElementById('emp-form-status').value.trim(),
    };

    if (!payload.name || payload.name.length < 2) {
      return this.showFormError('Please enter the employee full name (at least 2 characters).');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) {
      return this.showFormError('Please enter a valid email address.');
    }
    if (!payload.department) {
      return this.showFormError('Please select a department.');
    }
    if (!payload.designation) {
      return this.showFormError('Please enter a designation.');
    }
    if (!payload.joining_date) {
      return this.showFormError('Please select a joining date.');
    }

    try {
      const btn = document.getElementById('emp-form-submit-btn');
      btn.disabled = true;

      if (id) {
        const res = await app.apiFetch(`/api/employees/${id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        app.showToast(res.message || 'Employee updated.', 'success');
      } else {
        const res = await app.apiFetch('/api/employees', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        app.showToast(res.message || 'Employee added.', 'success');
      }

      app.closeModal('employee-modal');
      await app.loadSharedReferenceData();
      await this.load();
      app.refreshNotifications();
    } catch (err) {
      this.showFormError(err.message || 'Unable to save employee.');
    } finally {
      document.getElementById('emp-form-submit-btn').disabled = false;
    }
  },

  async deleteEmployee(id) {
    const app = window.AttendEase;
    const emp = this.items.find((e) => e.id === id);
    const name = emp ? emp.name : 'this employee';

    const confirmed = await app.confirmDialog({
      title: 'Delete Employee',
      message: `Are you sure you want to delete ${name}? All associated attendance records for this employee will also be permanently removed.`,
      confirmText: 'Delete Employee',
      isDanger: true,
    });

    if (!confirmed) return;

    try {
      const res = await app.apiFetch(`/api/employees/${id}`, { method: 'DELETE' });
      app.showToast(res.message || 'Employee deleted.', 'success');
      await app.loadSharedReferenceData();
      await this.load();
      app.refreshNotifications();
    } catch (err) {
      app.showToast(err.message || 'Failed to delete employee.', 'error');
    }
  },

  async openDetails(id) {
    const app = window.AttendEase;
    try {
      const data = await app.apiFetch(`/api/employees/${id}`);
      const emp = data.employee;
      const sum = data.summary;
      const history = data.history || [];

      document.getElementById('detail-avatar').textContent = app.getInitials(emp.name);
      document.getElementById('detail-modal-name').textContent = emp.name;
      document.getElementById('detail-modal-meta').textContent =
        `${emp.employee_code} · ${emp.department} · ${emp.designation}`;

      document.getElementById('detail-code').textContent = emp.employee_code;
      document.getElementById('detail-dept').textContent = emp.department;
      document.getElementById('detail-designation').textContent = emp.designation;
      document.getElementById('detail-joining').textContent = app.formatDisplayDate(emp.joining_date);
      document.getElementById('detail-email').textContent = emp.email;
      document.getElementById('detail-phone').textContent = emp.phone || '—';
      document.getElementById('detail-status').innerHTML = app.renderStatusBadge(emp.status);
      document.getElementById('detail-origin').textContent = emp.is_sample ? 'Sample Seeded Profile' : 'Added Record';

      document.getElementById('detail-present').textContent = sum.present_days;
      document.getElementById('detail-absent').textContent = sum.absent_days;
      document.getElementById('detail-late').textContent = sum.late_days;
      document.getElementById('detail-halfday').textContent = sum.half_days;
      document.getElementById('detail-rate').textContent = `${sum.attendance_percentage}%`;

      const histTbody = document.getElementById('detail-history-tbody');
      if (history.length === 0) {
        histTbody.innerHTML =
          '<tr><td colspan="5" class="empty-state">No attendance records found for this employee yet.</td></tr>';
      } else {
        histTbody.innerHTML = history
          .map(
            (h) => `
          <tr>
            <td class="tabular-nums">${app.formatDisplayDate(h.attendance_date)}</td>
            <td>${app.renderStatusBadge(h.status)}</td>
            <td class="font-mono tabular-nums">${app.escapeHtml(h.check_in_time || '—')}</td>
            <td class="font-mono tabular-nums">${app.escapeHtml(h.check_out_time || '—')}</td>
            <td class="text-muted">${app.escapeHtml(h.remarks || '—')}</td>
          </tr>`
          )
          .join('');
      }

      app.openModal('employee-detail-modal');
    } catch (err) {
      app.showToast(err.message || 'Unable to load employee details.', 'error');
    }
  },
};
