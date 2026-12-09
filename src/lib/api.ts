import type {
  AppNotification,
  AppSettings,
  Booking,
  Department,
  DriverOption,
  ReportSummary,
  User,
  Vehicle,
} from '../types';

const TOKEN_KEY = 'coquan_fleet_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Lỗi máy chủ (${res.status})`);
  }
  return data as T;
}

export const api = {
  getPublicInfo: () =>
    request<{
      settings: Pick<AppSettings, 'agency_name' | 'approval_mode' | 'default_pickup'>;
      departments: Department[];
      vehicles: Vehicle[];
    }>('/api/public/info'),
  getPublicBookings: (params: { query?: string; codes?: string[] }) => {
    const sp = new URLSearchParams();
    if (params.query) sp.set('query', params.query);
    if (params.codes?.length) sp.set('codes', params.codes.join(','));
    const qs = sp.toString();
    return request<{ bookings: Booking[] }>(`/api/public/bookings${qs ? `?${qs}` : ''}`);
  },
  createPublicBooking: (payload: {
    department_id: number;
    guest_name: string;
    guest_phone: string;
    start_time: string;
    end_time: string;
    pickup_location: string;
    destination: string;
    passenger_count: number;
    vehicle_type_pref: string;
    purpose: string;
    urgency: 'normal' | 'urgent';
  }) =>
    request<{ booking: Booking }>('/api/public/bookings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  cancelPublicBooking: (id: number, phone: string, reason: string) =>
    request<{ booking: Booking }>(`/api/public/bookings/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ phone, reason }),
    }),
  ratePublicBooking: (id: number, phone: string, rating: number, rating_comment: string) =>
    request<{ booking: Booking }>(`/api/public/bookings/${id}/rate`, {
      method: 'POST',
      body: JSON.stringify({ phone, rating, rating_comment }),
    }),

  getDemoAccounts: () => request<{ accounts: User[] }>('/api/auth/demo-accounts'),
  login: (identifier: string, password: string) =>
    request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    }),
  me: () => request<{ user: User }>('/api/auth/me'),

  getSettings: () => request<{ settings: AppSettings }>('/api/settings'),
  updateSettings: (settings: Partial<AppSettings>) =>
    request<{ settings: AppSettings }>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(settings),
    }),
  syncAllToGoogleSheets: () =>
    request<{ ok: boolean; bookingsCount: number; vehiclesCount: number }>('/api/gsheets/sync-all', {
      method: 'POST',
    }),

  getDepartments: () => request<{ departments: Department[] }>('/api/departments'),
  createDepartment: (code: string, name: string) =>
    request<{ department: Department }>('/api/departments', {
      method: 'POST',
      body: JSON.stringify({ code, name }),
    }),

  getBookings: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request<{ bookings: Booking[] }>(`/api/bookings${qs ? `?${qs}` : ''}`);
  },
  getBooking: (id: number) => request<{ booking: Booking }>(`/api/bookings/${id}`),
  createBooking: (payload: {
    start_time: string;
    end_time: string;
    pickup_location: string;
    destination: string;
    passenger_count: number;
    vehicle_type_pref: string;
    purpose: string;
    urgency: 'normal' | 'urgent';
  }) =>
    request<{ booking: Booking }>('/api/bookings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deptApprove: (id: number) =>
    request<{ booking: Booking }>(`/api/bookings/${id}/dept-approve`, { method: 'POST' }),

  assignBooking: (
    id: number,
    payload: { vehicle_id: number; driver_id: number; shared_with_booking_id?: number | null }
  ) =>
    request<{ booking: Booking }>(`/api/bookings/${id}/assign`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  rejectBooking: (id: number, reason: string) =>
    request<{ booking: Booking }>(`/api/bookings/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  cancelBooking: (id: number, reason: string) =>
    request<{ booking: Booking }>(`/api/bookings/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  updateDriverStatus: (
    id: number,
    payload: {
      action: 'accept' | 'arriving' | 'on_trip' | 'completed';
      odo_start?: number;
      odo_end?: number;
      toll_fee?: number;
      fuel_fee?: number;
      parking_fee?: number;
      notes?: string;
    }
  ) =>
    request<{ booking: Booking }>(`/api/bookings/${id}/driver-status`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  rateBooking: (id: number, rating: number, rating_comment: string) =>
    request<{ booking: Booking }>(`/api/bookings/${id}/rate`, {
      method: 'POST',
      body: JSON.stringify({ rating, rating_comment }),
    }),

  getAvailability: (start: string, end: string, excludeBookingId: number, sharedWithBookingId?: number | null) => {
    const qs = new URLSearchParams({
      start,
      end,
      excludeBookingId: String(excludeBookingId),
      ...(sharedWithBookingId ? { sharedWithBookingId: String(sharedWithBookingId) } : {}),
    }).toString();
    return request<{
      vehicles: Vehicle[];
      drivers: DriverOption[];
      overlappingTrips: {
        id: number;
        code: string;
        start_time: string;
        end_time: string;
        destination: string;
        plate_number: string;
        driver_name: string;
      }[];
    }>(`/api/dispatch/availability?${qs}`);
  },

  getTimeline: (date: string) =>
    request<{ date: string; vehicles: Vehicle[]; trips: Booking[] }>(
      `/api/dispatch/timeline?date=${encodeURIComponent(date)}`
    ),

  getVehicles: () => request<{ vehicles: Vehicle[] }>('/api/vehicles'),
  createVehicle: (payload: Partial<Vehicle>) =>
    request<{ vehicle: Vehicle }>('/api/vehicles', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateVehicle: (id: number, payload: Partial<Vehicle>) =>
    request<{ vehicle: Vehicle }>(`/api/vehicles/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getUsers: () => request<{ users: User[] }>('/api/users'),
  createUser: (payload: Partial<User> & { password?: string }) =>
    request<{ user: User }>('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateUser: (id: number, payload: Partial<User> & { new_password?: string }) =>
    request<{ user: User }>(`/api/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getNotifications: () =>
    request<{ notifications: AppNotification[]; unreadCount: number }>('/api/notifications'),
  markAllNotificationsRead: () =>
    request<{ ok: boolean }>('/api/notifications/read-all', { method: 'POST' }),
  markNotificationRead: (id: number) =>
    request<{ ok: boolean }>(`/api/notifications/${id}/read`, { method: 'PATCH' }),

  getReportSummary: () => request<ReportSummary>('/api/reports/summary'),
  getExportUrl: () => {
    const token = getStoredToken();
    return `/api/reports/export?token=${encodeURIComponent(token || '')}`;
  },
};
