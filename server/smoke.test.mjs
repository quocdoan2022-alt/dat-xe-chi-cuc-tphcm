import express from 'express';
import { ensureDbReady, formatLocalDateTime } from './db.js';
import { apiRouter } from './routes.js';

await ensureDbReady();

const app = express();
app.use(express.json());
app.use('/api', apiRouter);

const srv = app.listen(3099);
const base = 'http://localhost:3099/api';

async function req(urlPath, opts = {}) {
  const res = await fetch(base + urlPath, opts);
  const ct = res.headers.get('content-type') || '';
  const body = ct.includes('json') ? await res.json() : await res.arrayBuffer();
  return { status: res.status, body };
}

try {
  const login = async (id) => {
    const r = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: id, password: '123456' }),
    });
    if (r.status !== 200) throw new Error(`Login failed for ${id}: ${JSON.stringify(r)}`);
    return r.body.token;
  };

  const staffToken = await login('NV001');
  const dispToken = await login('DP001');
  const drvToken = await login('TX003');
  const adminToken = await login('AD001');

  const d = new Date();
  d.setDate(d.getDate() + 3);
  const ds = formatLocalDateTime(d).slice(0, 10);

  const pubInfo = await req('/public/info');
  if (pubInfo.status !== 200 || pubInfo.body.departments.length < 23) {
    throw new Error(`Expected 23 departments, got ${pubInfo.body?.departments?.length}`);
  }

  const created = await req('/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
    body: JSON.stringify({
      start_time: `${ds}T08:00`,
      end_time: `${ds}T11:00`,
      pickup_location: 'Cổng A',
      destination: 'Sở Nội vụ',
      passenger_count: 3,
      vehicle_type_pref: '4 chỗ',
      purpose: 'Kiểm thử luồng đặt xe',
      urgency: 'normal',
    }),
  });
  if (created.status !== 201) throw new Error(`Create failed: ${JSON.stringify(created)}`);
  const bid = created.body.booking.id;

  const avail = await req(
    `/dispatch/availability?start=${ds}T08:00&end=${ds}T11:00&excludeBookingId=${bid}`,
    { headers: { Authorization: `Bearer ${dispToken}` } }
  );
  const freeVehicle = avail.body.vehicles.find((v) => v.status !== 'maintenance' && !v.conflict);
  const freeDriver = avail.body.drivers.find((dr) => dr.employee_code === 'TX003');

  const assigned = await req(`/bookings/${bid}/assign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dispToken}` },
    body: JSON.stringify({ vehicle_id: freeVehicle.id, driver_id: freeDriver.id }),
  });
  if (assigned.status !== 200) throw new Error(`Assign failed: ${JSON.stringify(assigned)}`);

  // Verify conflict detection on overlapping request
  const overlap = await req('/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
    body: JSON.stringify({
      start_time: `${ds}T09:00`,
      end_time: `${ds}T10:30`,
      pickup_location: 'Cổng A',
      destination: 'Sở Tư pháp',
      passenger_count: 2,
      vehicle_type_pref: '4 chỗ',
      purpose: 'Kiểm thử trùng lịch',
      urgency: 'normal',
    }),
  });
  const conflictAttempt = await req(`/bookings/${overlap.body.booking.id}/assign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dispToken}` },
    body: JSON.stringify({ vehicle_id: freeVehicle.id, driver_id: freeDriver.id }),
  });
  if (conflictAttempt.status !== 409) {
    throw new Error(`Expected 409 conflict, got ${conflictAttempt.status}`);
  }

  await req(`/bookings/${overlap.body.booking.id}/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
    body: JSON.stringify({ reason: 'Kết thúc kiểm thử' }),
  });

  await req(`/bookings/${bid}/driver-status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${drvToken}` },
    body: JSON.stringify({ action: 'on_trip', odo_start: 31800 }),
  });
  const done = await req(`/bookings/${bid}/driver-status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${drvToken}` },
    body: JSON.stringify({ action: 'completed', odo_end: 31825, toll_fee: 20000 }),
  });
  if (done.body.booking.status !== 'completed') {
    throw new Error(`Expected completed, got ${done.body.booking.status}`);
  }

  const rep = await req('/reports/summary', { headers: { Authorization: `Bearer ${adminToken}` } });
  const xlsx = await req(`/reports/export?token=${adminToken}`);
  if (rep.status !== 200 || xlsx.status !== 200 || xlsx.body.byteLength < 1000) {
    throw new Error('Reports/Excel failed');
  }

  console.log('ALL_API_CHECKS_PASSED', {
    departmentsCount: pubInfo.body.departments.length,
    createdCode: created.body.booking.code,
    conflictStatus: conflictAttempt.status,
    xlsxBytes: xlsx.body.byteLength,
  });
} finally {
  srv.close();
}
