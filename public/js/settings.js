window.AttendEase.settings = {
  departmentsDraft: [],
  themeDraft: 'light',
  activeTab: 'general',
  auditPage: 1,
  auditTotalPages: 1,

  init() {
    document.getElementById('settings-form')?.addEventListener('submit', (e) => this.saveSettings(e));
    document.getElementById('set-add-dept-btn')?.addEventListener('click', () => this.addDepartment());
    document.getElementById('set-dark-mode-switch')?.addEventListener('click', () => {
      const nextTheme = this.themeDraft === 'dark' ? 'light' : 'dark';
      this.setTheme(nextTheme);
    });
    document.getElementById('set-theme-light-btn')?.addEventListener('click', () => this.setTheme('light'));
    document.getElementById('set-theme-dark-btn')?.addEventListener('click', () => this.setTheme('dark'));
    document.getElementById('set-backup-db-btn')?.addEventListener('click', () => this.downloadDatabaseBackup());

    document.querySelectorAll('[data-settings-tab]').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => this.switchTab(tabBtn.dataset.settingsTab));
    });

    document.getElementById('audit-refresh-btn')?.addEventListener('click', () => this.loadAuditLogs());
    document.getElementById('audit-search-input')?.addEventListener('input', () => {
      this.auditPage = 1;
      this.loadAuditLogs();
    });
    document.getElementById('audit-entity-filter')?.addEventListener('change', () => {
      this.auditPage = 1;
      this.loadAuditLogs();
    });
    document.getElementById('audit-prev-btn')?.addEventListener('click', () => {
      if (this.auditPage > 1) {
        this.auditPage--;
        this.loadAuditLogs();
      }
    });
    document.getElementById('audit-next-btn')?.addEventListener('click', () => {
      if (this.auditPage < this.auditTotalPages) {
        this.auditPage++;
        this.loadAuditLogs();
      }
    });
  },

  switchTab(tabName) {
    this.activeTab = tabName === 'audit' ? 'audit' : 'general';
    document.querySelectorAll('[data-settings-tab]').forEach((btn) => {
      const isActive = btn.dataset.settingsTab === this.activeTab;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });

    document.getElementById('settings-tab-general')?.classList.toggle('hidden', this.activeTab !== 'general');
    document.getElementById('settings-tab-audit')?.classList.toggle('hidden', this.activeTab !== 'audit');

    if (this.activeTab === 'audit') {
      this.loadAuditLogs();
    }
  },

  async load() {
    const app = window.AttendEase;
    try {
      const data = await app.apiFetch('/api/settings');
      const s = data.settings;
      app.state.settings = s;
      this.departmentsDraft = [...(s.departments || [])];
      this.themeDraft = s.theme === 'dark' ? 'dark' : 'light';

      document.getElementById('set-org-name').value = s.organization_name || '';
      document.getElementById('set-admin-name').value = s.admin_name || '';
      document.getElementById('set-admin-email').value = s.admin_email || '';
      document.getElementById('set-work-start').value = s.work_start_time || '09:00';
      document.getElementById('set-work-end').value = s.work_end_time || '18:00';
      document.getElementById('set-late-time').value = s.late_after_time || '09:15';

      if (data.dbStats) {
        document.getElementById('set-db-emp-count').textContent = data.dbStats.total_employees;
        document.getElementById('set-db-sample-count').textContent =
          `${data.dbStats.sample_employees} (marked clearly as sample data)`;
        document.getElementById('set-db-att-count').textContent = data.dbStats.total_attendance_records;
      }

      this.renderDepartments();
      app.applySettingsToChrome();
      if (this.activeTab === 'audit') {
        await this.loadAuditLogs();
      }
    } catch (err) {
      app.showToast(err.message || 'Failed to load settings.', 'error');
    }
  },

  renderDepartments() {
    const app = window.AttendEase;
    const list = document.getElementById('set-dept-list');
    if (!list) return;

    list.innerHTML = this.departmentsDraft
      .map(
        (dept, idx) => `
      <li class="dept-manage-item">
        <span>${app.escapeHtml(dept)}</span>
        <button type="button" class="icon-btn text-red" title="Remove department" aria-label="Remove ${app.escapeHtml(dept)}" data-remove-dept="${idx}">
          <i data-lucide="trash-2"></i>
        </button>
      </li>`
      )
      .join('');

    list.querySelectorAll('[data-remove-dept]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (this.departmentsDraft.length <= 1) {
          app.showToast('At least one department must remain configured.', 'error');
          return;
        }
        const idx = Number(btn.dataset.removeDept);
        this.departmentsDraft.splice(idx, 1);
        await this.persistCurrentSettings('Department removed and saved.');
      });
    });

    app.refreshIcons();
  },

  async addDepartment() {
    const app = window.AttendEase;
    const input = document.getElementById('set-new-dept-input');
    const name = input.value.trim();

    if (!name) {
      app.showToast('Enter a department name first.', 'error');
      return;
    }

    if (this.departmentsDraft.some((d) => d.toLowerCase() === name.toLowerCase())) {
      app.showToast('This department already exists.', 'error');
      return;
    }

    this.departmentsDraft.push(name);
    input.value = '';
    await this.persistCurrentSettings(`Added department "${name}".`);
  },

  async saveSettings(e) {
    e.preventDefault();
    await this.persistCurrentSettings('Organization settings saved.');
  },

  async setTheme(theme) {
    const nextTheme = theme === 'dark' ? 'dark' : 'light';
    if (this.themeDraft === nextTheme) return;
    this.themeDraft = nextTheme;
    window.AttendEase.state.settings.theme = nextTheme;
    window.AttendEase.applyTheme(nextTheme);
    await this.persistCurrentSettings(`Switched to ${nextTheme === 'dark' ? 'Dark' : 'Light'} mode.`);
  },

  async persistCurrentSettings(successMessage) {
    const app = window.AttendEase;
    const payload = {
      organization_name: document.getElementById('set-org-name').value.trim() || app.state.settings.organization_name,
      admin_name: document.getElementById('set-admin-name').value.trim() || app.state.settings.admin_name,
      admin_email: document.getElementById('set-admin-email').value.trim() || app.state.settings.admin_email,
      work_start_time: document.getElementById('set-work-start').value || app.state.settings.work_start_time,
      work_end_time: document.getElementById('set-work-end').value || app.state.settings.work_end_time,
      late_after_time: document.getElementById('set-late-time').value || app.state.settings.late_after_time,
      theme: this.themeDraft,
      departments: this.departmentsDraft.length > 0 ? this.departmentsDraft : app.state.settings.departments,
    };

    try {
      const res = await app.apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      app.state.settings = res.settings;
      this.departmentsDraft = [...res.settings.departments];
      this.renderDepartments();
      app.applySettingsToChrome();
      app.syncAllSharedDropdowns();
      app.showToast(successMessage || res.message, 'success');
    } catch (err) {
      app.showToast(err.message || 'Failed to save settings.', 'error');
    }
  },

  async downloadDatabaseBackup() {
    const app = window.AttendEase;
    const btn = document.getElementById('set-backup-db-btn');
    if (btn) btn.disabled = true;

    try {
      const response = await fetch('/api/settings/backup');
      if (!response.ok) {
        const errData = await response.json().catch(() => null);
        throw new Error((errData && errData.error) || 'Failed to create database backup.');
      }

      const disposition = response.headers.get('content-disposition') || '';
      const match = /filename="?([^"]+)"?/i.exec(disposition);
      const filename = match ? match[1] : `attendease-backup-${app.getTodayDate()}.db`;

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      app.showToast('SQLite database snapshot downloaded.', 'success');
      if (this.activeTab === 'audit') {
        this.loadAuditLogs();
      }
    } catch (err) {
      app.showToast(err.message || 'Could not download database backup.', 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  },

  formatActionLabel(action) {
    const map = {
      CREATE_EMPLOYEE: { label: 'Employee Added', cls: 'status-present' },
      UPDATE_EMPLOYEE: { label: 'Employee Edited', cls: 'status-halfday' },
      DELETE_EMPLOYEE: { label: 'Employee Deleted', cls: 'status-absent' },
      MARK_ATTENDANCE: { label: 'Attendance Marked', cls: 'status-present' },
      BULK_SAVE_ATTENDANCE: { label: 'Bulk Attendance Saved', cls: 'status-halfday' },
      UPDATE_ATTENDANCE: { label: 'Attendance Edited', cls: 'status-late' },
      DELETE_ATTENDANCE: { label: 'Attendance Deleted', cls: 'status-absent' },
      CLEAR_DATE_ATTENDANCE: { label: 'Date Cleared', cls: 'status-absent' },
      UPDATE_SETTINGS: { label: 'Settings Updated', cls: 'status-halfday' },
      DOWNLOAD_DB_BACKUP: { label: 'DB Backup Exported', cls: 'status-present' },
    };
    return map[action] || { label: action, cls: 'status-unmarked' };
  },

  async loadAuditLogs() {
    const app = window.AttendEase;
    const entityType = document.getElementById('audit-entity-filter')?.value || 'All';
    const search = document.getElementById('audit-search-input')?.value.trim() || '';
    const params = new URLSearchParams({
      entityType,
      search,
      page: String(this.auditPage),
      limit: '15',
    });

    try {
      const data = await app.apiFetch(`/api/settings/audit-logs?${params.toString()}`);
      const logs = data.logs || [];
      const pag = data.pagination || { total: 0, page: 1, totalPages: 1 };
      this.auditPage = pag.page;
      this.auditTotalPages = pag.totalPages;

      document.getElementById('audit-total-label').textContent =
        `${pag.total} audit event${pag.total === 1 ? '' : 's'} recorded`;
      document.getElementById('audit-page-info').textContent = `Page ${pag.page} of ${pag.totalPages}`;
      document.getElementById('audit-prev-btn').disabled = pag.page <= 1;
      document.getElementById('audit-next-btn').disabled = pag.page >= pag.totalPages;

      this.renderAuditTable(logs);
    } catch (err) {
      app.showToast(err.message || 'Failed to load audit logs.', 'error');
    }
  },

  renderAuditTable(logs) {
    const app = window.AttendEase;
    const tbody = document.getElementById('audit-log-tbody');
    if (!tbody) return;

    if (!logs || logs.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6">
            <div class="empty-state">
              <div class="empty-state-title">No audit events recorded yet</div>
              <p class="empty-state-desc">Administrative changes to employees, attendance, settings, and backups will appear here.</p>
            </div>
          </td>
        </tr>`;
      return;
    }

    tbody.innerHTML = logs
      .map((log) => {
        const badge = this.formatActionLabel(log.action);
        return `
        <tr>
          <td class="font-mono tabular-nums text-xs">${app.escapeHtml(log.created_at)}</td>
          <td class="font-semibold">${app.escapeHtml(log.actor_name)}</td>
          <td>${app.escapeHtml(log.entity_type)}</td>
          <td><span class="status-badge ${badge.cls}">${app.escapeHtml(badge.label)}</span></td>
          <td class="font-mono tabular-nums">${app.escapeHtml(log.entity_id || '—')}</td>
          <td>
            <div class="font-semibold">${app.escapeHtml(log.summary)}</div>
            ${log.details ? `<div class="text-xs text-muted">${app.escapeHtml(log.details)}</div>` : ''}
          </td>
        </tr>`;
      })
      .join('');
  },
};
