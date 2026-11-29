window.AttendEase = {
  state: {
    currentView: 'dashboard',
    settings: {
      organization_name: 'Horizon Systems Pvt. Ltd.',
      admin_name: 'Ananya Verma',
      admin_email: 'admin@horizonsystems.edu',
      work_start_time: '09:00',
      work_end_time: '18:00',
      late_after_time: '09:15',
      theme: 'light',
      departments: [],
    },
    allEmployees: [],
  },

  getTodayDate() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  },

  getRelativeDate(daysOffset) {
    const d = new Date();
    d.setDate(d.getDate() + daysOffset);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  },

  formatDisplayDate(dateStr) {
    if (!dateStr) return '-';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  },

  escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  getInitials(name) {
    if (!name) return 'AD';
    const parts = String(name).trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  },

  renderStatusBadge(status) {
    const map = {
      Present: { cls: 'status-present', icon: 'check-circle-2' },
      Absent: { cls: 'status-absent', icon: 'x-circle' },
      Late: { cls: 'status-late', icon: 'clock' },
      'Half-day': { cls: 'status-halfday', icon: 'circle-dot' },
      Unmarked: { cls: 'status-unmarked', icon: 'minus-circle' },
      Active: { cls: 'status-active', icon: 'check-circle-2' },
      Inactive: { cls: 'status-inactive', icon: 'pause-circle' },
    };
    const cfg = map[status] || map.Unmarked;
    const safeStatus = this.escapeHtml(status || 'Unmarked');
    return `<span class="status-badge ${cfg.cls}"><i data-lucide="${cfg.icon}"></i><span>${safeStatus}</span></span>`;
  },

  refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  },

  async apiFetch(url, options = {}) {
    const config = {
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      ...options,
    };

    const response = await fetch(url, config);
    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await response.json() : null;

    if (!response.ok) {
      const msg = (data && data.error) || `Request failed (${response.status})`;
      throw new Error(msg);
    }
    return data;
  },

  showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const iconMap = {
      success: 'check-circle-2',
      error: 'alert-circle',
      info: 'info',
    };

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `<i data-lucide="${iconMap[type] || 'info'}"></i><span>${this.escapeHtml(message)}</span>`;
    container.appendChild(toast);
    this.refreshIcons();

    setTimeout(() => {
      toast.remove();
    }, 3600);
  },

  openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.remove('hidden');
      this.refreshIcons();
    }
  },

  closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.add('hidden');
    }
  },

  confirmDialog({ title, message, confirmText = 'Confirm', isDanger = true }) {
    return new Promise((resolve) => {
      const titleEl = document.getElementById('confirm-modal-title');
      const msgEl = document.getElementById('confirm-modal-message');
      const okBtn = document.getElementById('confirm-modal-ok-btn');

      titleEl.textContent = title || 'Confirm Action';
      msgEl.textContent = message || 'Are you sure you want to proceed?';
      okBtn.textContent = confirmText;
      okBtn.className = `btn ${isDanger ? 'btn-danger' : 'btn-primary'}`;

      const modal = document.getElementById('confirm-modal');

      const cleanup = (result) => {
        okBtn.removeEventListener('click', onConfirm);
        modal.querySelectorAll('[data-close-modal="confirm-modal"]').forEach((el) => {
          el.removeEventListener('click', onCancel);
        });
        this.closeModal('confirm-modal');
        resolve(result);
      };

      const onConfirm = () => cleanup(true);
      const onCancel = () => cleanup(false);

      okBtn.addEventListener('click', onConfirm);
      modal.querySelectorAll('[data-close-modal="confirm-modal"]').forEach((el) => {
        el.addEventListener('click', onCancel);
      });

      this.openModal('confirm-modal');
    });
  },

  populateDepartmentSelect(selectId, includeAll = true, selectedValue = '') {
    const select = document.getElementById(selectId);
    if (!select) return;
    const current = selectedValue || select.value;
    const departments = this.state.settings.departments || [];

    const options = [];
    if (includeAll) {
      options.push('<option value="All">All Departments</option>');
    }
    departments.forEach((dept) => {
      const escaped = this.escapeHtml(dept);
      options.push(`<option value="${escaped}">${escaped}</option>`);
    });
    select.innerHTML = options.join('');

    if (current && Array.from(select.options).some((opt) => opt.value === current)) {
      select.value = current;
    } else if (includeAll) {
      select.value = 'All';
    }
  },

  populateEmployeeSelect(selectId, includeAll = true, selectedValue = '') {
    const select = document.getElementById(selectId);
    if (!select) return;
    const current = selectedValue || select.value;
    const employees = this.state.allEmployees || [];

    const options = [];
    if (includeAll) {
      options.push('<option value="All">All Employees</option>');
    }
    employees.forEach((emp) => {
      options.push(
        `<option value="${emp.id}">${this.escapeHtml(emp.employee_code)} – ${this.escapeHtml(emp.name)}</option>`
      );
    });
    select.innerHTML = options.join('');

    if (current && Array.from(select.options).some((opt) => opt.value === String(current))) {
      select.value = String(current);
    } else if (includeAll) {
      select.value = 'All';
    }
  },

  syncAllSharedDropdowns() {
    this.populateDepartmentSelect('emp-dept-filter', true);
    this.populateDepartmentSelect('att-dept-filter', true);
    this.populateDepartmentSelect('hist-dept-filter', true);
    this.populateDepartmentSelect('rep-dept-filter', true);
    this.populateDepartmentSelect('emp-form-dept', false);

    this.populateEmployeeSelect('hist-emp-filter', true);
    this.populateEmployeeSelect('rep-emp-filter', true);
    this.populateEmployeeSelect('att-modal-emp', false);
  },

  applySettingsToChrome() {
    const s = this.state.settings;
    const orgEl = document.getElementById('sidebar-org-name');
    const headerName = document.getElementById('header-admin-name');
    const headerInit = document.getElementById('header-admin-initials');
    const dropName = document.getElementById('dropdown-admin-name');
    const dropEmail = document.getElementById('dropdown-admin-email');

    if (orgEl) orgEl.textContent = s.organization_name;
    if (headerName) headerName.textContent = s.admin_name;
    if (headerInit) headerInit.textContent = this.getInitials(s.admin_name);
    if (dropName) dropName.textContent = s.admin_name;
    if (dropEmail) dropEmail.textContent = s.admin_email;
    this.applyTheme(s.theme === 'dark' ? 'dark' : 'light');
  },

  applyTheme(theme) {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('attendease_theme', isDark ? 'dark' : 'light');
    } catch (e) {}

    const switchBtn = document.getElementById('set-dark-mode-switch');
    const lightBtn = document.getElementById('set-theme-light-btn');
    const darkBtn = document.getElementById('set-theme-dark-btn');
    const descEl = document.getElementById('set-theme-status-desc');

    if (switchBtn) switchBtn.setAttribute('aria-checked', String(isDark));
    if (lightBtn) lightBtn.classList.toggle('active', !isDark);
    if (darkBtn) darkBtn.classList.toggle('active', isDark);
    if (descEl) {
      descEl.textContent = isDark ? 'Dark theme is active.' : 'Light theme is active.';
    }

    if (this.dashboard && this.dashboard.lastData) {
      this.dashboard.renderCharts(this.dashboard.lastData.weekly_trend, this.dashboard.lastData.stats);
    }
  },

  async loadSharedReferenceData() {
    try {
      const [settingsRes, empRes] = await Promise.all([
        this.apiFetch('/api/settings'),
        this.apiFetch('/api/employees?sortBy=employee_code&sortOrder=asc'),
      ]);
      this.state.settings = settingsRes.settings;
      this.state.allEmployees = empRes.employees || [];
      this.applySettingsToChrome();
      this.syncAllSharedDropdowns();
    } catch (err) {
      console.error('Failed to load shared reference data:', err);
    }
  },

  async refreshNotifications() {
    const listEl = document.getElementById('notifications-list');
    const countEl = document.getElementById('notifications-count');
    if (!listEl || !countEl) return;

    try {
      const today = this.getTodayDate();
      const data = await this.apiFetch(`/api/dashboard?date=${encodeURIComponent(today)}`);
      const items = [];

      if (data.stats.unmarked_today > 0) {
        items.push({
          title: `${data.stats.unmarked_today} employee(s) unmarked today`,
          meta: 'Open Attendance sheet to complete today’s roster',
        });
      }
      if (data.stats.late_today > 0) {
        items.push({
          title: `${data.stats.late_today} late arrival(s) recorded today`,
          meta: `Threshold set at ${this.state.settings.late_after_time}`,
        });
      }
      if (data.stats.absent_today > 0) {
        items.push({
          title: `${data.stats.absent_today} employee(s) absent today`,
          meta: 'Check attendance roster for remarks',
        });
      }
      (data.recent_activity || []).slice(0, 3).forEach((act) => {
        items.push({
          title: `${act.name} marked ${act.status}`,
          meta: `${act.attendance_date} · ${act.department}`,
        });
      });

      const alertCount =
        (data.stats.unmarked_today > 0 ? 1 : 0) +
        (data.stats.late_today > 0 ? 1 : 0) +
        (data.stats.absent_today > 0 ? 1 : 0);

      if (alertCount > 0) {
        countEl.textContent = String(alertCount);
        countEl.classList.remove('hidden');
      } else {
        countEl.classList.add('hidden');
      }

      if (items.length === 0) {
        listEl.innerHTML = '<div class="notif-item"><span class="notif-item-meta">All caught up for today.</span></div>';
      } else {
        listEl.innerHTML = items
          .map(
            (item) => `
            <div class="notif-item">
              <span class="notif-item-title">${this.escapeHtml(item.title)}</span>
              <span class="notif-item-meta">${this.escapeHtml(item.meta)}</span>
            </div>`
          )
          .join('');
      }
    } catch (err) {
      listEl.innerHTML = '<div class="notif-item"><span class="notif-item-meta">Unable to load notifications.</span></div>';
    }
  },

  navigateTo(viewName) {
    const titles = {
      dashboard: 'Dashboard',
      employees: 'Employees',
      attendance: 'Attendance',
      history: 'Attendance History',
      reports: 'Reports',
      settings: 'Settings',
    };

    if (!titles[viewName]) return;
    this.state.currentView = viewName;

    // Update active sidebar link
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });

    // Update page title
    const pageTitle = document.getElementById('page-title');
    if (pageTitle) pageTitle.textContent = titles[viewName];

    // Switch active view container
    document.querySelectorAll('.view-section').forEach((sec) => {
      const isMatch = sec.id === `view-${viewName}`;
      sec.classList.toggle('hidden', !isMatch);
      sec.classList.toggle('active', isMatch);
    });

    // Close mobile sidebar if open
    this.closeMobileSidebar();

    // Load view data
    if (viewName === 'dashboard' && this.dashboard) this.dashboard.load();
    if (viewName === 'employees' && this.employees) this.employees.load();
    if (viewName === 'attendance' && this.attendance) this.attendance.load();
    if (viewName === 'history' && this.history) this.history.load();
    if (viewName === 'reports' && this.reports) this.reports.load();
    if (viewName === 'settings' && this.settings) this.settings.load();

    this.refreshIcons();
  },

  openMobileSidebar() {
    document.getElementById('sidebar')?.classList.add('open');
    document.getElementById('sidebar-backdrop')?.classList.add('open');
  },

  closeMobileSidebar() {
    document.getElementById('sidebar')?.classList.remove('open');
    document.getElementById('sidebar-backdrop')?.classList.remove('open');
  },

  bindGlobalEvents() {
    // Current live formatted date in header
    const dateEl = document.getElementById('current-date-display');
    if (dateEl) {
      dateEl.textContent = new Date().toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      });
    }

    // Sidebar navigation buttons
    document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => this.navigateTo(btn.dataset.view));
    });

    // Sidebar quick mark button
    document.getElementById('sidebar-quick-mark-btn')?.addEventListener('click', () => {
      this.navigateTo('attendance');
    });

    // Mobile sidebar drawer controls
    document.getElementById('mobile-menu-btn')?.addEventListener('click', () => this.openMobileSidebar());
    document.getElementById('sidebar-close-btn')?.addEventListener('click', () => this.closeMobileSidebar());
    document.getElementById('sidebar-backdrop')?.addEventListener('click', () => this.closeMobileSidebar());

    // Modal close triggers
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => this.closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll('.modal-overlay').forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          this.closeModal(overlay.id);
        }
      });
    });

    // Header Popovers: Notifications & Profile
    const notifBtn = document.getElementById('notifications-btn');
    const notifDrop = document.getElementById('notifications-dropdown');
    const profBtn = document.getElementById('profile-menu-btn');
    const profDrop = document.getElementById('profile-dropdown');
    const searchInput = document.getElementById('global-search-input');
    const searchDrop = document.getElementById('global-search-dropdown');

    notifBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      profDrop?.classList.add('hidden');
      searchDrop?.classList.add('hidden');
      const willOpen = notifDrop.classList.contains('hidden');
      notifDrop.classList.toggle('hidden');
      notifBtn.setAttribute('aria-expanded', String(willOpen));
      if (willOpen) this.refreshNotifications();
    });

    document.getElementById('notif-refresh-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.refreshNotifications();
    });

    profBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      notifDrop?.classList.add('hidden');
      searchDrop?.classList.add('hidden');
      const willOpen = profDrop.classList.contains('hidden');
      profDrop.classList.toggle('hidden');
      profBtn.setAttribute('aria-expanded', String(willOpen));
    });

    profDrop?.querySelectorAll('[data-nav]').forEach((item) => {
      item.addEventListener('click', () => {
        profDrop.classList.add('hidden');
        this.navigateTo(item.dataset.nav);
      });
    });

    // Global Employee Search in Header
    searchInput?.addEventListener('input', () => {
      const q = searchInput.value.trim().toLowerCase();
      if (!q) {
        searchDrop.classList.add('hidden');
        return;
      }

      const matches = (this.state.allEmployees || [])
        .filter(
          (emp) =>
            emp.name.toLowerCase().includes(q) ||
            emp.employee_code.toLowerCase().includes(q) ||
            emp.department.toLowerCase().includes(q)
        )
        .slice(0, 6);

      if (matches.length === 0) {
        searchDrop.innerHTML =
          '<div class="notif-item"><span class="notif-item-meta">No matching employees found.</span></div>';
      } else {
        searchDrop.innerHTML = matches
          .map(
            (emp) => `
            <button class="search-result-item" data-emp-id="${emp.id}">
              <div>
                <div class="font-semibold">${this.escapeHtml(emp.name)}</div>
                <div class="text-xs text-muted">${this.escapeHtml(emp.employee_code)} · ${this.escapeHtml(emp.department)}</div>
              </div>
              ${this.renderStatusBadge(emp.status)}
            </button>`
          )
          .join('');
      }

      searchDrop.querySelectorAll('.search-result-item').forEach((btn) => {
        btn.addEventListener('click', () => {
          const empId = Number(btn.dataset.empId);
          searchDrop.classList.add('hidden');
          searchInput.value = '';
          if (this.employees) {
            this.employees.openDetails(empId);
          }
        });
      });

      searchDrop.classList.remove('hidden');
      this.refreshIcons();
    });

    // Close popovers on outside click
    document.addEventListener('click', (e) => {
      if (notifDrop && !notifDrop.contains(e.target) && !notifBtn.contains(e.target)) {
        notifDrop.classList.add('hidden');
        notifBtn?.setAttribute('aria-expanded', 'false');
      }
      if (profDrop && !profDrop.contains(e.target) && !profBtn.contains(e.target)) {
        profDrop.classList.add('hidden');
        profBtn?.setAttribute('aria-expanded', 'false');
      }
      if (searchDrop && !searchDrop.contains(e.target) && e.target !== searchInput) {
        searchDrop.classList.add('hidden');
      }
    });
  },

  async init() {
    this.bindGlobalEvents();
    await this.loadSharedReferenceData();

    // Initialize feature modules
    this.dashboard?.init();
    this.employees?.init();
    this.attendance?.init();
    this.history?.init();
    this.reports?.init();
    this.settings?.init();

    // Load initial dashboard and notifications
    this.navigateTo('dashboard');
    this.refreshNotifications();
  },
};

document.addEventListener('DOMContentLoaded', () => {
  window.AttendEase.init();
});
