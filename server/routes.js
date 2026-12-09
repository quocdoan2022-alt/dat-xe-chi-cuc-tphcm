import express from 'express';
import bcrypt from 'bcryptjs';
import * as XLSX from 'xlsx';
import {
  ensureDbReady,
  execute,
  executeBatch,
  formatLocalDateTime,
  queryAll,
  queryOne,
} from './db.js';
import { requireAuth, requireRoles, sanitizeUser, signToken } from './auth.js';

export const apiRouter = express.Router();

// Ensure DB schema & seed exist on every Vercel cold start
apiRouter.use(async (_req, _res, next) => {
  await ensureDbReady();
  next();
});

const BOOKING_SELECT = `
  SELECT
    b.*,
    COALESCE(req.full_name, b.guest_name) AS requester_name,
    COALESCE(req.employee_code, 'NOIBO') AS requester_code,
    COALESCE(req.phone, b.guest_phone) AS requester_phone,
    d.name AS department_name,
    d.code AS department_code,
    app.full_name AS dept_approver_name,
    disp.full_name AS dispatcher_name,
    a.vehicle_id,
    a.driver_id,
    a.assigned_at,
    a.driver_accepted_at,
    v.plate_number AS vehicle_plate,
    v.name AS vehicle_name,
    v.seats AS vehicle_seats,
    v.vehicle_type AS vehicle_type,
    drv.full_name AS driver_name,
    drv.phone AS driver_phone,
    drv.license_class AS driver_license,
    tl.driver_status,
    tl.odo_start,
    tl.odo_end,
    tl.actual_start,
    tl.actual_end,
    tl.toll_fee,
    tl.fuel_fee,
    tl.parking_fee,
    tl.notes AS trip_notes,
    tl.rating,
    tl.rating_comment
  FROM bookings b
  LEFT JOIN users req ON req.id = b.requester_id
  LEFT JOIN departments d ON d.id = b.department_id
  LEFT JOIN users app ON app.id = b.dept_approver_id
  LEFT JOIN users disp ON disp.id = b.dispatcher_id
  LEFT JOIN assignments a ON a.booking_id = b.id
  LEFT JOIN vehicles v ON v.id = a.vehicle_id
  LEFT JOIN users drv ON drv.id = a.driver_id
  LEFT JOIN trip_logs tl ON tl.booking_id = b.id
`;

async function getBookingById(id) {
  return queryOne(`${BOOKING_SELECT} WHERE b.id = ?`, [id]);
}

async function getSetting(key, fallback = '') {
  const row = await queryOne('SELECT value FROM settings WHERE key = ?', [key]);
  return row ? row.value : fallback;
}

const SHEET_STATUS_LABELS = {
  pending_dept: 'Chờ trưởng phòng',
  pending_dispatch: 'Chờ điều phối',
  approved: 'Đã phân xe',
  in_progress: 'Đang chạy',
  completed: 'Hoàn thành',
  rejected: 'Từ chối',
  cancelled: 'Đã hủy',
};

function formatBookingForSheet(r) {
  const km = r.odo_end != null && r.odo_start != null ? Number(r.odo_end) - Number(r.odo_start) : '';
  const expense = Number(r.toll_fee || 0) + Number(r.fuel_fee || 0) + Number(r.parking_fee || 0);
  return {
    code: r.code,
    status: SHEET_STATUS_LABELS[r.status] || r.status,
    requester_name: r.requester_name,
    department_name: r.department_name || '',
    requester_phone: r.requester_phone || '',
    start_time: String(r.start_time || '').replace('T', ' '),
    end_time: String(r.end_time || '').replace('T', ' '),
    pickup_location: r.pickup_location,
    destination: r.destination,
    passenger_count: r.passenger_count,
    vehicle_type_pref: r.vehicle_name || r.vehicle_type_pref,
    purpose: r.purpose,
    vehicle_plate: r.vehicle_plate || '',
    driver_name: r.driver_name || '',
    odo_start: r.odo_start ?? '',
    odo_end: r.odo_end ?? '',
    distance_km: km,
    expense_vnd: expense || '',
    rating: r.rating ? `${r.rating}/5` : '',
    updated_at: String(r.updated_at || '').replace('T', ' '),
  };
}

async function syncToGoogleSheetWebhook(bookingsList, vehiclesList = null) {
  const webhookUrl = (await getSetting('gsheet_webhook_url', '')).trim();
  if (!webhookUrl) return { skipped: true };

  const payload = {
    action: vehiclesList ? 'sync_all' : 'upsert_bookings',
    bookings: bookingsList.map(formatBookingForSheet),
    ...(vehiclesList
      ? {
          vehicles: vehiclesList.map((v) => ({
            plate_number: v.plate_number,
            name: v.name,
            brand: v.brand,
            seats: v.seats,
            status: v.status === 'available' ? 'Sẵn sàng' : v.status === 'in_use' ? 'Đang chạy' : 'Bảo dưỡng',
            current_odo: v.current_odo,
            inspection_due: v.inspection_due || '',
            notes: v.notes || '',
          })),
        }
      : {}),
  };

  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Google Apps Script trả về mã lỗi ${res.status}`);
  }
  return { skipped: false };
}

function triggerBackgroundSheetSync(booking) {
  if (!booking) return;
  syncToGoogleSheetWebhook([booking]).catch((err) => {
    console.warn('[GSHEET SYNC]', err?.message || err);
  });
}

function normalizeDateTime(val) {
  if (!val || typeof val !== 'string') return null;
  const trimmed = val.trim().slice(0, 16);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) return null;
  return trimmed;
}

async function createNotification(userId, title, message, type = 'info', bookingId = null) {
  if (!userId) return;
  const nowIso = formatLocalDateTime(new Date());
  await execute(
    `INSERT INTO notifications (user_id, title, message, type, booking_id, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?)`,
    [userId, title, message, type, bookingId, nowIso]
  );
}

async function notifyRole(role, title, message, type = 'info', bookingId = null, departmentId = null) {
  let users;
  if (departmentId && role === 'approver') {
    users = await queryAll(
      'SELECT id FROM users WHERE role = ? AND department_id = ? AND is_active = 1',
      [role, departmentId]
    );
  } else {
    users = await queryAll('SELECT id FROM users WHERE role = ? AND is_active = 1', [role]);
  }
  for (const u of users) {
    await createNotification(u.id, title, message, type, bookingId);
  }
}

async function generateBookingCode() {
  const row = await queryOne('SELECT MAX(id) AS max_id FROM bookings');
  const nextNum = 2601 + Number(row?.max_id || 0);
  return `DX-${nextNum}`;
}

async function findConflicts({
  vehicleId,
  driverId,
  startTime,
  endTime,
  excludeBookingId = 0,
  sharedWithBookingId = null,
}) {
  const rows = await queryAll(
    `SELECT b.id, b.code, b.start_time, b.end_time, b.destination, b.shared_with_booking_id,
            a.vehicle_id, a.driver_id
     FROM bookings b
     JOIN assignments a ON a.booking_id = b.id
     WHERE b.status IN ('approved', 'in_progress')
       AND b.id != ?
       AND b.start_time < ?
       AND b.end_time > ?`,
    [excludeBookingId, endTime, startTime]
  );

  const vehicleConflicts = [];
  const driverConflicts = [];

  for (const r of rows) {
    const isCarpoolMatch =
      sharedWithBookingId &&
      (Number(r.id) === Number(sharedWithBookingId) ||
        Number(r.shared_with_booking_id) === Number(sharedWithBookingId));

    if (isCarpoolMatch) continue;

    if (vehicleId && Number(r.vehicle_id) === Number(vehicleId)) {
      vehicleConflicts.push(r);
    }
    if (driverId && Number(r.driver_id) === Number(driverId)) {
      driverConflicts.push(r);
    }
  }

  return { vehicleConflicts, driverConflicts };
}

// Health check
apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true, time: formatLocalDateTime(new Date()) });
});

// Public quick-booking endpoints (no login required for department staff)
apiRouter.get('/public/info', async (_req, res) => {
  const departments = await queryAll('SELECT id, code, name FROM departments ORDER BY id ASC');
  const vehicles = await queryAll(
    "SELECT id, plate_number, name, seats, vehicle_type, status FROM vehicles WHERE status != 'maintenance' ORDER BY seats"
  );
  res.json({
    settings: {
      agency_name: await getSetting('agency_name', 'Chi Cục Chăn Nuôi và Thú y TPHCM'),
      approval_mode: await getSetting('approval_mode', '1_step'),
      default_pickup: await getSetting('default_pickup', 'Trụ sở chính Cơ quan (Cổng A)'),
    },
    departments,
    vehicles,
  });
});

apiRouter.get('/public/bookings', async (req, res) => {
  const query = String(req.query.query || '').trim();
  const codesRaw = String(req.query.codes || '').trim();

  if (!query && !codesRaw) {
    return res.json({ bookings: [] });
  }

  let bookings = [];
  if (query) {
    const like = `%${query}%`;
    bookings = await queryAll(
      `${BOOKING_SELECT}
       WHERE UPPER(b.code) = UPPER(?)
          OR COALESCE(req.phone, b.guest_phone) = ?
          OR b.code LIKE ?
          OR COALESCE(req.phone, b.guest_phone) LIKE ?
       ORDER BY b.id DESC
       LIMIT 20`,
      [query, query, like, like]
    );
  } else {
    const codes = codesRaw
      .split(',')
      .map((c) => c.trim().toUpperCase())
      .filter(Boolean)
      .slice(0, 20);
    if (codes.length === 0) return res.json({ bookings: [] });
    const placeholders = codes.map(() => '?').join(',');
    bookings = await queryAll(
      `${BOOKING_SELECT} WHERE UPPER(b.code) IN (${placeholders}) ORDER BY b.id DESC`,
      codes
    );
  }

  res.json({ bookings });
});

apiRouter.post('/public/bookings', async (req, res) => {
  const {
    department_id,
    guest_name,
    guest_phone,
    start_time,
    end_time,
    pickup_location,
    destination,
    passenger_count,
    vehicle_type_pref,
    purpose,
    urgency = 'normal',
  } = req.body || {};

  if (!department_id || !guest_name || !guest_phone) {
    return res.status(400).json({ error: 'Vui lòng chọn Phòng ban, nhập Họ tên và Số điện thoại.' });
  }
  const cleanPhone = String(guest_phone).trim();
  if (cleanPhone.length < 8) {
    return res.status(400).json({ error: 'Số điện thoại liên hệ không hợp lệ.' });
  }

  const start = normalizeDateTime(start_time);
  const end = normalizeDateTime(end_time);
  if (!start || !end) {
    return res.status(400).json({ error: 'Thời gian đi và về không hợp lệ.' });
  }
  if (end <= start) {
    return res.status(400).json({ error: 'Giờ về dự kiến phải sau giờ khởi hành.' });
  }
  if (!pickup_location || !destination || !purpose) {
    return res.status(400).json({ error: 'Vui lòng điền đầy đủ điểm đón, điểm đến và mục đích công tác.' });
  }

  const dept = await queryOne('SELECT id, name FROM departments WHERE id = ?', [Number(department_id)]);
  if (!dept) {
    return res.status(400).json({ error: 'Phòng ban không hợp lệ.' });
  }

  const approvalMode = await getSetting('approval_mode', '1_step');
  const initialStatus = approvalMode === '2_step' ? 'pending_dept' : 'pending_dispatch';
  const nowIso = formatLocalDateTime(new Date());
  const code = await generateBookingCode();
  const cleanName = String(guest_name).trim();

  const result = await execute(
    `INSERT INTO bookings (
      code, requester_id, guest_name, guest_phone, department_id, start_time, end_time,
      pickup_location, destination, passenger_count, vehicle_type_pref,
      purpose, urgency, status, created_at, updated_at
    ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      code,
      cleanName,
      cleanPhone,
      dept.id,
      start,
      end,
      String(pickup_location).trim(),
      String(destination).trim(),
      Math.max(1, Number(passenger_count) || 1),
      String(vehicle_type_pref || '4 chỗ'),
      String(purpose).trim(),
      urgency === 'urgent' ? 'urgent' : 'normal',
      initialStatus,
      nowIso,
      nowIso,
    ]
  );

  const bookingId = result.lastInsertRowid;
  if (initialStatus === 'pending_dept') {
    await notifyRole(
      'approver',
      'Đơn đặt xe chờ duyệt phòng',
      `${cleanName} (${dept.name}) tạo đơn ${code} đi ${destination}.`,
      urgency === 'urgent' ? 'warning' : 'info',
      bookingId,
      dept.id
    );
  } else {
    await notifyRole(
      'dispatcher',
      'Yêu cầu đặt xe mới cần phân xe',
      `${cleanName} (${dept.name}) gửi đơn ${code} đi ${destination}.`,
      urgency === 'urgent' ? 'warning' : 'info',
      bookingId
    );
  }

  const createdBooking = await getBookingById(bookingId);
  triggerBackgroundSheetSync(createdBooking);
  res.status(201).json({ booking: createdBooking });
});

apiRouter.post('/public/bookings/:id/cancel', async (req, res) => {
  const booking = await getBookingById(req.params.id);
  if (!booking) return res.status(404).json({ error: 'Không tìm thấy đơn đặt xe.' });

  const phone = String(req.body?.phone || '').trim();
  if (!phone || phone !== booking.requester_phone) {
    return res.status(403).json({ error: 'Số điện thoại xác nhận không khớp với người đặt đơn này.' });
  }
  if (!['pending_dept', 'pending_dispatch', 'approved'].includes(booking.status)) {
    return res.status(400).json({ error: 'Chỉ có thể hủy đơn khi chuyến xe chưa khởi hành.' });
  }

  const reason = String(req.body?.reason || '').trim() || 'Người đặt hủy trực tiếp trên thiết bị.';
  const nowIso = formatLocalDateTime(new Date());

  await execute(`UPDATE bookings SET status = 'cancelled', cancel_reason = ?, updated_at = ? WHERE id = ?`, [
    reason,
    nowIso,
    booking.id,
  ]);

  if (booking.driver_id) {
    await createNotification(
      booking.driver_id,
      'Chuyến xe đã bị hủy',
      `Chuyến ${booking.code} (${booking.start_time.replace('T', ' ')}) đã bị hủy: ${reason}`,
      'warning',
      booking.id
    );
  }

  const updated = await getBookingById(booking.id);
  triggerBackgroundSheetSync(updated);
  res.json({ booking: updated });
});

apiRouter.post('/public/bookings/:id/rate', async (req, res) => {
  const booking = await getBookingById(req.params.id);
  if (!booking) return res.status(404).json({ error: 'Không tìm thấy chuyến xe.' });
  const phone = String(req.body?.phone || '').trim();
  if (!phone || phone !== booking.requester_phone) {
    return res.status(403).json({ error: 'Số điện thoại xác nhận không khớp với người đặt.' });
  }
  if (booking.status !== 'completed') {
    return res.status(400).json({ error: 'Chỉ đánh giá được chuyến đã hoàn thành.' });
  }
  const rating = Math.min(5, Math.max(1, Number(req.body?.rating) || 5));
  const comment = String(req.body?.rating_comment || '').trim();
  await execute('UPDATE trip_logs SET rating = ?, rating_comment = ? WHERE booking_id = ?', [
    rating,
    comment,
    booking.id,
  ]);
  const updated = await getBookingById(booking.id);
  triggerBackgroundSheetSync(updated);
  res.json({ booking: updated });
});

// Auth routes
apiRouter.get('/auth/demo-accounts', async (_req, res) => {
  const rows = await queryAll(`
    SELECT u.id, u.employee_code, u.full_name, u.role, u.phone, u.license_class,
           d.name AS department_name
    FROM users u
    LEFT JOIN departments d ON d.id = u.department_id
    WHERE u.is_active = 1
    ORDER BY CASE u.role
      WHEN 'staff' THEN 1
      WHEN 'approver' THEN 2
      WHEN 'dispatcher' THEN 3
      WHEN 'driver' THEN 4
      WHEN 'admin' THEN 5
    END, u.id
  `);
  res.json({ accounts: rows });
});

apiRouter.post('/auth/login', async (req, res) => {
  const { identifier, password } = req.body || {};
  if (!identifier || !password) {
    return res.status(400).json({ error: 'Vui lòng nhập mã nhân viên / email và mật khẩu.' });
  }

  const key = String(identifier).trim();
  const user = await queryOne(
    `SELECT u.*, d.name AS department_name, d.code AS department_code
     FROM users u
     LEFT JOIN departments d ON d.id = u.department_id
     WHERE LOWER(u.employee_code) = LOWER(?) OR LOWER(u.email) = LOWER(?) OR u.phone = ?`,
    [key, key, key]
  );

  if (!user) {
    return res.status(401).json({ error: 'Không tìm thấy tài khoản phù hợp.' });
  }
  if (!user.is_active) {
    return res.status(403).json({ error: 'Tài khoản đã bị tạm khóa. Liên hệ Quản trị viên.' });
  }
  if (!bcrypt.compareSync(String(password), user.password_hash)) {
    return res.status(401).json({ error: 'Mật khẩu không chính xác.' });
  }

  const token = signToken(user);
  res.json({ token, user: sanitizeUser(user) });
});

apiRouter.get('/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// Settings & Departments
apiRouter.get('/settings', requireAuth, async (_req, res) => {
  const rows = await queryAll('SELECT key, value FROM settings');
  const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  res.json({ settings });
});

apiRouter.patch('/settings', requireAuth, requireRoles('admin'), async (req, res) => {
  const allowed = ['agency_name', 'approval_mode', 'default_pickup', 'google_sheet_url', 'gsheet_webhook_url'];
  for (const key of allowed) {
    if (req.body[key] !== undefined) {
      if (key === 'approval_mode' && !['1_step', '2_step'].includes(req.body[key])) {
        return res.status(400).json({ error: 'Chế độ duyệt không hợp lệ.' });
      }
      await execute(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        [key, String(req.body[key]).trim()]
      );
    }
  }
  const rows = await queryAll('SELECT key, value FROM settings');
  res.json({ settings: Object.fromEntries(rows.map((r) => [r.key, r.value])) });
});

apiRouter.post('/gsheets/sync-all', requireAuth, requireRoles('admin', 'dispatcher'), async (_req, res) => {
  const webhookUrl = (await getSetting('gsheet_webhook_url', '')).trim();
  if (!webhookUrl) {
    return res.status(400).json({
      error: 'Chưa cấu hình URL Google Apps Script Webhook trong mục Cấu hình.',
    });
  }
  const bookings = await queryAll(`${BOOKING_SELECT} ORDER BY b.id ASC`);
  const vehicles = await queryAll('SELECT * FROM vehicles ORDER BY seats, plate_number');
  await syncToGoogleSheetWebhook(bookings, vehicles);
  res.json({ ok: true, bookingsCount: bookings.length, vehiclesCount: vehicles.length });
});

apiRouter.get('/departments', requireAuth, async (_req, res) => {
  const departments = await queryAll('SELECT * FROM departments ORDER BY id ASC');
  res.json({ departments });
});

apiRouter.post('/departments', requireAuth, requireRoles('admin'), async (req, res) => {
  const { code, name } = req.body || {};
  if (!code || !name) {
    return res.status(400).json({ error: 'Cần nhập mã phòng và tên phòng ban.' });
  }
  try {
    const result = await execute('INSERT INTO departments (code, name) VALUES (?, ?)', [
      String(code).trim().toUpperCase(),
      String(name).trim(),
    ]);
    const dept = await queryOne('SELECT * FROM departments WHERE id = ?', [result.lastInsertRowid]);
    res.status(201).json({ department: dept });
  } catch {
    res.status(400).json({ error: 'Mã phòng ban đã tồn tại.' });
  }
});

// Bookings
apiRouter.get('/bookings', requireAuth, async (req, res) => {
  const { scope = 'all', status = '', date = '', search = '' } = req.query;
  const conditions = [];
  const params = [];

  if (scope === 'mine') {
    conditions.push('b.requester_id = ?');
    params.push(req.user.id);
  } else if (scope === 'dept') {
    if (req.user.role === 'approver') {
      conditions.push('b.department_id = ?');
      params.push(req.user.department_id);
    }
  } else if (scope === 'driver') {
    conditions.push('a.driver_id = ?');
    params.push(req.user.id);
  } else if (scope === 'all' && req.user.role === 'staff') {
    conditions.push('b.requester_id = ?');
    params.push(req.user.id);
  } else if (scope === 'all' && req.user.role === 'driver') {
    conditions.push('a.driver_id = ?');
    params.push(req.user.id);
  }

  if (status && status !== 'all') {
    if (status === 'pending_any') {
      conditions.push("b.status IN ('pending_dept', 'pending_dispatch')");
    } else {
      conditions.push('b.status = ?');
      params.push(status);
    }
  }

  if (date) {
    conditions.push('(substr(b.start_time, 1, 10) <= ? AND substr(b.end_time, 1, 10) >= ?)');
    params.push(date, date);
  }

  if (search) {
    const like = `%${String(search).trim()}%`;
    conditions.push(
      '(b.code LIKE ? OR b.destination LIKE ? OR b.purpose LIKE ? OR COALESCE(req.full_name, b.guest_name) LIKE ? OR v.plate_number LIKE ?)'
    );
    params.push(like, like, like, like, like);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const bookings = await queryAll(
    `${BOOKING_SELECT} ${whereClause} ORDER BY b.start_time DESC, b.id DESC`,
    params
  );
  res.json({ bookings });
});

apiRouter.get('/bookings/:id', requireAuth, async (req, res) => {
  const booking = await getBookingById(req.params.id);
  if (!booking) return res.status(404).json({ error: 'Không tìm thấy đơn đặt xe.' });
  res.json({ booking });
});

apiRouter.post('/bookings', requireAuth, async (req, res) => {
  const {
    start_time,
    end_time,
    pickup_location,
    destination,
    passenger_count,
    vehicle_type_pref,
    purpose,
    urgency = 'normal',
  } = req.body || {};

  const start = normalizeDateTime(start_time);
  const end = normalizeDateTime(end_time);
  if (!start || !end) {
    return res.status(400).json({ error: 'Thời gian đi và về không hợp lệ.' });
  }
  if (end <= start) {
    return res.status(400).json({ error: 'Giờ về dự kiến phải sau giờ khởi hành.' });
  }
  if (!pickup_location || !destination || !purpose) {
    return res.status(400).json({ error: 'Vui lòng điền đầy đủ điểm đón, điểm đến và mục đích công tác.' });
  }

  const approvalMode = await getSetting('approval_mode', '1_step');
  const initialStatus = approvalMode === '2_step' && req.user.role === 'staff' ? 'pending_dept' : 'pending_dispatch';
  const nowIso = formatLocalDateTime(new Date());
  const code = await generateBookingCode();

  const result = await execute(
    `INSERT INTO bookings (
      code, requester_id, department_id, start_time, end_time,
      pickup_location, destination, passenger_count, vehicle_type_pref,
      purpose, urgency, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      code,
      req.user.id,
      req.user.department_id,
      start,
      end,
      String(pickup_location).trim(),
      String(destination).trim(),
      Math.max(1, Number(passenger_count) || 1),
      String(vehicle_type_pref || '4 chỗ'),
      String(purpose).trim(),
      urgency === 'urgent' ? 'urgent' : 'normal',
      initialStatus,
      nowIso,
      nowIso,
    ]
  );

  const bookingId = result.lastInsertRowid;
  if (initialStatus === 'pending_dept') {
    await notifyRole(
      'approver',
      'Đơn đặt xe chờ duyệt phòng',
      `${req.user.full_name} tạo đơn ${code} đi ${destination}.`,
      urgency === 'urgent' ? 'warning' : 'info',
      bookingId,
      req.user.department_id
    );
  } else {
    await notifyRole(
      'dispatcher',
      'Yêu cầu đặt xe mới cần phân xe',
      `${req.user.full_name} gửi đơn ${code} đi ${destination}.`,
      urgency === 'urgent' ? 'warning' : 'info',
      bookingId
    );
  }

  const createdBooking = await getBookingById(bookingId);
  triggerBackgroundSheetSync(createdBooking);
  res.status(201).json({ booking: createdBooking });
});

apiRouter.post('/bookings/:id/dept-approve', requireAuth, requireRoles('approver', 'admin'), async (req, res) => {
  const booking = await getBookingById(req.params.id);
  if (!booking) return res.status(404).json({ error: 'Không tìm thấy đơn.' });
  if (booking.status !== 'pending_dept') {
    return res.status(400).json({ error: 'Đơn này không ở trạng thái chờ Trưởng phòng duyệt.' });
  }
  const nowIso = formatLocalDateTime(new Date());
  await execute(
    `UPDATE bookings
     SET status = 'pending_dispatch', dept_approver_id = ?, dept_approved_at = ?, updated_at = ?
     WHERE id = ?`,
    [req.user.id, nowIso, nowIso, booking.id]
  );

  await notifyRole(
    'dispatcher',
    'Đơn đã qua duyệt cấp phòng',
    `Đơn ${booking.code} (${booking.requester_name}) đã được duyệt cấp 1, chờ phân xe.`,
    'info',
    booking.id
  );
  await createNotification(
    booking.requester_id,
    'Trưởng phòng đã duyệt đơn',
    `Đơn ${booking.code} đã được chuyển sang Văn phòng để điều phối xe.`,
    'info',
    booking.id
  );

  const updatedBooking = await getBookingById(booking.id);
  triggerBackgroundSheetSync(updatedBooking);
  res.json({ booking: updatedBooking });
});

apiRouter.post('/bookings/:id/assign', requireAuth, requireRoles('dispatcher', 'admin'), async (req, res) => {
  const booking = await getBookingById(req.params.id);
  if (!booking) return res.status(404).json({ error: 'Không tìm thấy đơn đặt xe.' });
  if (!['pending_dept', 'pending_dispatch', 'approved'].includes(booking.status)) {
    return res.status(400).json({ error: 'Không thể điều phối đơn ở trạng thái hiện tại.' });
  }

  const { vehicle_id, driver_id, shared_with_booking_id = null } = req.body || {};
  if (!vehicle_id || !driver_id) {
    return res.status(400).json({ error: 'Vui lòng chọn cả Xe và Tài xế.' });
  }

  const vehicle = await queryOne('SELECT * FROM vehicles WHERE id = ?', [vehicle_id]);
  if (!vehicle) return res.status(404).json({ error: 'Không tìm thấy xe.' });
  if (vehicle.status === 'maintenance') {
    return res.status(400).json({ error: `Xe ${vehicle.plate_number} đang bảo dưỡng, không thể phân công.` });
  }

  const driver = await queryOne(
    "SELECT * FROM users WHERE id = ? AND role = 'driver' AND is_active = 1",
    [driver_id]
  );
  if (!driver) return res.status(404).json({ error: 'Không tìm thấy tài xế hợp lệ.' });

  const { vehicleConflicts, driverConflicts } = await findConflicts({
    vehicleId: vehicle.id,
    driverId: driver.id,
    startTime: booking.start_time,
    endTime: booking.end_time,
    excludeBookingId: booking.id,
    sharedWithBookingId: shared_with_booking_id,
  });

  if (vehicleConflicts.length > 0) {
    const c = vehicleConflicts[0];
    return res.status(409).json({
      error: `Xe ${vehicle.plate_number} bị trùng lịch với đơn ${c.code} (${c.start_time.slice(11)} - ${c.end_time.slice(11)}). Hãy chọn xe khác hoặc chọn Ghép chuyến.`,
    });
  }

  if (driverConflicts.length > 0) {
    const c = driverConflicts[0];
    return res.status(409).json({
      error: `Tài xế ${driver.full_name} bị trùng lịch với đơn ${c.code} (${c.start_time.slice(11)} - ${c.end_time.slice(11)}).`,
    });
  }

  const nowIso = formatLocalDateTime(new Date());
  await executeBatch([
    {
      sql: `UPDATE bookings
            SET status = 'approved',
                dispatcher_id = ?,
                dispatched_at = ?,
                shared_with_booking_id = ?,
                updated_at = ?
            WHERE id = ?`,
      args: [req.user.id, nowIso, shared_with_booking_id ? Number(shared_with_booking_id) : null, nowIso, booking.id],
    },
    {
      sql: `INSERT INTO assignments (booking_id, vehicle_id, driver_id, assigned_by, assigned_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(booking_id) DO UPDATE SET
              vehicle_id = excluded.vehicle_id,
              driver_id = excluded.driver_id,
              assigned_by = excluded.assigned_by,
              assigned_at = excluded.assigned_at,
              driver_accepted_at = NULL`,
      args: [booking.id, vehicle.id, driver.id, req.user.id, nowIso],
    },
    {
      sql: `INSERT INTO trip_logs (booking_id, driver_status)
            VALUES (?, 'assigned')
            ON CONFLICT(booking_id) DO UPDATE SET driver_status = 'assigned'`,
      args: [booking.id],
    },
  ]);

  await createNotification(
    booking.requester_id,
    'Đơn đặt xe đã được duyệt & phân xe',
    `Đơn ${booking.code} được phân xe ${vehicle.plate_number} (${vehicle.name}), tài xế ${driver.full_name} (${driver.phone}).`,
    'success',
    booking.id
  );
  await createNotification(
    driver.id,
    'Bạn có lệnh điều xe mới',
    `Chuyến ${booking.code}: Đón tại ${booking.pickup_location} → ${booking.destination} (${booking.start_time.replace('T', ' ')}).`,
    'info',
    booking.id
  );

  const assignedBooking = await getBookingById(booking.id);
  triggerBackgroundSheetSync(assignedBooking);
  res.json({ booking: assignedBooking });
});

apiRouter.post('/bookings/:id/reject', requireAuth, requireRoles('approver', 'dispatcher', 'admin'), async (req, res) => {
  const booking = await getBookingById(req.params.id);
  if (!booking) return res.status(404).json({ error: 'Không tìm thấy đơn.' });
  if (['completed', 'cancelled', 'rejected'].includes(booking.status)) {
    return res.status(400).json({ error: 'Không thể từ chối đơn ở trạng thái này.' });
  }
  const reason = String(req.body?.reason || '').trim() || 'Không bố trí được phương tiện phù hợp.';
  const nowIso = formatLocalDateTime(new Date());

  await execute(
    `UPDATE bookings SET status = 'rejected', rejection_reason = ?, updated_at = ? WHERE id = ?`,
    [reason, nowIso, booking.id]
  );

  await createNotification(
    booking.requester_id,
    'Yêu cầu đặt xe bị từ chối',
    `Đơn ${booking.code} đã bị từ chối. Lý do: ${reason}`,
    'danger',
    booking.id
  );

  const rejectedBooking = await getBookingById(booking.id);
  triggerBackgroundSheetSync(rejectedBooking);
  res.json({ booking: rejectedBooking });
});

apiRouter.post('/bookings/:id/cancel', requireAuth, async (req, res) => {
  const booking = await getBookingById(req.params.id);
  if (!booking) return res.status(404).json({ error: 'Không tìm thấy đơn.' });

  const canCancel =
    booking.requester_id === req.user.id || ['dispatcher', 'admin'].includes(req.user.role);
  if (!canCancel) {
    return res.status(403).json({ error: 'Bạn không có quyền hủy đơn này.' });
  }
  if (!['pending_dept', 'pending_dispatch', 'approved'].includes(booking.status)) {
    return res.status(400).json({ error: 'Chỉ có thể hủy đơn khi chuyến xe chưa khởi hành.' });
  }

  const reason = String(req.body?.reason || '').trim() || 'Thay đổi kế hoạch công tác.';
  const nowIso = formatLocalDateTime(new Date());

  await execute(
    `UPDATE bookings SET status = 'cancelled', cancel_reason = ?, updated_at = ? WHERE id = ?`,
    [reason, nowIso, booking.id]
  );

  if (booking.driver_id) {
    await createNotification(
      booking.driver_id,
      'Chuyến xe đã bị hủy',
      `Chuyến ${booking.code} (${booking.start_time.replace('T', ' ')}) đã bị hủy: ${reason}`,
      'warning',
      booking.id
    );
  }
  if (booking.requester_id !== req.user.id) {
    await createNotification(
      booking.requester_id,
      'Đơn đặt xe đã được hủy',
      `Đơn ${booking.code} đã hủy: ${reason}`,
      'warning',
      booking.id
    );
  }

  const cancelledBooking = await getBookingById(booking.id);
  triggerBackgroundSheetSync(cancelledBooking);
  res.json({ booking: cancelledBooking });
});

// Driver workflow
apiRouter.post('/bookings/:id/driver-status', requireAuth, requireRoles('driver', 'admin'), async (req, res) => {
  const booking = await getBookingById(req.params.id);
  if (!booking) return res.status(404).json({ error: 'Không tìm thấy chuyến xe.' });
  if (req.user.role === 'driver' && booking.driver_id !== req.user.id) {
    return res.status(403).json({ error: 'Bạn không phải tài xế phụ trách chuyến này.' });
  }
  if (!['approved', 'in_progress'].includes(booking.status)) {
    return res.status(400).json({ error: 'Trạng thái đơn chưa sẵn sàng cho tài xế cập nhật.' });
  }

  const { action, odo_start, odo_end, toll_fee = 0, fuel_fee = 0, parking_fee = 0, notes = '' } = req.body || {};
  const nowIso = formatLocalDateTime(new Date());

  if (action === 'accept') {
    await execute('UPDATE assignments SET driver_accepted_at = ? WHERE booking_id = ?', [nowIso, booking.id]);
    await createNotification(
      booking.requester_id,
      'Tài xế đã nhận lệnh',
      `Tài xế ${booking.driver_name} đã xác nhận nhận chuyến ${booking.code}.`,
      'info',
      booking.id
    );
  } else if (action === 'arriving') {
    await executeBatch([
      { sql: "UPDATE trip_logs SET driver_status = 'arriving' WHERE booking_id = ?", args: [booking.id] },
      {
        sql: 'UPDATE assignments SET driver_accepted_at = COALESCE(driver_accepted_at, ?) WHERE booking_id = ?',
        args: [nowIso, booking.id],
      },
    ]);
    await createNotification(
      booking.requester_id,
      'Xe đang đến điểm đón',
      `Xe ${booking.vehicle_plate} (Tài xế ${booking.driver_name}) đang di chuyển tới ${booking.pickup_location}.`,
      'info',
      booking.id
    );
  } else if (action === 'on_trip') {
    const startOdoNum =
      odo_start !== undefined && odo_start !== '' ? Number(odo_start) : Number(booking.current_odo || 0);
    await executeBatch([
      { sql: "UPDATE bookings SET status = 'in_progress', updated_at = ? WHERE id = ?", args: [nowIso, booking.id] },
      { sql: "UPDATE vehicles SET status = 'in_use' WHERE id = ?", args: [booking.vehicle_id] },
      {
        sql: "UPDATE trip_logs SET driver_status = 'on_trip', odo_start = ?, actual_start = ?, notes = COALESCE(NULLIF(?, ''), notes) WHERE booking_id = ?",
        args: [startOdoNum, nowIso, String(notes), booking.id],
      },
    ]);
    await createNotification(
      booking.requester_id,
      'Chuyến đi đã bắt đầu',
      `Chuyến ${booking.code} đang trên hành trình tới ${booking.destination}.`,
      'info',
      booking.id
    );
  } else if (action === 'completed') {
    const startVal = Number(booking.odo_start ?? Number(odo_start || 0));
    const endVal = Number(odo_end);
    if (!Number.isFinite(endVal) || endVal < startVal) {
      return res.status(400).json({
        error: `Chỉ số ODO kết thúc phải lớn hơn hoặc bằng ODO lúc đi (${startVal} km).`,
      });
    }
    await executeBatch([
      { sql: "UPDATE bookings SET status = 'completed', updated_at = ? WHERE id = ?", args: [nowIso, booking.id] },
      {
        sql: "UPDATE vehicles SET status = 'available', current_odo = MAX(current_odo, ?) WHERE id = ?",
        args: [endVal, booking.vehicle_id],
      },
      {
        sql: `UPDATE trip_logs
              SET driver_status = 'completed',
                  odo_start = COALESCE(odo_start, ?),
                  odo_end = ?,
                  actual_start = COALESCE(actual_start, ?),
                  actual_end = ?,
                  toll_fee = ?,
                  fuel_fee = ?,
                  parking_fee = ?,
                  notes = ?
              WHERE booking_id = ?`,
        args: [
          startVal,
          endVal,
          nowIso,
          nowIso,
          Math.max(0, Number(toll_fee) || 0),
          Math.max(0, Number(fuel_fee) || 0),
          Math.max(0, Number(parking_fee) || 0),
          String(notes || '').trim(),
          booking.id,
        ],
      },
    ]);
    await createNotification(
      booking.requester_id,
      'Chuyến xe đã hoàn thành',
      `Chuyến ${booking.code} đã kết thúc (${endVal - startVal} km). Bạn có thể đánh giá chất lượng phục vụ.`,
      'success',
      booking.id
    );
  } else {
    return res.status(400).json({ error: 'Hành động cập nhật không hợp lệ.' });
  }

  const driverUpdatedBooking = await getBookingById(booking.id);
  triggerBackgroundSheetSync(driverUpdatedBooking);
  res.json({ booking: driverUpdatedBooking });
});

apiRouter.post('/bookings/:id/rate', requireAuth, async (req, res) => {
  const booking = await getBookingById(req.params.id);
  if (!booking) return res.status(404).json({ error: 'Không tìm thấy chuyến xe.' });
  if (booking.requester_id !== req.user.id) {
    return res.status(403).json({ error: 'Chỉ người đặt xe mới có thể đánh giá.' });
  }
  if (booking.status !== 'completed') {
    return res.status(400).json({ error: 'Chỉ đánh giá được chuyến đã hoàn thành.' });
  }
  const rating = Math.min(5, Math.max(1, Number(req.body?.rating) || 5));
  const comment = String(req.body?.rating_comment || '').trim();
  await execute('UPDATE trip_logs SET rating = ?, rating_comment = ? WHERE booking_id = ?', [
    rating,
    comment,
    booking.id,
  ]);
  const ratedBooking = await getBookingById(booking.id);
  triggerBackgroundSheetSync(ratedBooking);
  res.json({ booking: ratedBooking });
});

// Dispatch availability & timeline
apiRouter.get('/dispatch/availability', requireAuth, requireRoles('dispatcher', 'admin'), async (req, res) => {
  const { start, end, excludeBookingId = 0, sharedWithBookingId = '' } = req.query;
  const vehicles = await queryAll('SELECT * FROM vehicles ORDER BY seats, plate_number');
  const drivers = await queryAll(
    "SELECT id, employee_code, full_name, phone, license_class FROM users WHERE role = 'driver' AND is_active = 1 ORDER BY full_name"
  );

  if (!start || !end) {
    return res.json({ vehicles, drivers, activeApproved: [] });
  }

  const overlapping = await queryAll(
    `SELECT b.id, b.code, b.start_time, b.end_time, b.destination, b.shared_with_booking_id,
            a.vehicle_id, a.driver_id, v.plate_number, drv.full_name AS driver_name
     FROM bookings b
     JOIN assignments a ON a.booking_id = b.id
     JOIN vehicles v ON v.id = a.vehicle_id
     JOIN users drv ON drv.id = a.driver_id
     WHERE b.status IN ('approved', 'in_progress')
       AND b.id != ?
       AND b.start_time < ?
       AND b.end_time > ?`,
    [Number(excludeBookingId) || 0, String(end), String(start)]
  );

  const sharedId = sharedWithBookingId ? Number(sharedWithBookingId) : null;

  const enrichedVehicles = vehicles.map((v) => {
    const conflict = overlapping.find(
      (o) =>
        Number(o.vehicle_id) === Number(v.id) &&
        !(sharedId && (Number(o.id) === sharedId || Number(o.shared_with_booking_id) === sharedId))
    );
    return {
      ...v,
      conflict: conflict || null,
    };
  });

  const enrichedDrivers = drivers.map((d) => {
    const conflict = overlapping.find(
      (o) =>
        Number(o.driver_id) === Number(d.id) &&
        !(sharedId && (Number(o.id) === sharedId || Number(o.shared_with_booking_id) === sharedId))
    );
    return {
      ...d,
      conflict: conflict || null,
    };
  });

  res.json({
    vehicles: enrichedVehicles,
    drivers: enrichedDrivers,
    overlappingTrips: overlapping,
  });
});

apiRouter.get('/dispatch/timeline', requireAuth, requireRoles('dispatcher', 'admin', 'approver'), async (req, res) => {
  const date = String(req.query.date || formatLocalDateTime(new Date()).slice(0, 10));
  const vehicles = await queryAll('SELECT * FROM vehicles ORDER BY seats, plate_number');
  const trips = await queryAll(
    `${BOOKING_SELECT}
     WHERE b.status IN ('approved', 'in_progress', 'completed')
       AND a.vehicle_id IS NOT NULL
       AND substr(b.start_time, 1, 10) <= ?
       AND substr(b.end_time, 1, 10) >= ?
     ORDER BY b.start_time ASC`,
    [date, date]
  );

  res.json({ date, vehicles, trips });
});

// Vehicles CRUD
apiRouter.get('/vehicles', requireAuth, async (_req, res) => {
  const vehicles = await queryAll('SELECT * FROM vehicles ORDER BY seats, plate_number');
  res.json({ vehicles });
});

apiRouter.post('/vehicles', requireAuth, requireRoles('admin', 'dispatcher'), async (req, res) => {
  const {
    plate_number,
    name,
    brand,
    seats,
    vehicle_type,
    status = 'available',
    inspection_due = '',
    insurance_due = '',
    current_odo = 0,
    notes = '',
  } = req.body || {};
  if (!plate_number || !name || !brand || !seats) {
    return res.status(400).json({ error: 'Vui lòng nhập biển số, tên xe, hãng xe và số chỗ.' });
  }
  try {
    const result = await execute(
      `INSERT INTO vehicles (plate_number, name, brand, seats, vehicle_type, status, inspection_due, insurance_due, current_odo, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        String(plate_number).trim().toUpperCase(),
        String(name).trim(),
        String(brand).trim(),
        Number(seats),
        String(vehicle_type || `${seats} chỗ`),
        status,
        inspection_due,
        insurance_due,
        Math.max(0, Number(current_odo) || 0),
        String(notes || '').trim(),
      ]
    );
    const vehicle = await queryOne('SELECT * FROM vehicles WHERE id = ?', [result.lastInsertRowid]);
    res.status(201).json({ vehicle });
  } catch {
    res.status(400).json({ error: 'Biển số xe đã tồn tại trong hệ thống.' });
  }
});

apiRouter.patch('/vehicles/:id', requireAuth, requireRoles('admin', 'dispatcher'), async (req, res) => {
  const existing = await queryOne('SELECT * FROM vehicles WHERE id = ?', [req.params.id]);
  if (!existing) return res.status(404).json({ error: 'Không tìm thấy xe.' });

  const fields = {
    name: req.body.name ?? existing.name,
    brand: req.body.brand ?? existing.brand,
    seats: req.body.seats !== undefined ? Number(req.body.seats) : existing.seats,
    vehicle_type: req.body.vehicle_type ?? existing.vehicle_type,
    status: req.body.status ?? existing.status,
    inspection_due: req.body.inspection_due ?? existing.inspection_due,
    insurance_due: req.body.insurance_due ?? existing.insurance_due,
    current_odo: req.body.current_odo !== undefined ? Number(req.body.current_odo) : existing.current_odo,
    notes: req.body.notes ?? existing.notes,
  };

  await execute(
    `UPDATE vehicles
     SET name = ?, brand = ?, seats = ?, vehicle_type = ?, status = ?,
         inspection_due = ?, insurance_due = ?, current_odo = ?, notes = ?
     WHERE id = ?`,
    [
      fields.name,
      fields.brand,
      fields.seats,
      fields.vehicle_type,
      fields.status,
      fields.inspection_due,
      fields.insurance_due,
      fields.current_odo,
      fields.notes,
      existing.id,
    ]
  );

  res.json({ vehicle: await queryOne('SELECT * FROM vehicles WHERE id = ?', [existing.id]) });
});

// Users & Drivers management
apiRouter.get('/users', requireAuth, requireRoles('admin', 'dispatcher'), async (_req, res) => {
  const users = await queryAll(`
    SELECT u.id, u.employee_code, u.full_name, u.email, u.phone, u.role,
           u.department_id, d.name AS department_name, u.license_class, u.is_active, u.created_at
    FROM users u
    LEFT JOIN departments d ON d.id = u.department_id
    ORDER BY u.role, u.full_name
  `);
  res.json({ users });
});

apiRouter.post('/users', requireAuth, requireRoles('admin'), async (req, res) => {
  const {
    employee_code,
    full_name,
    email = '',
    phone,
    password = '123456',
    role,
    department_id = null,
    license_class = null,
  } = req.body || {};
  if (!employee_code || !full_name || !phone || !role) {
    return res.status(400).json({ error: 'Vui lòng nhập mã nhân viên, họ tên, số điện thoại và vai trò.' });
  }
  const hash = bcrypt.hashSync(String(password), 10);
  const nowIso = formatLocalDateTime(new Date());
  try {
    const result = await execute(
      `INSERT INTO users (employee_code, full_name, email, phone, password_hash, role, department_id, license_class, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        String(employee_code).trim().toUpperCase(),
        String(full_name).trim(),
        String(email).trim(),
        String(phone).trim(),
        hash,
        role,
        department_id ? Number(department_id) : null,
        license_class ? String(license_class).trim() : null,
        nowIso,
      ]
    );
    const user = await queryOne(
      `SELECT u.id, u.employee_code, u.full_name, u.email, u.phone, u.role,
              u.department_id, d.name AS department_name, u.license_class, u.is_active, u.created_at
       FROM users u LEFT JOIN departments d ON d.id = u.department_id WHERE u.id = ?`,
      [result.lastInsertRowid]
    );
    res.status(201).json({ user });
  } catch {
    res.status(400).json({ error: 'Mã nhân viên đã tồn tại.' });
  }
});

apiRouter.patch('/users/:id', requireAuth, requireRoles('admin'), async (req, res) => {
  const existing = await queryOne('SELECT * FROM users WHERE id = ?', [req.params.id]);
  if (!existing) return res.status(404).json({ error: 'Không tìm thấy nhân sự.' });

  const fullName = req.body.full_name ?? existing.full_name;
  const phone = req.body.phone ?? existing.phone;
  const email = req.body.email ?? existing.email;
  const role = req.body.role ?? existing.role;
  const departmentId =
    req.body.department_id !== undefined
      ? req.body.department_id
        ? Number(req.body.department_id)
        : null
      : existing.department_id;
  const licenseClass = req.body.license_class !== undefined ? req.body.license_class : existing.license_class;
  const isActive = req.body.is_active !== undefined ? (req.body.is_active ? 1 : 0) : existing.is_active;
  const passwordHash = req.body.new_password ? bcrypt.hashSync(String(req.body.new_password), 10) : existing.password_hash;

  await execute(
    `UPDATE users
     SET full_name = ?, phone = ?, email = ?, role = ?, department_id = ?, license_class = ?, is_active = ?, password_hash = ?
     WHERE id = ?`,
    [fullName, phone, email, role, departmentId, licenseClass, isActive, passwordHash, existing.id]
  );

  const updated = await queryOne(
    `SELECT u.id, u.employee_code, u.full_name, u.email, u.phone, u.role,
            u.department_id, d.name AS department_name, u.license_class, u.is_active, u.created_at
     FROM users u LEFT JOIN departments d ON d.id = u.department_id WHERE u.id = ?`,
    [existing.id]
  );

  res.json({ user: updated });
});

// Notifications
apiRouter.get('/notifications', requireAuth, async (req, res) => {
  const notifications = await queryAll(
    'SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30',
    [req.user.id]
  );
  const unreadRow = await queryOne(
    'SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0',
    [req.user.id]
  );
  res.json({ notifications, unreadCount: Number(unreadRow?.cnt || 0) });
});

apiRouter.post('/notifications/read-all', requireAuth, async (req, res) => {
  await execute('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.user.id]);
  res.json({ ok: true });
});

apiRouter.patch('/notifications/:id/read', requireAuth, async (req, res) => {
  await execute('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [
    req.params.id,
    req.user.id,
  ]);
  res.json({ ok: true });
});

// Reports & Excel Export
apiRouter.get('/reports/summary', requireAuth, requireRoles('admin', 'dispatcher', 'approver'), async (_req, res) => {
  const totals = await queryOne(`
    SELECT
      COUNT(*) AS total_bookings,
      SUM(CASE WHEN status IN ('pending_dept', 'pending_dispatch') THEN 1 ELSE 0 END) AS pending_count,
      SUM(CASE WHEN status IN ('approved', 'in_progress') THEN 1 ELSE 0 END) AS active_count,
      SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_count
    FROM bookings
  `);

  const kmStats = await queryOne(`
    SELECT
      COALESCE(SUM(CASE WHEN odo_end >= odo_start THEN (odo_end - odo_start) ELSE 0 END), 0) AS total_km,
      COALESCE(SUM(toll_fee + fuel_fee + parking_fee), 0) AS total_expense
    FROM trip_logs
    WHERE driver_status = 'completed'
  `);

  const byDepartment = await queryAll(`
    SELECT d.name AS department_name,
           COUNT(b.id) AS trip_count,
           COALESCE(SUM(CASE WHEN tl.odo_end >= tl.odo_start THEN (tl.odo_end - tl.odo_start) ELSE 0 END), 0) AS total_km
    FROM departments d
    LEFT JOIN bookings b ON b.department_id = d.id AND b.status != 'cancelled' AND b.status != 'rejected'
    LEFT JOIN trip_logs tl ON tl.booking_id = b.id AND tl.driver_status = 'completed'
    GROUP BY d.id
    ORDER BY trip_count DESC
  `);

  const byVehicle = await queryAll(`
    SELECT v.id, v.plate_number, v.name, v.status, v.current_odo,
           COUNT(a.booking_id) AS trip_count,
           COALESCE(SUM(CASE WHEN tl.odo_end >= tl.odo_start THEN (tl.odo_end - tl.odo_start) ELSE 0 END), 0) AS total_km
    FROM vehicles v
    LEFT JOIN assignments a ON a.vehicle_id = v.id
    LEFT JOIN trip_logs tl ON tl.booking_id = a.booking_id AND tl.driver_status = 'completed'
    GROUP BY v.id
    ORDER BY trip_count DESC
  `);

  res.json({
    totals: {
      ...(totals || {}),
      total_km: kmStats?.total_km || 0,
      total_expense: kmStats?.total_expense || 0,
    },
    byDepartment,
    byVehicle,
  });
});

apiRouter.get('/reports/export', requireAuth, requireRoles('admin', 'dispatcher'), async (_req, res) => {
  const rows = await queryAll(`${BOOKING_SELECT} ORDER BY b.start_time DESC`);
  const statusMap = {
    pending_dept: 'Chờ trưởng phòng',
    pending_dispatch: 'Chờ điều phối',
    approved: 'Đã phân xe',
    in_progress: 'Đang chạy',
    completed: 'Hoàn thành',
    rejected: 'Từ chối',
    cancelled: 'Đã hủy',
  };

  const tripSheetData = rows.map((r) => ({
    'Mã đơn': r.code,
    'Trạng thái': statusMap[r.status] || r.status,
    'Người đặt': r.requester_name,
    'Phòng ban': r.department_name || '',
    'Giờ đi': String(r.start_time || '').replace('T', ' '),
    'Giờ về': String(r.end_time || '').replace('T', ' '),
    'Điểm đón': r.pickup_location,
    'Điểm đến': r.destination,
    'Số khách': r.passenger_count,
    'Mục đích': r.purpose,
    'Biển số xe': r.vehicle_plate || '',
    'Loại xe': r.vehicle_name || r.vehicle_type_pref,
    'Tài xế': r.driver_name || '',
    'ODO đầu': r.odo_start ?? '',
    'ODO cuối': r.odo_end ?? '',
    'Quãng đường (km)': r.odo_end != null && r.odo_start != null ? Number(r.odo_end) - Number(r.odo_start) : '',
    'Chi phí phát sinh (VNĐ)': Number(r.toll_fee || 0) + Number(r.fuel_fee || 0) + Number(r.parking_fee || 0),
    'Đánh giá': r.rating ? `${r.rating}/5` : '',
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(tripSheetData);
  XLSX.utils.book_append_sheet(wb, ws, 'Nhat_ky_dat_xe');

  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="Bao_cao_dat_xe_noi_bo.xlsx"');
  res.send(buffer);
});

apiRouter.use((err, _req, res, _next) => {
  console.error('[API ERROR]', err);
  res.status(500).json({ error: err?.message || 'Lỗi máy chủ nội bộ.' });
});
