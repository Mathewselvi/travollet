import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 30000,
});

api.interceptors.request.use((config) => {
  try {
    const token = localStorage.getItem('token');
    if (token) config.headers.Authorization = `Bearer ${token}`;
  } catch {
    // storage blocked: continue as a guest
  }
  return config;
});

// When the server says the session is no longer valid (expired, password changed elsewhere),
// tell the AuthProvider so it logs out cleanly instead of leaving a half-logged-in page.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const url = error.config?.url || '';
    if (error.response?.status === 401 && !url.startsWith('/auth/login') && !url.startsWith('/auth/google')) {
      window.dispatchEvent(new Event('auth:expired'));
    }
    if (!error.response) {
      error.message = 'Could not reach the server. Please check your internet connection and try again.';
    }
    return Promise.reject(error);
  }
);

export const authAPI = {
  register: (userData) => api.post('/auth/register', userData),
  login: (credentials) => api.post('/auth/login', credentials),
  googleLogin: (credential) => api.post('/auth/google', { credential }),
  getProfile: () => api.get('/auth/profile'),
  updateProfile: (data) => api.put('/auth/profile', data),
  changePassword: (data) => api.put('/auth/password', data),
  forgotPassword: (email) => api.post('/auth/forgot-password', { email }),
  resetPassword: (token, password) => api.post('/auth/reset-password', { token, password }),
  verifyEmail: (token) => api.post('/auth/verify-email', { token }),
  resendVerification: () => api.post('/auth/resend-verification'),
};

export const userAPI = {
  getStays: (category = 'all', params) => api.get(`/user/stays/${category}`, { params }),
  getStayCategories: () => api.get('/user/stay-categories'),
  getStayDetails: (id) => api.get(`/user/stays/details/${id}`),
  getTransportation: (params) => api.get('/user/transportation', { params }),
  getTransportationDetails: (id) => api.get(`/user/transportation/details/${id}`),
  getSightseeing: (params) => api.get('/user/sightseeing', { params }),
  getSightseeingDetails: (id) => api.get(`/user/sightseeing/details/${id}`),
  getDestinations: () => api.get('/user/destinations'),
  getDestination: (id) => api.get(`/user/destinations/${id}`),
  getAirportTransfers: () => api.get('/user/airport-transfers'),
  calculatePrice: (data) => api.post('/user/calculate-price', data),
};

export const tourPackageAPI = {
  getTourPackages: (params) => api.get('/tour-packages', { params }),
  getTourPackage: (id) => api.get(`/tour-packages/${id}`),
  checkAvailability: (id, params) => api.get(`/tour-packages/${id}/availability`, { params }),
  bookTourPackage: (id, data) => api.post(`/tour-packages/${id}/book`, data),
};

export const packageAPI = {
  createPackage: (packageData) => api.post('/packages/create', packageData),
  getUserPackages: () => api.get('/packages/my-packages'),
  getPackageDetails: (id) => api.get(`/packages/${id}`),
  updatePackage: (id, data) => api.put(`/packages/${id}`, data),
  // No online payment: sends a saved trip to the team as a booking request.
  submitBookingRequest: (id, data = {}) => api.put(`/packages/${id}/book`, data),
  // One step, with or without an account: a whole trip or a single stay, vehicle or experience.
  requestTrip: (data) => api.post('/packages/request', data),
  cancelPackage: (id) => api.put(`/packages/${id}/cancel`),
  removePackage: (id) => api.delete(`/packages/${id}`),
  // The invoice PDF, once the team has recorded a payment.
  getInvoice: (id) => api.get(`/packages/${id}/invoice`, { responseType: 'blob' }),
};

export const chatAPI = {
  getMyHistory: () => api.get('/chat/my-history'),
  getUnreadCount: () => api.get('/chat/unread-count'),
  markRead: (conversationId) => api.put(`/chat/conversations/${conversationId}/read`),
  sendMessage: (conversationId, content) => api.post(`/chat/conversations/${conversationId}/messages`, { content }),
};

// Generic CRUD for the catalog: resource is one of stays, transportation, sightseeing,
// destinations, airport-transfers, tour-packages.
export const catalogAPI = {
  list: (resource) => api.get(`/admin/${resource}`),
  get: (resource, id) => api.get(`/admin/${resource}/${id}`),
  create: (resource, data) => api.post(`/admin/${resource}`, data),
  update: (resource, id, data) => api.put(`/admin/${resource}/${id}`, data),
  remove: (resource, id) => api.delete(`/admin/${resource}/${id}`),
};

export const adminAPI = {
  getDashboard: () => api.get('/admin/dashboard'),

  getAllBookings: () => api.get('/admin/packages'),
  createBooking: (data) => api.post('/admin/packages', data),
  updateBookingStatus: (id, status, force = false) => api.put(`/admin/packages/${id}/status`, { status, force }),
  recordPayment: (id, payment) => api.post(`/admin/packages/${id}/payments`, payment),
  removePayment: (id, paymentId) => api.delete(`/admin/packages/${id}/payments/${paymentId}`),
  // For bookings marked paid before payments were listed one by one.
  clearPayments: (id) => api.put(`/admin/packages/${id}/payment-status`, { paymentStatus: 'pending' }),
  getInvoice: (id) => api.get(`/admin/packages/${id}/invoice`, { responseType: 'blob' }),
  refundBooking: (id) => api.put(`/admin/packages/${id}/refund`),
  earlyCheckout: (id, checkOutDate) => api.put(`/admin/packages/${id}/early-checkout`, { checkOutDate }),
  saveNotes: (id, adminNotes) => api.put(`/admin/packages/${id}/notes`, { adminNotes }),
  saveCost: (id, costTotal) => api.put(`/admin/packages/${id}/cost`, { costTotal }),
  saveChannel: (id, channel) => api.put(`/admin/packages/${id}/channel`, { channel }),
  deleteBooking: (id) => api.delete(`/admin/packages/${id}`),

  getAllConversations: () => api.get('/chat/conversations'),
  getConversationMessages: (userId) => api.get(`/chat/history/${userId}`),
  deleteConversation: (userId) => api.delete(`/chat/conversation/${userId}`),
  sendAdminMessage: (conversationId, content) => api.post(`/chat/conversations/${conversationId}/messages`, { content }),
  markConversationRead: (conversationId) => api.put(`/chat/conversations/${conversationId}/read`),

  getUploadSignature: (kind) => api.get('/admin/upload-signature', { params: kind ? { kind } : undefined }),
  addGalleryImages: (images, caption) => api.post('/gallery', { images, caption }),
  deleteImage: (id) => api.delete(`/gallery/${id}`),

  getSettings: () => api.get('/admin/settings'),
  saveSettings: (data) => api.put('/admin/settings', data),
  getSetupStatus: () => api.get('/admin/setup-status'),
  sendTestEmail: () => api.post('/admin/test-email'),

  getEnquiries: () => api.get('/admin/enquiries'),
  updateEnquiry: (id, status) => api.put(`/admin/enquiries/${id}`, { status }),
  deleteEnquiry: (id) => api.delete(`/admin/enquiries/${id}`),
  getSubscribers: () => api.get('/admin/subscribers'),
  deleteSubscriber: (id) => api.delete(`/admin/subscribers/${id}`),
};

export const galleryAPI = {
  getAllImages: () => api.get('/gallery'),
};

export const contentAPI = {
  getAllContent: () => api.get('/content'),
  updateContent: (key, imageUrl) => api.put(`/content/${key}`, { imageUrl }),
  removeContent: (key) => api.delete(`/content/${key}`),
  initialize: () => api.post('/content/initialize'),
};

export const publicAPI = {
  getSettings: () => api.get('/settings'),
  sendEnquiry: (data) => api.post('/enquiries', data),
  subscribe: (email) => api.post('/subscribers', { email }),
};

export default api;
