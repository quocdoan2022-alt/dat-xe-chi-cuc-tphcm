import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@libsql/client';
import bcrypt from 'bcryptjs';

const TURSO_URL = process.env.TURSO_DATABASE_URL?.trim();
const TURSO_TOKEN = process.env.TURSO_AUTH_TOKEN?.trim();

function createDbClient() {
  if (TURSO_URL) {
    return createClient({
      url: TURSO_URL,
      authToken: TURSO_TOKEN || undefined,
    });
  }

  if (process.env.VERCEL) {
    throw new Error(
      'Chưa cấu hình biến môi trường TURSO_DATABASE_URL trên Vercel. Vui lòng kết nối Turso Database trong Environment Variables.'
    );
  }

  const dataDir = path.resolve(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const dbPath = path.join(dataDir, 'fleet.db').replace(/\\/g, '/');
  return createClient({ url: `file:${dbPath}` });
}

export const dbClient = createDbClient();

export async function queryAll(sql, args = []) {
  const res = await dbClient.execute({ sql, args });
  return res.rows.map((r) => ({ ...r }));
}

export async function queryOne(sql, args = []) {
  const res = await dbClient.execute({ sql, args });
  return res.rows[0] ? { ...res.rows[0] } : null;
}

export async function execute(sql, args = []) {
  const res = await dbClient.execute({ sql, args });
  return {
    lastInsertRowid: res.lastInsertRowid != null ? Number(res.lastInsertRowid) : 0,
    rowsAffected: res.rowsAffected ?? 0,
  };
}

export async function executeBatch(statements) {
  await dbClient.batch(statements, 'write');
}

export function formatLocalDateTime(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatLocalDate(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const AGENCY_DEPARTMENTS = [
  ['VPCC', 'Lãnh đạo Chi Cục'],
  ['HCTH', 'Phòng Hành chính Tổng hợp'],
  ['KTCN', 'Phòng Kiểm tra Chuyên ngành'],
  ['QLCN', 'Phòng Quản lý Chăn nuôi'],
  ['QLDB', 'Phòng Quản lý Dịch bệnh'],
  ['TYCD', 'Phòng Thú y Cộng đồng'],
  ['TRAM_KV1', 'Trạm Chăn nuôi và Thú y Khu vực 1'],
  ['TRAM_KV2', 'Trạm Chăn nuôi và Thú y Khu vực 2'],
  ['TRAM_KV3', 'Trạm Chăn nuôi và Thú y Khu vực 3'],
  ['TRAM_KV4', 'Trạm Chăn nuôi và Thú y Khu vực 4'],
  ['TRAM_KV5', 'Trạm Chăn nuôi và Thú y Khu vực 5'],
  ['TRAM_KV6', 'Trạm Chăn nuôi và Thú y Khu vực 6'],
  ['TRAM_KV7', 'Trạm Chăn nuôi và Thú y Khu vực 7'],
  ['TRAM_KV8', 'Trạm Chăn nuôi và Thú y Khu vực 8'],
  ['TRAM_KV9', 'Trạm Chăn nuôi và Thú y Khu vực 9'],
  ['KD_ANLAC', 'TRẠM KIỂM DỊCH ĐỘNG VẬT AN LẠC'],
  ['KD_HOCMON', 'TRẠM KIỂM DỊCH ĐỘNG VẬT HÓC MÔN'],
  ['KD_THUDUC', 'TRẠM KIỂM DỊCH ĐỘNG VẬT THỦ ĐỨC'],
  ['KD_BACTANUYEN', 'TRẠM KIỂM DỊCH ĐỘNG VẬT BẮC TÂN UYÊN'],
  ['KD_CHAUDUC', 'TRẠM KIỂM DỊCH ĐỘNG VẬT CHÂU ĐỨC'],
  ['KD_BINHCHAU', 'TRẠM KIỂM DỊCH ĐỘNG VẬT BÌNH CHÂU'],
  ['KD_PHUMY', 'TRẠM KIỂM DỊCH ĐỘNG VẬT PHÚ MỸ'],
  ['TT_CDXN', 'TRUNG TÂM CHẨN ĐOÁN XÉT NGHIỆM'],
];

async function syncAgencyDepartments() {
  for (const [code, name] of AGENCY_DEPARTMENTS) {
    await execute('INSERT OR IGNORE INTO departments (code, name) VALUES (?, ?)', [code, name]);
  }
  await execute("UPDATE departments SET name = 'Lãnh đạo Chi Cục' WHERE code = 'VPCC'");

  const legacyMapping = {
    VP: 'VPCC',
    KHTC: 'HCTH',
    CNTT: 'QLCN',
    TTPC: 'KTCN',
  };
  for (const [oldCode, newCode] of Object.entries(legacyMapping)) {
    const oldDept = await queryOne('SELECT id FROM departments WHERE code = ?', [oldCode]);
    const newDept = await queryOne('SELECT id FROM departments WHERE code = ?', [newCode]);
    if (oldDept && newDept) {
      await execute('UPDATE users SET department_id = ? WHERE department_id = ?', [newDept.id, oldDept.id]);
      await execute('UPDATE bookings SET department_id = ? WHERE department_id = ?', [newDept.id, oldDept.id]);
      await execute('DELETE FROM departments WHERE id = ?', [oldDept.id]);
    }
  }

  const currentAgency = await queryOne("SELECT value FROM settings WHERE key = 'agency_name'");
  if (
    currentAgency?.value === 'Cơ quan Hành chính Nội bộ' ||
    currentAgency?.value === 'Chi cục Chăn nuôi và Thú y'
  ) {
    await execute("UPDATE settings SET value = 'Chi Cục Chăn Nuôi và Thú y TPHCM' WHERE key = 'agency_name'");
  }
}

let initPromise = null;

export function ensureDbReady() {
  if (!initPromise) {
    initPromise = initDatabase().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export async function initDatabase() {
  if (!TURSO_URL) {
    await dbClient.execute('PRAGMA journal_mode = WAL;');
  }
  await dbClient.execute('PRAGMA foreign_keys = ON;');

  await dbClient.executeMultiple(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_code TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      email TEXT,
      phone TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('staff', 'approver', 'dispatcher', 'driver', 'admin')),
      department_id INTEGER REFERENCES departments(id),
      license_class TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS vehicles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plate_number TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      brand TEXT NOT NULL,
      seats INTEGER NOT NULL,
      vehicle_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'in_use', 'maintenance')),
      inspection_due TEXT,
      insurance_due TEXT,
      current_odo INTEGER NOT NULL DEFAULT 0,
      notes TEXT
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      requester_id INTEGER REFERENCES users(id),
      guest_name TEXT,
      guest_phone TEXT,
      department_id INTEGER REFERENCES departments(id),
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      pickup_location TEXT NOT NULL,
      destination TEXT NOT NULL,
      passenger_count INTEGER NOT NULL DEFAULT 1,
      vehicle_type_pref TEXT NOT NULL DEFAULT '4 chỗ',
      purpose TEXT NOT NULL,
      urgency TEXT NOT NULL DEFAULT 'normal' CHECK (urgency IN ('normal', 'urgent')),
      status TEXT NOT NULL CHECK (status IN ('pending_dept', 'pending_dispatch', 'approved', 'in_progress', 'completed', 'rejected', 'cancelled')),
      dept_approver_id INTEGER REFERENCES users(id),
      dept_approved_at TEXT,
      dispatcher_id INTEGER REFERENCES users(id),
      dispatched_at TEXT,
      rejection_reason TEXT,
      cancel_reason TEXT,
      shared_with_booking_id INTEGER REFERENCES bookings(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER UNIQUE NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
      vehicle_id INTEGER NOT NULL REFERENCES vehicles(id),
      driver_id INTEGER NOT NULL REFERENCES users(id),
      assigned_by INTEGER NOT NULL REFERENCES users(id),
      assigned_at TEXT NOT NULL,
      driver_accepted_at TEXT
    );

    CREATE TABLE IF NOT EXISTS trip_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER UNIQUE NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
      driver_status TEXT NOT NULL DEFAULT 'assigned' CHECK (driver_status IN ('assigned', 'arriving', 'on_trip', 'completed')),
      odo_start INTEGER,
      odo_end INTEGER,
      actual_start TEXT,
      actual_end TEXT,
      toll_fee INTEGER NOT NULL DEFAULT 0,
      fuel_fee INTEGER NOT NULL DEFAULT 0,
      parking_fee INTEGER NOT NULL DEFAULT 0,
      notes TEXT,
      rating INTEGER,
      rating_comment TEXT
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'info',
      booking_id INTEGER REFERENCES bookings(id) ON DELETE CASCADE,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);

  // Safe migration for existing local databases created before guest_name/guest_phone
  const bookingCols = await queryAll('PRAGMA table_info(bookings)');
  const hasGuestName = bookingCols.some((c) => c.name === 'guest_name');
  if (!hasGuestName) {
    await dbClient.execute('PRAGMA foreign_keys = OFF;');
    await dbClient.executeMultiple(`
      CREATE TABLE bookings_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT UNIQUE NOT NULL,
        requester_id INTEGER REFERENCES users(id),
        guest_name TEXT,
        guest_phone TEXT,
        department_id INTEGER REFERENCES departments(id),
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        pickup_location TEXT NOT NULL,
        destination TEXT NOT NULL,
        passenger_count INTEGER NOT NULL DEFAULT 1,
        vehicle_type_pref TEXT NOT NULL DEFAULT '4 chỗ',
        purpose TEXT NOT NULL,
        urgency TEXT NOT NULL DEFAULT 'normal' CHECK (urgency IN ('normal', 'urgent')),
        status TEXT NOT NULL CHECK (status IN ('pending_dept', 'pending_dispatch', 'approved', 'in_progress', 'completed', 'rejected', 'cancelled')),
        dept_approver_id INTEGER REFERENCES users(id),
        dept_approved_at TEXT,
        dispatcher_id INTEGER REFERENCES users(id),
        dispatched_at TEXT,
        rejection_reason TEXT,
        cancel_reason TEXT,
        shared_with_booking_id INTEGER REFERENCES bookings(id),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO bookings_new (
        id, code, requester_id, department_id, start_time, end_time,
        pickup_location, destination, passenger_count, vehicle_type_pref,
        purpose, urgency, status, dept_approver_id, dept_approved_at,
        dispatcher_id, dispatched_at, rejection_reason, cancel_reason,
        shared_with_booking_id, created_at, updated_at
      )
      SELECT
        id, code, requester_id, department_id, start_time, end_time,
        pickup_location, destination, passenger_count, vehicle_type_pref,
        purpose, urgency, status, dept_approver_id, dept_approved_at,
        dispatcher_id, dispatched_at, rejection_reason, cancel_reason,
        shared_with_booking_id, created_at, updated_at
      FROM bookings;
      DROP TABLE bookings;
      ALTER TABLE bookings_new RENAME TO bookings;
    `);
    await dbClient.execute('PRAGMA foreign_keys = ON;');
  }

  await execute('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', [
    'google_sheet_url',
    'https://docs.google.com/spreadsheets/d/1Nw8HNydUp6RZqKHy4ijZJ0B2Z-sow65qZi28dDd21To/edit',
  ]);
  await execute('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', [
    'gsheet_webhook_url',
    '',
  ]);

  const countRow = await queryOne('SELECT COUNT(*) AS cnt FROM users');
  if (!countRow || Number(countRow.cnt) === 0) {
    await seedInitialData();
  } else {
    await syncAgencyDepartments();
  }
}

async function seedInitialData() {
  const now = new Date();
  const nowIso = formatLocalDateTime(now);
  const todayStr = formatLocalDate(now);

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = formatLocalDate(yesterday);

  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = formatLocalDate(tomorrow);

  // Default settings
  await execute('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', [
    'agency_name',
    'Chi Cục Chăn Nuôi và Thú y TPHCM',
  ]);
  await execute('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', [
    'approval_mode',
    '1_step',
  ]);
  await execute('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', [
    'default_pickup',
    'Trụ sở chính Cơ quan (Cổng A)',
  ]);

  // Departments (23 Phòng / Trạm / Trung tâm)
  const deptIds = {};
  for (const [code, name] of AGENCY_DEPARTMENTS) {
    const r = await execute('INSERT INTO departments (code, name) VALUES (?, ?)', [code, name]);
    deptIds[code] = r.lastInsertRowid;
  }
  const vpId = deptIds.VPCC;
  const hcthId = deptIds.HCTH;
  const qlcnId = deptIds.QLCN;
  const ktcnId = deptIds.KTCN;

  // Users (password: 123456)
  const passwordHash = bcrypt.hashSync('123456', 10);
  const insertUserSql = `
    INSERT INTO users (employee_code, full_name, email, phone, password_hash, role, department_id, license_class, is_active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `;

  const staff1Id = (
    await execute(insertUserSql, [
      'NV001',
      'Nguyễn Minh Tuấn',
      'tuan.nm@coquan.gov.vn',
      '0912345001',
      passwordHash,
      'staff',
      hcthId,
      null,
      nowIso,
    ])
  ).lastInsertRowid;
  const staff2Id = (
    await execute(insertUserSql, [
      'NV002',
      'Trần Thị Lan Anh',
      'lananh.tt@coquan.gov.vn',
      '0912345002',
      passwordHash,
      'staff',
      qlcnId,
      null,
      nowIso,
    ])
  ).lastInsertRowid;
  const approverId = (
    await execute(insertUserSql, [
      'TP001',
      'Lê Hoàng Nam',
      'nam.lh@coquan.gov.vn',
      '0912345003',
      passwordHash,
      'approver',
      hcthId,
      null,
      nowIso,
    ])
  ).lastInsertRowid;
  const dispatcherId = (
    await execute(insertUserSql, [
      'DP001',
      'Phạm Thu Hà',
      'ha.pt@coquan.gov.vn',
      '0912345004',
      passwordHash,
      'dispatcher',
      vpId,
      null,
      nowIso,
    ])
  ).lastInsertRowid;
  const driver1Id = (
    await execute(insertUserSql, [
      'TX001',
      'Vũ Văn Hùng',
      'hung.vv@coquan.gov.vn',
      '0988111222',
      passwordHash,
      'driver',
      vpId,
      'Hạng D',
      nowIso,
    ])
  ).lastInsertRowid;
  const driver2Id = (
    await execute(insertUserSql, [
      'TX002',
      'Đỗ Quang Thắng',
      'thang.dq@coquan.gov.vn',
      '0988333444',
      passwordHash,
      'driver',
      vpId,
      'Hạng B2',
      nowIso,
    ])
  ).lastInsertRowid;
  const driver3Id = (
    await execute(insertUserSql, [
      'TX003',
      'Ngô Minh Đức',
      'duc.nm@coquan.gov.vn',
      '0988555666',
      passwordHash,
      'driver',
      vpId,
      'Hạng D',
      nowIso,
    ])
  ).lastInsertRowid;
  await execute(insertUserSql, [
    'AD001',
    'Nguyễn Quốc Bảo',
    'bao.nq@coquan.gov.vn',
    '0909000999',
    passwordHash,
    'admin',
    vpId,
    null,
    nowIso,
  ]);

  // Vehicles
  const insertVehicleSql = `
    INSERT INTO vehicles (plate_number, name, brand, seats, vehicle_type, status, inspection_due, insurance_due, current_odo, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;
  const v1 = (
    await execute(insertVehicleSql, [
      '80A-123.45',
      'Toyota Camry 2.5Q',
      'Toyota',
      4,
      '4 chỗ',
      'available',
      '2027-03-15',
      '2027-02-01',
      42150,
      'Xe phục vụ lãnh đạo & công tác nội thành',
    ])
  ).lastInsertRowid;
  const v2 = (
    await execute(insertVehicleSql, [
      '80A-234.56',
      'Toyota Fortuner',
      'Toyota',
      7,
      '7 chỗ',
      'in_use',
      '2027-05-20',
      '2027-04-10',
      68420,
      'Xe 2 cầu đi công tác tỉnh',
    ])
  ).lastInsertRowid;
  await execute(insertVehicleSql, [
    '80A-345.67',
    'Kia Carnival',
    'Kia',
    7,
    '7 chỗ',
    'available',
    '2027-01-12',
    '2027-01-12',
    31800,
    'Xe rộng rãi đón đoàn khách',
  ]);
  const v4 = (
    await execute(insertVehicleSql, [
      '80B-456.78',
      'Ford Transit',
      'Ford',
      16,
      '16 chỗ',
      'available',
      '2027-06-30',
      '2027-06-30',
      95100,
      'Xe chở đoàn công tác đông người',
    ])
  ).lastInsertRowid;
  await execute(insertVehicleSql, [
    '80A-567.89',
    'VinFast VF8',
    'VinFast',
    5,
    '4 chỗ',
    'maintenance',
    '2027-08-15',
    '2027-08-15',
    19300,
    'Đang bảo dưỡng định kỳ 20.000 km tại xưởng',
  ]);

  // Sample Bookings
  const insertBookingSql = `
    INSERT INTO bookings (
      code, requester_id, department_id, start_time, end_time,
      pickup_location, destination, passenger_count, vehicle_type_pref,
      purpose, urgency, status, dept_approver_id, dept_approved_at,
      dispatcher_id, dispatched_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;
  const insertAssignSql = `
    INSERT INTO assignments (booking_id, vehicle_id, driver_id, assigned_by, assigned_at, driver_accepted_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `;
  const insertTripLogSql = `
    INSERT INTO trip_logs (booking_id, driver_status, odo_start, odo_end, actual_start, actual_end, toll_fee, fuel_fee, parking_fee, notes, rating, rating_comment)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  const b1 = (
    await execute(insertBookingSql, [
      'DX-2601',
      staff1Id,
      hcthId,
      `${yesterdayStr}T08:00`,
      `${yesterdayStr}T11:30`,
      'Trụ sở chính Cơ quan (Cổng A)',
      'Sở Nông nghiệp và Môi trường TPHCM',
      3,
      '4 chỗ',
      'Họp giao ban công tác tuần',
      'normal',
      'completed',
      approverId,
      `${yesterdayStr}T07:20`,
      dispatcherId,
      `${yesterdayStr}T07:30`,
      `${yesterdayStr}T07:10`,
      `${yesterdayStr}T11:40`,
    ])
  ).lastInsertRowid;
  await execute(insertAssignSql, [b1, v1, driver2Id, dispatcherId, `${yesterdayStr}T07:30`, `${yesterdayStr}T07:35`]);
  await execute(insertTripLogSql, [
    b1,
    'completed',
    42112,
    42150,
    `${yesterdayStr}T08:02`,
    `${yesterdayStr}T11:25`,
    0,
    0,
    30000,
    'Chuyến đi đúng giờ, an toàn',
    5,
    'Tài xế nhiệt tình, xe sạch sẽ',
  ]);

  const b2 = (
    await execute(insertBookingSql, [
      'DX-2602',
      staff2Id,
      qlcnId,
      `${todayStr}T08:30`,
      `${todayStr}T12:00`,
      'Trụ sở chính Cơ quan (Cổng A)',
      'Trạm Kiểm dịch Động vật An Lạc',
      4,
      '7 chỗ',
      'Kiểm tra công tác kiểm dịch động vật định kỳ',
      'urgent',
      'in_progress',
      null,
      null,
      dispatcherId,
      `${todayStr}T07:45`,
      `${yesterdayStr}T16:30`,
      `${todayStr}T08:35`,
    ])
  ).lastInsertRowid;
  await execute(insertAssignSql, [b2, v2, driver1Id, dispatcherId, `${todayStr}T07:45`, `${todayStr}T07:50`]);
  await execute(insertTripLogSql, [
    b2,
    'on_trip',
    68420,
    null,
    `${todayStr}T08:32`,
    null,
    35000,
    0,
    0,
    'Đã đón đủ 4 cán bộ tại cổng A',
    null,
    null,
  ]);

  const b3 = (
    await execute(insertBookingSql, [
      'DX-2603',
      staff1Id,
      hcthId,
      `${todayStr}T13:30`,
      `${todayStr}T17:00`,
      'Trụ sở chính Cơ quan (Cổng A)',
      'Kho bạc Nhà nước TPHCM',
      2,
      '4 chỗ',
      'Làm việc đối chiếu chứng từ quyết toán',
      'normal',
      'approved',
      null,
      null,
      dispatcherId,
      `${todayStr}T09:15`,
      `${todayStr}T08:40`,
      `${todayStr}T09:15`,
    ])
  ).lastInsertRowid;
  await execute(insertAssignSql, [b3, v1, driver2Id, dispatcherId, `${todayStr}T09:15`, `${todayStr}T09:20`]);
  await execute(insertTripLogSql, [b3, 'assigned', null, null, null, null, 0, 0, 0, null, null, null]);

  const b4 = (
    await execute(insertBookingSql, [
      'DX-2604',
      staff2Id,
      ktcnId,
      `${todayStr}T14:00`,
      `${todayStr}T18:00`,
      'Trụ sở chính Cơ quan (Cổng A)',
      'Trạm Chăn nuôi và Thú y Khu vực 3',
      11,
      '16 chỗ',
      'Đoàn kiểm tra liên ngành vệ sinh thú y',
      'normal',
      'approved',
      null,
      null,
      dispatcherId,
      `${todayStr}T09:30`,
      `${todayStr}T09:00`,
      `${todayStr}T09:30`,
    ])
  ).lastInsertRowid;
  await execute(insertAssignSql, [b4, v4, driver3Id, dispatcherId, `${todayStr}T09:30`, null]);
  await execute(insertTripLogSql, [b4, 'assigned', null, null, null, null, 0, 0, 0, null, null, null]);

  const b5 = (
    await execute(insertBookingSql, [
      'DX-2605',
      staff1Id,
      hcthId,
      `${tomorrowStr}T08:00`,
      `${tomorrowStr}T11:30`,
      'Trụ sở chính Cơ quan (Cổng A)',
      'Trạm Kiểm dịch Động vật Hóc Môn',
      5,
      '7 chỗ',
      'Kiểm tra hồ sơ kiểm dịch đầu vào',
      'urgent',
      'pending_dispatch',
      approverId,
      nowIso,
      null,
      null,
      nowIso,
      nowIso,
    ])
  ).lastInsertRowid;

  await execute(insertBookingSql, [
    'DX-2606',
    staff2Id,
    qlcnId,
    `${tomorrowStr}T14:00`,
    `${tomorrowStr}T16:30`,
    'Trụ sở chính Cơ quan (Cổng A)',
    'Trung tâm Chẩn đoán Xét nghiệm',
    3,
    '4 chỗ',
    'Chuyển mẫu xét nghiệm và họp chuyên môn',
    'normal',
    'pending_dispatch',
    null,
    null,
    null,
    null,
    nowIso,
    nowIso,
  ]);

  const insertNotifSql = `
    INSERT INTO notifications (user_id, title, message, type, booking_id, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, 0, ?)
  `;
  await execute(insertNotifSql, [
    dispatcherId,
    'Yêu cầu đặt xe mới',
    'Nguyễn Minh Tuấn vừa gửi yêu cầu DX-2605 đi Trạm Kiểm dịch Động vật Hóc Môn.',
    'warning',
    b5,
    nowIso,
  ]);
  await execute(insertNotifSql, [
    driver3Id,
    'Chuyến xe mới được phân công',
    'Bạn được phân công lái xe 80B-456.78 cho chuyến DX-2604 lúc 14:00 hôm nay.',
    'info',
    b4,
    nowIso,
  ]);
  await execute(insertNotifSql, [
    staff1Id,
    'Đơn đặt xe đã được duyệt',
    'Đơn DX-2603 đã được phân xe 80A-123.45 (Tài xế Đỗ Quang Thắng).',
    'success',
    b3,
    nowIso,
  ]);
}
