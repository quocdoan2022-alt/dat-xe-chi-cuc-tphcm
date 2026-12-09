export type UserRole = 'staff' | 'approver' | 'dispatcher' | 'driver' | 'admin';

export type BookingStatus =
  | 'pending_dept'
  | 'pending_dispatch'
  | 'approved'
  | 'in_progress'
  | 'completed'
  | 'rejected'
  | 'cancelled';

export type VehicleStatus = 'available' | 'in_use' | 'maintenance';

export interface User {
  id: number;
  employee_code: string;
  full_name: string;
  email?: string;
  phone: string;
  role: UserRole;
  department_id?: number | null;
  department_name?: string | null;
  department_code?: string | null;
  license_class?: string | null;
  is_active: number;
}

export interface Department {
  id: number;
  code: string;
  name: string;
}

export interface Vehicle {
  id: number;
  plate_number: string;
  name: string;
  brand: string;
  seats: number;
  vehicle_type: string;
  status: VehicleStatus;
  inspection_due?: string;
  insurance_due?: string;
  current_odo: number;
  notes?: string;
  conflict?: {
    id: number;
    code: string;
    start_time: string;
    end_time: string;
    destination: string;
  } | null;
}

export interface DriverOption {
  id: number;
  employee_code: string;
  full_name: string;
  phone: string;
  license_class?: string | null;
  conflict?: {
    id: number;
    code: string;
    start_time: string;
    end_time: string;
    destination: string;
  } | null;
}

export interface Booking {
  id: number;
  code: string;
  requester_id: number;
  requester_name: string;
  requester_code: string;
  requester_phone: string;
  department_id?: number | null;
  department_name?: string | null;
  department_code?: string | null;
  start_time: string;
  end_time: string;
  pickup_location: string;
  destination: string;
  passenger_count: number;
  vehicle_type_pref: string;
  purpose: string;
  urgency: 'normal' | 'urgent';
  status: BookingStatus;
  dept_approver_id?: number | null;
  dept_approver_name?: string | null;
  dept_approved_at?: string | null;
  dispatcher_id?: number | null;
  dispatcher_name?: string | null;
  dispatched_at?: string | null;
  rejection_reason?: string | null;
  cancel_reason?: string | null;
  shared_with_booking_id?: number | null;
  vehicle_id?: number | null;
  vehicle_plate?: string | null;
  vehicle_name?: string | null;
  vehicle_seats?: number | null;
  vehicle_type?: string | null;
  driver_id?: number | null;
  driver_name?: string | null;
  driver_phone?: string | null;
  driver_license?: string | null;
  assigned_at?: string | null;
  driver_accepted_at?: string | null;
  driver_status?: 'assigned' | 'arriving' | 'on_trip' | 'completed' | null;
  odo_start?: number | null;
  odo_end?: number | null;
  actual_start?: string | null;
  actual_end?: string | null;
  toll_fee?: number;
  fuel_fee?: number;
  parking_fee?: number;
  trip_notes?: string | null;
  rating?: number | null;
  rating_comment?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AppNotification {
  id: number;
  user_id: number;
  title: string;
  message: string;
  type: string;
  booking_id?: number | null;
  is_read: number;
  created_at: string;
}

export interface AppSettings {
  agency_name: string;
  approval_mode: '1_step' | '2_step';
  default_pickup: string;
  google_sheet_url?: string;
  gsheet_webhook_url?: string;
}

export interface ReportSummary {
  totals: {
    total_bookings: number;
    pending_count: number;
    active_count: number;
    completed_count: number;
    total_km: number;
    total_expense: number;
  };
  byDepartment: {
    department_name: string;
    trip_count: number;
    total_km: number;
  }[];
  byVehicle: {
    id: number;
    plate_number: string;
    name: string;
    status: VehicleStatus;
    current_odo: number;
    trip_count: number;
    total_km: number;
  }[];
}

export const ROLE_LABELS: Record<UserRole, string> = {
  staff: 'Cán bộ đặt xe',
  approver: 'Trưởng phòng',
  dispatcher: 'Điều phối viên',
  driver: 'Tài xế',
  admin: 'Quản trị viên',
};

export const STATUS_LABELS: Record<BookingStatus, string> = {
  pending_dept: 'Chờ Trưởng phòng',
  pending_dispatch: 'Chờ điều phối',
  approved: 'Đã phân xe',
  in_progress: 'Đang chạy',
  completed: 'Hoàn thành',
  rejected: 'Từ chối',
  cancelled: 'Đã hủy',
};

export const DRIVER_STATUS_LABELS: Record<string, string> = {
  assigned: 'Đã phân công',
  arriving: 'Đang đến điểm đón',
  on_trip: 'Đang trên hành trình',
  completed: 'Đã hoàn thành',
};
