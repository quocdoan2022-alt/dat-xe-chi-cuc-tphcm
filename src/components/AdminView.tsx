import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Car,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Settings,
  Shield,
  Users,
  Wrench,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatKm, formatVND } from '../lib/format';
import type { AppSettings, Department, ReportSummary, User, UserRole, Vehicle } from '../types';
import { ROLE_LABELS } from '../types';
import { VehicleStatusBadge } from './StatusBadge';

interface AdminViewProps {
  currentUser: User;
  settings: AppSettings;
  onSettingsUpdated: (s: AppSettings) => void;
}

export const AdminView: React.FC<AdminViewProps> = ({
  currentUser,
  settings,
  onSettingsUpdated,
}) => {
  const isAdmin = currentUser.role === 'admin';
  const [tab, setTab] = useState<'reports' | 'vehicles' | 'users' | 'config'>('reports');

  const [report, setReport] = useState<ReportSummary | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);

  const [showAddVehicle, setShowAddVehicle] = useState(false);
  const [newVehicle, setNewVehicle] = useState({
    plate_number: '',
    name: '',
    brand: '',
    seats: 4,
    current_odo: 0,
    inspection_due: '2027-06-30',
    notes: '',
  });

  const [showAddUser, setShowAddUser] = useState(false);
  const [newUser, setNewUser] = useState({
    employee_code: '',
    full_name: '',
    phone: '',
    email: '',
    role: 'staff' as UserRole,
    department_id: '',
    license_class: '',
    password: '123456',
  });

  const [configForm, setConfigForm] = useState<AppSettings>(settings);
  const [newDept, setNewDept] = useState({ code: '', name: '' });
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [showAppsScript, setShowAppsScript] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const APPS_SCRIPT_CODE = `function doPost(e) {
  const data = JSON.parse(e.postData.contents);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('Nhat_ky_dat_xe') || ss.insertSheet('Nhat_ky_dat_xe');
  const headers = ['Mã đơn','Trạng thái','Người đặt','Phòng ban','SĐT','Giờ đi','Giờ về','Điểm đón','Điểm đến','Số khách','Loại xe','Mục đích','Biển số xe','Tài xế','ODO đầu','ODO cuối','Quãng đường (km)','Chi phí (VNĐ)','Đánh giá','Cập nhật lúc'];
  if (sheet.getLastRow() === 0) sheet.appendRow(headers);

  const values = sheet.getDataRange().getValues();
  (data.bookings || []).forEach(b => {
    const row = [b.code, b.status, b.requester_name, b.department_name, b.requester_phone, b.start_time, b.end_time, b.pickup_location, b.destination, b.passenger_count, b.vehicle_type_pref, b.purpose, b.vehicle_plate, b.driver_name, b.odo_start, b.odo_end, b.distance_km, b.expense_vnd, b.rating, b.updated_at];
    const idx = values.findIndex((r, i) => i > 0 && r[0] === b.code);
    if (idx > 0) sheet.getRange(idx + 1, 1, 1, row.length).setValues([row]);
    else sheet.appendRow(row);
  });

  if (data.vehicles) {
    const vSheet = ss.getSheetByName('Doi_xe') || ss.insertSheet('Doi_xe');
    vSheet.clearContents();
    vSheet.appendRow(['Biển số','Tên xe','Hãng','Số chỗ','Trạng thái','ODO hiện tại','Hạn đăng kiểm','Ghi chú']);
    data.vehicles.forEach(v => vSheet.appendRow([v.plate_number, v.name, v.brand, v.seats, v.status, v.current_odo, v.inspection_due, v.notes]));
  }
  return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
}`;

  const loadAll = async () => {
    try {
      const [rep, veh, dept] = await Promise.all([
        api.getReportSummary(),
        api.getVehicles(),
        api.getDepartments(),
      ]);
      setReport(rep);
      setVehicles(veh.vehicles);
      setDepartments(dept.departments);
      if (isAdmin || currentUser.role === 'dispatcher') {
        const usr = await api.getUsers();
        setUsers(usr.users);
      }
    } catch {
      // handled silently
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    setConfigForm(settings);
  }, [settings]);

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.createVehicle({
        ...newVehicle,
        vehicle_type: `${newVehicle.seats} chỗ`,
      });
      setShowAddVehicle(false);
      setNewVehicle({
        plate_number: '',
        name: '',
        brand: '',
        seats: 4,
        current_odo: 0,
        inspection_due: '2027-06-30',
        notes: '',
      });
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi thêm xe');
    }
  };

  const toggleVehicleMaintenance = async (v: Vehicle) => {
    const nextStatus = v.status === 'maintenance' ? 'available' : 'maintenance';
    await api.updateVehicle(v.id, { status: nextStatus });
    loadAll();
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.createUser({
        ...newUser,
        department_id: newUser.department_id ? Number(newUser.department_id) : null,
      });
      setShowAddUser(false);
      setNewUser({
        employee_code: '',
        full_name: '',
        phone: '',
        email: '',
        role: 'staff',
        department_id: '',
        license_class: '',
        password: '123456',
      });
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi thêm nhân sự');
    }
  };

  const toggleUserActive = async (u: User) => {
    await api.updateUser(u.id, { is_active: u.is_active ? 0 : 1 });
    loadAll();
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    setError('');
    try {
      const res = await api.updateSettings(configForm);
      onSettingsUpdated(res.settings);
      setMessage('Đã lưu cấu hình cơ quan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi lưu cấu hình');
    }
  };

  const addDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.createDepartment(newDept.code, newDept.name);
      setNewDept({ code: '', name: '' });
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi thêm phòng ban');
    }
  };

  const handleSyncGoogleSheets = async () => {
    setSyncingSheet(true);
    setError('');
    setMessage('');
    try {
      const res = await api.syncAllToGoogleSheets();
      setMessage(`Đã đồng bộ ${res.bookingsCount} đơn đặt xe và ${res.vehiclesCount} xe lên Google Sheet.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi đồng bộ Google Sheet');
    } finally {
      setSyncingSheet(false);
    }
  };

  const maxDeptTrips = Math.max(1, ...(report?.byDepartment.map((d) => d.trip_count) || [1]));

  return (
    <div className="space-y-4">
      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('reports')}
          className={`h-10 px-4 rounded-xl text-sm font-semibold inline-flex items-center gap-2 border cursor-pointer ${
            tab === 'reports'
              ? 'bg-[#0f4c81] text-white border-[#0f4c81]'
              : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          <BarChart3 className="w-4 h-4" /> Thống kê & Báo cáo
        </button>
        <button
          type="button"
          onClick={() => setTab('vehicles')}
          className={`h-10 px-4 rounded-xl text-sm font-semibold inline-flex items-center gap-2 border cursor-pointer ${
            tab === 'vehicles'
              ? 'bg-[#0f4c81] text-white border-[#0f4c81]'
              : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          <Car className="w-4 h-4" /> Đội xe ({vehicles.length})
        </button>
        {isAdmin && (
          <>
            <button
              type="button"
              onClick={() => setTab('users')}
              className={`h-10 px-4 rounded-xl text-sm font-semibold inline-flex items-center gap-2 border cursor-pointer ${
                tab === 'users'
                  ? 'bg-[#0f4c81] text-white border-[#0f4c81]'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <Users className="w-4 h-4" /> Nhân sự & Tài xế ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('config')}
              className={`h-10 px-4 rounded-xl text-sm font-semibold inline-flex items-center gap-2 border cursor-pointer ${
                tab === 'config'
                  ? 'bg-[#0f4c81] text-white border-[#0f4c81]'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <Settings className="w-4 h-4" /> Cấu hình duyệt
            </button>
          </>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}
      {message && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm">
          {message}
        </div>
      )}

      {/* TAB 1: REPORTS */}
      {tab === 'reports' && report && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Tổng quan Vận hành Đội xe
            </h2>
            {(isAdmin || currentUser.role === 'dispatcher') && (
              <div className="flex flex-wrap items-center gap-2">
                {settings.google_sheet_url && (
                  <a
                    href={settings.google_sheet_url}
                    target="_blank"
                    rel="noreferrer"
                    className="h-10 px-4 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold inline-flex items-center gap-2"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                    Mở Google Sheet
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                  </a>
                )}
                {settings.gsheet_webhook_url && (
                  <button
                    type="button"
                    disabled={syncingSheet}
                    onClick={handleSyncGoogleSheets}
                    className="h-10 px-4 rounded-xl bg-[#0f4c81] hover:bg-sky-900 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-4 h-4 ${syncingSheet ? 'animate-spin' : ''}`} />
                    Đồng bộ Google Sheet
                  </button>
                )}
                <a
                  href={api.getExportUrl()}
                  download
                  className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-2"
                >
                  <Download className="w-4 h-4" /> Xuất Excel (.xlsx)
                </a>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white p-4 rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500 font-medium">Tổng đơn đặt xe</div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1">
                {report.totals.total_bookings}
              </div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500 font-medium">Đang chờ duyệt / phân xe</div>
              <div className="text-2xl font-extrabold text-amber-600 mt-1">
                {report.totals.pending_count || 0}
              </div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500 font-medium">Tổng quãng đường</div>
              <div className="text-2xl font-extrabold text-[#0f4c81] mt-1">
                {formatKm(report.totals.total_km)}
              </div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500 font-medium">Chi phí phát sinh</div>
              <div className="text-2xl font-extrabold text-emerald-700 mt-1">
                {formatVND(report.totals.total_expense)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* By Department */}
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Số lượt đặt xe theo Phòng ban</h3>
              <div className="space-y-3">
                {report.byDepartment.map((d) => (
                  <div key={d.department_name} className="space-y-1">
                    <div className="flex justify-between text-xs font-medium text-slate-700">
                      <span>{d.department_name}</span>
                      <span>
                        {d.trip_count} chuyến • {formatKm(d.total_km)}
                      </span>
                    </div>
                    <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#0f4c81] rounded-full"
                        style={{ width: `${(d.trip_count / maxDeptTrips) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* By Vehicle */}
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Hiệu suất sử dụng từng Xe</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-2">Biển số</th>
                      <th className="py-2 pr-2">Xe</th>
                      <th className="py-2 pr-2">Chuyến</th>
                      <th className="py-2">ODO hiện tại</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.byVehicle.map((v) => (
                      <tr key={v.id} className="border-b border-slate-100">
                        <td className="py-2.5 pr-2 font-bold text-slate-900">{v.plate_number}</td>
                        <td className="py-2.5 pr-2 text-slate-600">{v.name}</td>
                        <td className="py-2.5 pr-2 font-semibold">{v.trip_count}</td>
                        <td className="py-2.5">{formatKm(v.current_odo)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: VEHICLES */}
      {tab === 'vehicles' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">Danh mục Đội xe</h2>
            <button
              type="button"
              onClick={() => setShowAddVehicle(!showAddVehicle)}
              className="h-10 px-4 rounded-xl bg-[#0f4c81] text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Thêm xe mới
            </button>
          </div>

          {showAddVehicle && (
            <form
              onSubmit={handleAddVehicle}
              className="bg-white p-4 rounded-2xl border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3"
            >
              <input
                type="text"
                placeholder="Biển số (VD: 80A-888.99)"
                value={newVehicle.plate_number}
                onChange={(e) => setNewVehicle({ ...newVehicle, plate_number: e.target.value })}
                className="h-10 px-3 rounded-xl border border-slate-300 text-sm"
                required
              />
              <input
                type="text"
                placeholder="Tên xe (VD: Toyota Innova)"
                value={newVehicle.name}
                onChange={(e) => setNewVehicle({ ...newVehicle, name: e.target.value })}
                className="h-10 px-3 rounded-xl border border-slate-300 text-sm"
                required
              />
              <input
                type="text"
                placeholder="Hãng (VD: Toyota)"
                value={newVehicle.brand}
                onChange={(e) => setNewVehicle({ ...newVehicle, brand: e.target.value })}
                className="h-10 px-3 rounded-xl border border-slate-300 text-sm"
                required
              />
              <input
                type="number"
                placeholder="Số chỗ"
                value={newVehicle.seats}
                onChange={(e) => setNewVehicle({ ...newVehicle, seats: Number(e.target.value) })}
                className="h-10 px-3 rounded-xl border border-slate-300 text-sm"
                required
              />
              <input
                type="number"
                placeholder="ODO hiện tại"
                value={newVehicle.current_odo}
                onChange={(e) =>
                  setNewVehicle({ ...newVehicle, current_odo: Number(e.target.value) })
                }
                className="h-10 px-3 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="text"
                placeholder="Ghi chú"
                value={newVehicle.notes}
                onChange={(e) => setNewVehicle({ ...newVehicle, notes: e.target.value })}
                className="h-10 px-3 rounded-xl border border-slate-300 text-sm"
              />
              <div className="sm:col-span-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddVehicle(false)}
                  className="h-10 px-4 rounded-xl border border-slate-300 text-sm cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="h-10 px-5 rounded-xl bg-[#0f4c81] text-white text-sm font-semibold cursor-pointer"
                >
                  Lưu xe
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {vehicles.map((v) => (
              <div
                key={v.id}
                className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-base font-extrabold text-slate-900">{v.plate_number}</span>
                    <VehicleStatusBadge status={v.status} />
                  </div>
                  <div className="text-sm font-medium text-slate-700 mt-1">
                    {v.name} ({v.seats} chỗ)
                  </div>
                  <div className="text-xs text-slate-500 mt-2 space-y-1">
                    <div>ODO: {formatKm(v.current_odo)}</div>
                    {v.inspection_due && <div>Hạn đăng kiểm: {v.inspection_due}</div>}
                    {v.notes && <div className="italic">{v.notes}</div>}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => toggleVehicleMaintenance(v)}
                  className="h-9 px-3 rounded-xl border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  {v.status === 'maintenance' ? 'Đưa xe vào hoạt động' : 'Chuyển Bảo dưỡng'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: USERS */}
      {tab === 'users' && isAdmin && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Quản lý Cán bộ & Tài xế
            </h2>
            <button
              type="button"
              onClick={() => setShowAddUser(!showAddUser)}
              className="h-10 px-4 rounded-xl bg-[#0f4c81] text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Thêm tài khoản
            </button>
          </div>

          {showAddUser && (
            <form
              onSubmit={handleAddUser}
              className="bg-white p-4 rounded-2xl border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3"
            >
              <input
                type="text"
                placeholder="Mã NV (VD: NV010)"
                value={newUser.employee_code}
                onChange={(e) => setNewUser({ ...newUser, employee_code: e.target.value })}
                className="h-10 px-3 rounded-xl border border-slate-300 text-sm"
                required
              />
              <input
                type="text"
                placeholder="Họ và tên"
                value={newUser.full_name}
                onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })}
                className="h-10 px-3 rounded-xl border border-slate-300 text-sm"
                required
              />
              <input
                type="text"
                placeholder="Số điện thoại"
                value={newUser.phone}
                onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })}
                className="h-10 px-3 rounded-xl border border-slate-300 text-sm"
                required
              />
              <select
                value={newUser.role}
                onChange={(e) => setNewUser({ ...newUser, role: e.target.value as UserRole })}
                className="h-10 px-3 rounded-xl border border-slate-300 text-sm"
              >
                <option value="staff">Cán bộ đặt xe</option>
                <option value="approver">Trưởng phòng</option>
                <option value="dispatcher">Điều phối viên</option>
                <option value="driver">Tài xế</option>
                <option value="admin">Quản trị viên</option>
              </select>
              <select
                value={newUser.department_id}
                onChange={(e) => setNewUser({ ...newUser, department_id: e.target.value })}
                className="h-10 px-3 rounded-xl border border-slate-300 text-sm"
              >
                <option value="">-- Chọn phòng ban --</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Hạng bằng lái (nếu là tài xế)"
                value={newUser.license_class}
                onChange={(e) => setNewUser({ ...newUser, license_class: e.target.value })}
                className="h-10 px-3 rounded-xl border border-slate-300 text-sm"
              />
              <div className="sm:col-span-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddUser(false)}
                  className="h-10 px-4 rounded-xl border border-slate-300 text-sm cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="h-10 px-5 rounded-xl bg-[#0f4c81] text-white text-sm font-semibold cursor-pointer"
                >
                  Tạo tài khoản (MK: 123456)
                </button>
              </div>
            </form>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <th className="p-3">Mã NV</th>
                  <th className="p-3">Họ tên</th>
                  <th className="p-3">Vai trò</th>
                  <th className="p-3">Phòng ban</th>
                  <th className="p-3">SĐT</th>
                  <th className="p-3">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-b border-slate-100">
                    <td className="p-3 font-bold text-slate-900">{u.employee_code}</td>
                    <td className="p-3">
                      <div className="font-medium text-slate-900">{u.full_name}</div>
                      {u.license_class && (
                        <div className="text-xs text-slate-500">{u.license_class}</div>
                      )}
                    </td>
                    <td className="p-3 text-xs font-semibold">{ROLE_LABELS[u.role]}</td>
                    <td className="p-3 text-xs text-slate-600">{u.department_name || '—'}</td>
                    <td className="p-3 text-xs">{u.phone}</td>
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => toggleUserActive(u)}
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                          u.is_active
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {u.is_active ? 'Đang hoạt động' : 'Đã khóa'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: CONFIG */}
      {tab === 'config' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form
            onSubmit={saveSettings}
            className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#0f4c81]" /> Cấu hình Quy trình Phê duyệt
            </h3>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tên Cơ quan hiển thị
              </label>
              <input
                type="text"
                value={configForm.agency_name}
                onChange={(e) => setConfigForm({ ...configForm, agency_name: e.target.value })}
                className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Điểm đón mặc định tại cơ quan
              </label>
              <input
                type="text"
                value={configForm.default_pickup}
                onChange={(e) => setConfigForm({ ...configForm, default_pickup: e.target.value })}
                className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Chế độ phê duyệt đơn đặt xe
              </label>
              <div className="space-y-2">
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 cursor-pointer">
                  <input
                    type="radio"
                    name="approval_mode"
                    checked={configForm.approval_mode === '1_step'}
                    onChange={() => setConfigForm({ ...configForm, approval_mode: '1_step' })}
                    className="mt-1"
                  />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      Duyệt 1 cấp (Nhanh gọn)
                    </div>
                    <div className="text-xs text-slate-500">
                      Cán bộ gửi đơn → Điều phối viên/Văn phòng duyệt & phân xe trực tiếp.
                    </div>
                  </div>
                </label>
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 cursor-pointer">
                  <input
                    type="radio"
                    name="approval_mode"
                    checked={configForm.approval_mode === '2_step'}
                    onChange={() => setConfigForm({ ...configForm, approval_mode: '2_step' })}
                    className="mt-1"
                  />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      Duyệt 2 cấp (Chặt chẽ)
                    </div>
                    <div className="text-xs text-slate-500">
                      Cán bộ gửi đơn → Trưởng phòng duyệt cấp 1 → Điều phối viên phân xe.
                    </div>
                  </div>
                </label>
              </div>
            </div>
            <button
              type="submit"
              className="h-11 px-5 rounded-xl bg-[#0f4c81] text-white text-sm font-semibold cursor-pointer"
            >
              Lưu cấu hình
            </button>

            {/* Google Sheets Integration Box */}
            <div className="pt-5 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Kết nối Google Sheets
                </h4>
                {configForm.google_sheet_url && (
                  <a
                    href={configForm.google_sheet_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-semibold text-sky-700 hover:underline inline-flex items-center gap-1"
                  >
                    Mở bảng tính <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Link Google Sheet của cơ quan
                </label>
                <input
                  type="url"
                  value={configForm.google_sheet_url || ''}
                  onChange={(e) => setConfigForm({ ...configForm, google_sheet_url: e.target.value })}
                  placeholder="https://docs.google.com/spreadsheets/d/.../edit"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Google Apps Script Webhook URL (Tự động đồng bộ thời gian thực)
                </label>
                <input
                  type="url"
                  value={configForm.gsheet_webhook_url || ''}
                  onChange={(e) => setConfigForm({ ...configForm, gsheet_webhook_url: e.target.value })}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={syncingSheet || !configForm.gsheet_webhook_url}
                  onClick={handleSyncGoogleSheets}
                  className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingSheet ? 'animate-spin' : ''}`} />
                  Đồng bộ ngay toàn bộ dữ liệu
                </button>
                <button
                  type="button"
                  onClick={() => setShowAppsScript(!showAppsScript)}
                  className="h-9 px-3.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  {showAppsScript ? 'Ẩn hướng dẫn Apps Script' : 'Xem mã Apps Script gắn vào Sheet'}
                </button>
              </div>

              {showAppsScript && (
                <div className="p-3 rounded-xl bg-slate-900 text-slate-100 text-[11px] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sky-300 font-semibold">
                      Trong Google Sheet → Tiện ích mở rộng → Apps Script → Dán & Triển khai (Web App):
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(APPS_SCRIPT_CODE);
                        setMessage('Đã sao chép mã Apps Script.');
                      }}
                      className="px-2 py-1 rounded bg-white/15 hover:bg-white/25 text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" /> Copy
                    </button>
                  </div>
                  <pre className="overflow-x-auto whitespace-pre-wrap leading-relaxed">
                    {APPS_SCRIPT_CODE}
                  </pre>
                </div>
              )}
            </div>
          </form>

          {/* Departments */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Danh mục Phòng ban</h3>
            <form onSubmit={addDepartment} className="flex gap-2">
              <input
                type="text"
                placeholder="Mã (VD: KHTC)"
                value={newDept.code}
                onChange={(e) => setNewDept({ ...newDept, code: e.target.value })}
                className="w-28 h-10 px-3 rounded-xl border border-slate-300 text-sm"
                required
              />
              <input
                type="text"
                placeholder="Tên phòng ban"
                value={newDept.name}
                onChange={(e) => setNewDept({ ...newDept, name: e.target.value })}
                className="flex-1 h-10 px-3 rounded-xl border border-slate-300 text-sm"
                required
              />
              <button
                type="submit"
                className="h-10 px-4 rounded-xl bg-[#0f4c81] text-white text-sm font-semibold cursor-pointer"
              >
                Thêm
              </button>
            </form>
            <div className="divide-y divide-slate-100">
              {departments.map((d) => (
                <div key={d.id} className="py-2.5 flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-800">{d.name}</span>
                  <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-bold">
                    {d.code}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
