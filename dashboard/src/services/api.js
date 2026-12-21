const API_BASE = (typeof window !== 'undefined' && window.location.hostname !== 'localhost')
  ? 'https://api.rakna.tech/api/v1'
  : (import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1');

class AdminApiService {
  constructor() {
    this.token = localStorage.getItem('rakna_admin_token') || null;
    this.admin = JSON.parse(localStorage.getItem('rakna_admin_user') || 'null');
  }

  setAuth(token, admin) {
    this.token = token;
    this.admin = admin;
    if (token) {
      localStorage.setItem('rakna_admin_token', token);
      localStorage.setItem('rakna_admin_user', JSON.stringify(admin));
    } else {
      localStorage.removeItem('rakna_admin_token');
      localStorage.removeItem('rakna_admin_user');
    }
  }

  logout() {
    this.setAuth(null, null);
  }

  async request(endpoint, options = {}) {
    const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
    const headers = {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      ...(options.headers || {}),
    };

    try {
      const response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers,
      });

      const data = await response.json();
      if (!response.ok) {
        if (response.status === 401 && endpoint !== '/admin/login') {
          this.logout();
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('rakna-admin-unauthorized'));
          }
        }
        throw new Error(data.message || 'حدث خطأ أثناء الاتصال بالخادم');
      }
      return data;
    } catch (err) {
      console.error(`API Error on ${endpoint}:`, err);
      throw err;
    }
  }

  // Auth
  async login(email, password) {
    const data = await this.request('/admin/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (data.success && data.token) {
      this.setAuth(data.token, data.admin);
    }
    return data;
  }

  // Overview KPIs
  async getStats() {
    return this.request('/admin/stats');
  }

  // Batch Tag Generator (Vehicle Stickers & QR Codes)
  async generateTagsBatch(quantity, tagType, batchNumber, hasNfc = true) {
    return this.request('/admin/tags/batch', {
      method: 'POST',
      body: JSON.stringify({
        quantity,
        count: quantity,
        tagType,
        batchNumber,
        batchName: batchNumber,
        hasNfc,
        techType: hasNfc ? 'NFC_QR' : 'QR_ONLY',
      }),
    });
  }

  // Batch Activation Codes Generator (Package Secret Cards)
  async generateActivationCodesBatch(quantity, batchNumber) {
    return this.request('/admin/activation-codes/batch', {
      method: 'POST',
      body: JSON.stringify({ quantity, count: quantity, batchNumber, batchName: batchNumber }),
    });
  }

  // List all Tags
  async listTags() {
    return this.request('/admin/tags');
  }

  // List all Tag Batches with print status
  async listBatches() {
    return this.request('/admin/batches');
  }

  // Mark a batch or specific tag IDs as printed/unprinted
  async markBatchPrinted(payload) {
    return this.request('/admin/batches/mark-printed', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  // List all Activation Codes
  async listActivationCodes(status = 'ALL', search = '') {
    return this.request(`/admin/activation-codes?status=${status}&search=${encodeURIComponent(search)}`);
  }

  // List Orders & update status
  async listOrders() {
    return this.request('/admin/orders');
  }

  async updateOrderStatus(orderId, status) {
    return this.request(`/admin/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }

  async deleteOrder(orderId) {
    return this.request(`/admin/orders/${orderId}`, {
      method: 'DELETE',
    });
  }

  async clearAllOrders() {
    return this.request('/admin/orders/clear-all', {
      method: 'DELETE',
    });
  }

  // Users management
  async listUsers() {
    return this.request('/admin/users');
  }

  async toggleUserBlock(userId) {
    return this.request(`/admin/users/${userId}/toggle-block`, {
      method: 'PATCH',
    });
  }

  // WhatsApp Gateway & Live Outbox
  async getWhatsAppOutbox() {
    return this.request('/admin/whatsapp/outbox');
  }

  async markWhatsAppSent(id) {
    return this.request(`/admin/whatsapp/${id}/mark-sent`, {
      method: 'PATCH',
    });
  }

  async sendCustomWhatsApp(phone, text) {
    return this.request('/admin/whatsapp/send-custom', {
      method: 'POST',
      body: JSON.stringify({ phone, text }),
    });
  }

  async getWhatsAppConfig() {
    return this.request('/admin/whatsapp/config');
  }

  async updateWhatsAppConfig(config) {
    return this.request('/admin/whatsapp/config', {
      method: 'POST',
      body: JSON.stringify(config),
    });
  }

  async testWhatsAppGateway(phone) {
    return this.request('/admin/whatsapp/test', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
  }

  async resendWhatsApp(id) {
    return this.request(`/admin/whatsapp/${id}/resend`, {
      method: 'POST',
    });
  }

  async getWhatsAppQrCode() {
    return this.request('/admin/whatsapp/qr');
  }

  async getWhatsAppState() {
    return this.request('/admin/whatsapp/state');
  }

  async rebootWhatsApp() {
    return this.request('/admin/whatsapp/reboot', {
      method: 'POST',
    });
  }

  async logoutWhatsApp() {
    return this.request('/admin/whatsapp/logout', {
      method: 'POST',
    });
  }

  // Live Customer Support Desk
  async getSupportThreads() {
    return this.request('/admin/support/threads');
  }

  async getSupportThreadMessages(userId) {
    return this.request(`/admin/support/threads/${userId}/messages`);
  }

  async replySupportThread(threadId, content, imageUrl) {
    return this.request(`/admin/support/threads/${threadId}/reply`, {
      method: 'POST',
      body: JSON.stringify({ content, imageUrl }),
    });
  }

  async closeSupportThread(threadId) {
    return this.request(`/admin/support/threads/${threadId}/close`, {
      method: 'POST',
    });
  }

  // Abuse Reports & Chat Moderation
  async getAbuseReports(status = 'ALL') {
    return this.request(`/admin/abuse-reports?status=${status}`);
  }

  async getReportMessages(reportId) {
    return this.request(`/admin/abuse-reports/${reportId}/messages`);
  }

  async takeReportAction(reportId, action, notes) {
    return this.request(`/admin/abuse-reports/${reportId}/action`, {
      method: 'PATCH',
      body: JSON.stringify({ action, notes }),
    });
  }

  // Quick Predefined Messages
  async getQuickMessages() {
    return this.request('/admin/quick-messages');
  }

  async createQuickMessage(data) {
    return this.request('/admin/quick-messages', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateQuickMessage(id, data) {
    return this.request(`/admin/quick-messages/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteQuickMessage(id) {
    return this.request(`/admin/quick-messages/${id}`, {
      method: 'DELETE',
    });
  }

  async toggleQuickMessage(id) {
    return this.request(`/admin/quick-messages/${id}/toggle`, {
      method: 'PATCH',
    });
  }

  // Store Products Management
  async getProducts() {
    return this.request('/admin/products');
  }

  async createProduct(data) {
    return this.request('/admin/products', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateProduct(id, data) {
    return this.request(`/admin/products/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async toggleProductStock(id) {
    return this.request(`/admin/products/${id}/toggle-stock`, {
      method: 'PATCH',
    });
  }

  async deleteProduct(id) {
    return this.request(`/admin/products/${id}`, {
      method: 'DELETE',
    });
  }

  async uploadProductImage(file) {
    const formData = new FormData();
    formData.append('image', file);
    return this.request('/admin/upload-image', {
      method: 'POST',
      body: formData,
    });
  }

  // Store Slider Banners Management
  async getBanners() {
    return this.request('/admin/banners');
  }

  async createBanner(data) {
    return this.request('/admin/banners', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateBanner(id, data) {
    return this.request(`/admin/banners/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async toggleBanner(id) {
    return this.request(`/admin/banners/${id}/toggle`, {
      method: 'PATCH',
    });
  }

  async deleteBanner(id) {
    return this.request(`/admin/banners/${id}`, {
      method: 'DELETE',
    });
  }

  // Delivery Governorates & Shipping Management
  async getGovernorates() {
    return this.request('/admin/governorates');
  }

  async createGovernorate(data) {
    return this.request('/admin/governorates', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateGovernorate(id, data) {
    return this.request(`/admin/governorates/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async toggleGovernorate(id, isActive) {
    return this.request(`/admin/governorates/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
  }

  async deleteGovernorate(id) {
    return this.request(`/admin/governorates/${id}`, {
      method: 'DELETE',
    });
  }

  // Error Tracking & System Logs
  async getErrorLogs(page = 1, limit = 50) {
    return this.request(`/admin/error-logs?page=${page}&limit=${limit}`);
  }

  async toggleResolveErrorLog(id) {
    return this.request(`/admin/error-logs/${id}/toggle-resolve`, {
      method: 'PATCH',
    });
  }

  async deleteErrorLog(id) {
    return this.request(`/admin/error-logs/${id}`, {
      method: 'DELETE',
    });
  }

  async clearAllErrorLogs() {
    return this.request('/admin/error-logs/clear-all', {
      method: 'DELETE',
    });
  }

  // Broadcast Notification to all app users
  async broadcastNotification(title, message) {
    return this.request('/admin/notifications/broadcast', {
      method: 'POST',
      body: JSON.stringify({ title, message }),
    });
  }

  // App Updates & Feature Flags Management
  async getAppConfig() {
    return this.request('/admin/app-config');
  }

  async updateAppConfig(data) {
    return this.request('/admin/app-config', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async createFeatureFlag(data) {
    return this.request('/admin/features', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateFeatureFlag(id, data) {
    return this.request(`/admin/features/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async toggleFeatureFlag(id) {
    return this.request(`/admin/features/${id}/toggle`, {
      method: 'PATCH',
    });
  }

  async deleteFeatureFlag(id) {
    return this.request(`/admin/features/${id}`, {
      method: 'DELETE',
    });
  }

  // Database Backup Download (.db SQLite snapshot or .json export)
  async downloadDatabaseBackup(format = 'db') {
    const response = await fetch(`${API_BASE}/admin/database/backup?format=${encodeURIComponent(format)}`, {
      method: 'GET',
      headers: {
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      },
    });

    if (!response.ok) {
      let msg = 'تعذر تحميل النسخة الاحتياطية من قاعدة البيانات';
      try {
        const errData = await response.json();
        if (errData?.message) msg = errData.message;
      } catch {}
      throw new Error(msg);
    }

    const blob = await response.blob();
    const disposition = response.headers.get('Content-Disposition') || '';
    const match = disposition.match(/filename\*?=(?:UTF-8'')?["']?([^"';\n]+)["']?/i);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = match?.[1] || `rakna-backup-${stamp}.${format}`;

    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    return { filename };
  }
}

export const api = new AdminApiService();

