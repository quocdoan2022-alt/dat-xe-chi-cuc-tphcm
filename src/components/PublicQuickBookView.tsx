import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  LogIn,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  Send,
  Star,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTime, getTodayDateStr, getTomorrowDateStr } from '../lib/format';
import type { Booking, Department } from '../types';
import { StatusBadge } from './StatusBadge';

interface PublicQuickBookViewProps {
  onOpenLogin: () => void;
}

const PROFILE_STORAGE_KEY = 'coquan_guest_profile';
const CODES_STORAGE_KEY = 'coquan_guest_booking_codes';

export const PublicQuickBookView: React.FC<PublicQuickBookViewProps> = ({ onOpenLogin }) => {
  const today = getTodayDateStr();
  const tomorrow = getTomorrowDateStr();

  const [activeTab, setActiveTab] = useState<'book' | 'track'>('book');
  const [agencyName, setAgencyName] = useState('Chi Cục Chăn Nuôi và Thú y TPHCM');
  const [approvalMode, setApprovalMode] = useState<'1_step' | '2_step'>('1_step');
  const [departments, setDepartments] = useState<Department[]>([]);

  // Form fields
  const [departmentId, setDepartmentId] = useState<string>('');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [startTime, setStartTime] = useState(`${tomorrow}T08:00`);
  const [endTime, setEndTime] = useState(`${tomorrow}T11:30`);
  const [pickup, setPickup] = useState('Trụ sở chính Cơ quan (Cổng A)');
  const [destination, setDestination] = useState('');
  const [passengerCount, setPassengerCount] = useState(2);
  const [vehicleType, setVehicleType] = useState('4 chỗ');
  const [purpose, setPurpose] = useState('');
  const [urgency, setUrgency] = useState<'normal' | 'urgent'>('normal');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [createdBooking, setCreatedBooking] = useState<Booking | null>(null);

  // Tracking state
  const [searchQuery, setSearchQuery] = useState('');
  const [trackedBookings, setTrackedBookings] = useState<Booking[]>([]);
  const [loadingTrack, setLoadingTrack] = useState(false);
  const [ratingTargetId, setRatingTargetId] = useState<number | null>(null);
  const [ratingVal, setRatingVal] = useState(5);
  const [ratingComment, setRatingComment] = useState('');

  const fetchPublicInfo = () => {
    setLoadError('');
    api
      .getPublicInfo()
      .then((res) => {
        setAgencyName(res.settings.agency_name);
        setApprovalMode(res.settings.approval_mode);
        setPickup(res.settings.default_pickup || 'Trụ sở chính Cơ quan (Cổng A)');
        setDepartments(res.departments);
        if (res.departments.length > 0) {
          setDepartmentId((prev) =>
            res.departments.some((d) => String(d.id) === prev)
              ? prev
              : String(res.departments[0].id)
          );
        }
      })
      .catch(() => {
        setLoadError(
          'Không tải được danh sách Phòng/Trạm từ máy chủ. Nếu bạn vừa cập nhật ứng dụng, hãy bấm Ctrl + C ở cửa sổ PowerShell rồi chạy lại lệnh npm.cmd start.'
        );
      });
  };

  useEffect(() => {
    try {
      const savedProfile = JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY) || '{}');
      if (savedProfile.guestName) setGuestName(savedProfile.guestName);
      if (savedProfile.guestPhone) setGuestPhone(savedProfile.guestPhone);
      if (savedProfile.departmentId) setDepartmentId(String(savedProfile.departmentId));
    } catch {
      // ignore
    }
    fetchPublicInfo();
  }, []);

  const getSavedCodes = (): string[] => {
    try {
      const parsed = JSON.parse(localStorage.getItem(CODES_STORAGE_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const loadTrackedBookings = async (customQuery?: string) => {
    const q = (customQuery ?? searchQuery).trim();
    const codes = getSavedCodes();
    if (!q && codes.length === 0) {
      setTrackedBookings([]);
      return;
    }
    setLoadingTrack(true);
    try {
      const res = await api.getPublicBookings(q ? { query: q } : { codes });
      setTrackedBookings(res.bookings);
    } catch {
      // ignore
    } finally {
      setLoadingTrack(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'track') {
      loadTrackedBookings();
    }
  }, [activeTab]);

  const applyTimePreset = (dateStr: string, sHour: string, eHour: string) => {
    setStartTime(`${dateStr}T${sHour}`);
    setEndTime(`${dateStr}T${eHour}`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      localStorage.setItem(
        PROFILE_STORAGE_KEY,
        JSON.stringify({ guestName, guestPhone, departmentId })
      );

      const res = await api.createPublicBooking({
        department_id: Number(departmentId),
        guest_name: guestName,
        guest_phone: guestPhone,
        start_time: startTime,
        end_time: endTime,
        pickup_location: pickup,
        destination,
        passenger_count: passengerCount,
        vehicle_type_pref: vehicleType,
        purpose,
        urgency,
      });

      const prevCodes = getSavedCodes().filter((c) => c !== res.booking.code);
      localStorage.setItem(
        CODES_STORAGE_KEY,
        JSON.stringify([res.booking.code, ...prevCodes].slice(0, 20))
      );

      setCreatedBooking(res.booking);
      setDestination('');
      setPurpose('');
      setUrgency('normal');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi yêu cầu đặt xe');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelGuest = async (b: Booking) => {
    const confirmPhone = window.prompt(
      `Nhập lại số điện thoại của đơn ${b.code} để xác nhận hủy chuyến:`,
      guestPhone || ''
    );
    if (!confirmPhone) return;
    try {
      await api.cancelPublicBooking(b.id, confirmPhone, 'Nhân viên hủy trực tiếp trên thiết bị');
      loadTrackedBookings();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Không thể hủy đơn');
    }
  };

  const handleSubmitRate = async (b: Booking) => {
    const phoneToUse = guestPhone.trim() || b.requester_phone;
    try {
      await api.ratePublicBooking(b.id, phoneToUse, ratingVal, ratingComment);
      setRatingTargetId(null);
      setRatingComment('');
      loadTrackedBookings();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Không thể gửi đánh giá');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[#0f4c81] text-white shadow-sm">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Car className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold truncate">
                Ứng dụng đặt xe Chi Cục Chăn Nuôi và Thú y TPHCM
              </h1>
              <p className="text-[11px] text-sky-200 truncate">{agencyName}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenLogin}
            className="h-10 px-3.5 sm:px-4 rounded-xl bg-white text-[#0f4c81] hover:bg-sky-50 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition"
          >
            <LogIn className="w-4 h-4" />
            <span>Quản lý / Tài xế</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 space-y-5 pb-12">
        {/* Mode Switcher */}
        <div className="bg-white p-1.5 rounded-2xl border border-slate-200 grid grid-cols-2 gap-1.5 max-w-lg mx-auto shadow-xs">
          <button
            type="button"
            onClick={() => setActiveTab('book')}
            className={`h-11 rounded-xl text-sm font-bold transition cursor-pointer ${
              activeTab === 'book'
                ? 'bg-[#0f4c81] text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            Đặt xe nhanh
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('track')}
            className={`h-11 rounded-xl text-sm font-bold transition cursor-pointer ${
              activeTab === 'track'
                ? 'bg-[#0f4c81] text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            Tra cứu đơn đã đặt
          </button>
        </div>

        {/* TAB 1: QUICK BOOKING (NO LOGIN) */}
        {activeTab === 'book' && (
          <div className="max-w-3xl mx-auto space-y-4">
            {createdBooking && (
              <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-3">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <h2 className="text-base font-bold text-emerald-950">
                      Đã gửi yêu cầu đặt xe thành công! Mã đơn: {createdBooking.code}
                    </h2>
                    <p className="text-xs sm:text-sm text-emerald-800">
                      {approvalMode === '2_step'
                        ? 'Đơn đã được chuyển tới Trưởng phòng duyệt cấp 1, sau đó Văn phòng sẽ phân xe.'
                        : 'Đơn đã được chuyển thẳng tới Điều phối viên Văn phòng để duyệt & phân xe.'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pl-9">
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery(createdBooking.code);
                      setActiveTab('track');
                      loadTrackedBookings(createdBooking.code);
                    }}
                    className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Xem trạng thái đơn {createdBooking.code}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreatedBooking(null)}
                    className="h-9 px-4 rounded-xl bg-white border border-emerald-300 text-emerald-800 text-xs font-semibold cursor-pointer"
                  >
                    Đóng thông báo
                  </button>
                </div>
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 sm:p-7 space-y-5"
            >
              <div className="border-b border-slate-100 pb-4">
                <h2 className="text-lg font-bold text-slate-900">
                  Phiếu Đặt Xe Công Tác (Không cần đăng nhập)
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  Thông tin phòng ban và SĐT của bạn sẽ được ghi nhớ tự động trên thiết bị cho các lần đặt sau.
                </p>
              </div>

              {/* Requester Info */}
              {loadError && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2">
                  <span>{loadError}</span>
                  <button
                    type="button"
                    onClick={fetchPublicInfo}
                    className="h-8 px-3 rounded-lg bg-amber-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    Thử tải lại
                  </button>
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-sky-700" /> Phòng / Ban
                  </label>
                  <select
                    value={departmentId}
                    onChange={(e) => setDepartmentId(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-sm focus:ring-2 focus:ring-sky-600 focus:outline-none"
                    required
                  >
                    <option value="">-- Chọn phòng ban --</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                    <UserIcon className="w-3.5 h-3.5 text-sky-700" /> Họ tên người đặt
                  </label>
                  <input
                    type="text"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="VD: Nguyễn Văn An"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-sky-600 focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-sky-700" /> Số điện thoại
                  </label>
                  <input
                    type="tel"
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    placeholder="VD: 0912345678"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-sky-600 focus:outline-none"
                    required
                  />
                </div>
              </div>

              {/* Quick Time Presets */}
              <div>
                <span className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                  Chọn nhanh thời gian công tác
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => applyTimePreset(today, '13:30', '17:00')}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-sky-50 hover:text-sky-700 text-slate-700 cursor-pointer"
                  >
                    Chiều nay (13:30 - 17:00)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyTimePreset(tomorrow, '08:00', '11:30')}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-sky-50 hover:text-sky-700 text-slate-700 cursor-pointer"
                  >
                    Sáng mai (08:00 - 11:30)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyTimePreset(tomorrow, '13:30', '17:00')}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-sky-50 hover:text-sky-700 text-slate-700 cursor-pointer"
                  >
                    Chiều mai (13:30 - 17:00)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-sky-700" /> Thời gian đi
                  </label>
                  <input
                    type="datetime-local"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-sky-600 focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-sky-700" /> Dự kiến về
                  </label>
                  <input
                    type="datetime-local"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-sky-600 focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-emerald-600" /> Điểm đón
                  </label>
                  <input
                    type="text"
                    value={pickup}
                    onChange={(e) => setPickup(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-sky-600 focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-rose-600" /> Điểm đến
                  </label>
                  <input
                    type="text"
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    placeholder="VD: Sở Tài chính / UBND Quận..."
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-sky-600 focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-sky-700" /> Số người đi
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={45}
                    value={passengerCount}
                    onChange={(e) => {
                      const val = Math.max(1, Number(e.target.value) || 1);
                      setPassengerCount(val);
                      if (val > 7) setVehicleType('16 chỗ');
                      else if (val > 4) setVehicleType('7 chỗ');
                    }}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Loại xe mong muốn
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {['4 chỗ', '7 chỗ', '16 chỗ'].map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setVehicleType(t)}
                        className={`h-11 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          vehicleType === t
                            ? 'bg-[#0f4c81] text-white border-[#0f4c81]'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mục đích / Nội dung công tác
                </label>
                <textarea
                  rows={2}
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder="VD: Họp thẩm định dự toán, nộp hồ sơ..."
                  className="w-full p-3.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-sky-600 focus:outline-none"
                  required
                />
              </div>

              <label className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer">
                <span className="flex items-center gap-2 text-sm font-medium text-slate-800">
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                  Đánh dấu chuyến công tác khẩn
                </span>
                <input
                  type="checkbox"
                  checked={urgency === 'urgent'}
                  onChange={(e) => setUrgency(e.target.checked ? 'urgent' : 'normal')}
                  className="w-5 h-5 accent-rose-600"
                />
              </label>

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-12 rounded-2xl bg-[#0f4c81] hover:bg-sky-900 text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
                {submitting ? 'Đang gửi yêu cầu...' : 'Gửi yêu cầu đặt xe'}
              </button>
            </form>
          </div>
        )}

        {/* TAB 2: TRACK BOOKINGS */}
        {activeTab === 'track' && (
          <div className="max-w-3xl mx-auto space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadTrackedBookings();
              }}
              className="bg-white p-3.5 rounded-2xl border border-slate-200 flex gap-2 shadow-xs"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Nhập Mã đơn (VD: DX-2605) hoặc Số điện thoại..."
                  className="w-full h-11 pl-10 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
              </div>
              <button
                type="submit"
                className="h-11 px-4 rounded-xl bg-[#0f4c81] text-white text-sm font-semibold cursor-pointer shrink-0"
              >
                Tìm
              </button>
              <button
                type="button"
                onClick={() => loadTrackedBookings()}
                className="w-11 h-11 rounded-xl border border-slate-300 flex items-center justify-center text-slate-600 cursor-pointer shrink-0"
                title="Làm mới"
              >
                <RefreshCw className={`w-4 h-4 ${loadingTrack ? 'animate-spin' : ''}`} />
              </button>
            </form>

            {trackedBookings.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
                Chưa tìm thấy đơn đặt xe nào. Hãy nhập **Số điện thoại** hoặc **Mã đơn (`DX-...`)** để tra cứu.
              </div>
            ) : (
              <div className="space-y-3">
                {trackedBookings.map((b) => (
                  <div
                    key={b.id}
                    className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-base font-extrabold text-[#0f4c81]">{b.code}</span>
                          <StatusBadge status={b.status} urgency={b.urgency} />
                        </div>
                        <div className="text-sm font-bold text-slate-900 mt-1">{b.destination}</div>
                        <div className="text-xs text-slate-600">{b.purpose}</div>
                      </div>
                      <div className="text-xs text-right text-slate-500">
                        <div>{b.requester_name}</div>
                        <div>{b.department_name}</div>
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 text-xs sm:text-sm space-y-1.5 text-slate-700">
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4 text-sky-700 shrink-0" />
                        <span>
                          {formatDateTime(b.start_time)} → {formatDateTime(b.end_time)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>Đón tại: {b.pickup_location}</span>
                      </div>
                    </div>

                    {b.vehicle_plate && (
                      <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs sm:text-sm">
                          <div className="font-bold text-sky-950">
                            Xe {b.vehicle_plate} ({b.vehicle_name})
                          </div>
                          <div className="text-sky-800">
                            Tài xế: <strong>{b.driver_name}</strong> ({b.driver_phone})
                          </div>
                        </div>
                        {b.driver_phone && (
                          <a
                            href={`tel:${b.driver_phone}`}
                            className="h-9 px-3.5 rounded-xl bg-white border border-sky-300 text-sky-800 text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <Phone className="w-3.5 h-3.5" /> Gọi tài xế
                          </a>
                        )}
                      </div>
                    )}

                    {(b.rejection_reason || b.cancel_reason) && (
                      <div className="p-2.5 rounded-xl bg-rose-50 text-rose-700 text-xs">
                        Lý do: {b.rejection_reason || b.cancel_reason}
                      </div>
                    )}

                    {/* Actions for guest */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      {['pending_dept', 'pending_dispatch', 'approved'].includes(b.status) && (
                        <button
                          type="button"
                          onClick={() => handleCancelGuest(b)}
                          className="h-9 px-3.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Hủy đơn này
                        </button>
                      )}

                      {b.status === 'completed' && !b.rating && (
                        <div className="w-full space-y-2 pt-2 border-t border-slate-100">
                          {ratingTargetId === b.id ? (
                            <div className="space-y-2">
                              <div className="flex items-center gap-1">
                                {[1, 2, 3, 4, 5].map((n) => (
                                  <button
                                    key={n}
                                    type="button"
                                    onClick={() => setRatingVal(n)}
                                    className="p-1 cursor-pointer"
                                  >
                                    <Star
                                      className={`w-5 h-5 ${
                                        n <= ratingVal
                                          ? 'fill-amber-400 text-amber-400'
                                          : 'text-slate-300'
                                      }`}
                                    />
                                  </button>
                                ))}
                              </div>
                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  value={ratingComment}
                                  onChange={(e) => setRatingComment(e.target.value)}
                                  placeholder="Nhận xét chuyến đi..."
                                  className="flex-1 h-9 px-3 rounded-xl border border-slate-300 text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSubmitRate(b)}
                                  className="h-9 px-3.5 rounded-xl bg-amber-500 text-white text-xs font-semibold cursor-pointer"
                                >
                                  Gửi
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setRatingTargetId(b.id)}
                              className="h-9 px-3.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold cursor-pointer"
                            >
                              Đánh giá chuyến đi
                            </button>
                          )}
                        </div>
                      )}

                      {b.rating && (
                        <div className="text-xs font-semibold text-amber-600 flex items-center gap-1">
                          <Star className="w-3.5 h-3.5 fill-amber-400" /> Đã đánh giá {b.rating}/5 sao
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
