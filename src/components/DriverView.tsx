import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Flag,
  MapPin,
  Navigation,
  Phone,
  Play,
  Users,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTime, formatKm, formatVND } from '../lib/format';
import type { Booking } from '../types';
import { StatusBadge } from './StatusBadge';

interface DriverViewProps {
  bookings: Booking[];
  onUpdated: (booking: Booking) => void;
}

export const DriverView: React.FC<DriverViewProps> = ({ bookings, onUpdated }) => {
  const [activeTab, setActiveTab] = useState<'active' | 'history'>('active');
  const [completingBooking, setCompletingBooking] = useState<Booking | null>(null);
  const [startingBooking, setStartingBooking] = useState<Booking | null>(null);
  const [odoStartInput, setOdoStartInput] = useState('');
  const [odoEndInput, setOdoEndInput] = useState('');
  const [tollFee, setTollFee] = useState('0');
  const [fuelFee, setFuelFee] = useState('0');
  const [parkingFee, setParkingFee] = useState('0');
  const [notes, setNotes] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState('');

  const activeTrips = bookings.filter((b) => ['approved', 'in_progress'].includes(b.status));
  const historyTrips = bookings.filter((b) =>
    ['completed', 'cancelled', 'rejected'].includes(b.status)
  );

  const displayed = activeTab === 'active' ? activeTrips : historyTrips;

  const runQuickAction = async (bookingId: number, action: 'accept' | 'arriving') => {
    setBusyId(bookingId);
    setError('');
    try {
      const res = await api.updateDriverStatus(bookingId, { action });
      onUpdated(res.booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi cập nhật trạng thái');
    } finally {
      setBusyId(null);
    }
  };

  const openStartModal = (b: Booking) => {
    setStartingBooking(b);
    setOdoStartInput(String(b.odo_start ?? ''));
    setNotes(b.trip_notes || '');
    setError('');
  };

  const submitStart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startingBooking) return;
    setBusyId(startingBooking.id);
    setError('');
    try {
      const res = await api.updateDriverStatus(startingBooking.id, {
        action: 'on_trip',
        odo_start: odoStartInput ? Number(odoStartInput) : undefined,
        notes,
      });
      setStartingBooking(null);
      onUpdated(res.booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi bắt đầu chuyến');
    } finally {
      setBusyId(null);
    }
  };

  const openCompleteModal = (b: Booking) => {
    setCompletingBooking(b);
    setOdoEndInput(String(b.odo_start ? b.odo_start + 15 : ''));
    setTollFee(String(b.toll_fee || 0));
    setFuelFee(String(b.fuel_fee || 0));
    setParkingFee(String(b.parking_fee || 0));
    setNotes(b.trip_notes || '');
    setError('');
  };

  const submitComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completingBooking) return;
    setBusyId(completingBooking.id);
    setError('');
    try {
      const res = await api.updateDriverStatus(completingBooking.id, {
        action: 'completed',
        odo_end: Number(odoEndInput),
        toll_fee: Number(tollFee) || 0,
        fuel_fee: Number(fuelFee) || 0,
        parking_fee: Number(parkingFee) || 0,
        notes,
      });
      setCompletingBooking(null);
      onUpdated(res.booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi hoàn thành chuyến');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-tabs */}
      <div className="flex gap-2 bg-white p-1.5 rounded-2xl border border-slate-200 max-w-md">
        <button
          type="button"
          onClick={() => setActiveTab('active')}
          className={`flex-1 h-10 rounded-xl text-sm font-semibold transition cursor-pointer ${
            activeTab === 'active'
              ? 'bg-[#0f4c81] text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          Chuyến cần chạy ({activeTrips.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`flex-1 h-10 rounded-xl text-sm font-semibold transition cursor-pointer ${
            activeTab === 'history'
              ? 'bg-[#0f4c81] text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          Lịch sử ({historyTrips.length})
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      {displayed.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500 text-sm">
          {activeTab === 'active'
            ? 'Hiện tại bạn không có chuyến xe nào được phân công.'
            : 'Chưa có lịch sử chuyến xe hoàn thành.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {displayed.map((b) => {
            const km =
              b.odo_end != null && b.odo_start != null ? b.odo_end - b.odo_start : null;
            const totalFee = (b.toll_fee || 0) + (b.fuel_fee || 0) + (b.parking_fee || 0);

            return (
              <div
                key={b.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-xs"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-base font-extrabold text-[#0f4c81]">{b.code}</span>
                        <StatusBadge status={b.status} urgency={b.urgency} />
                      </div>
                      <div className="text-xs font-semibold text-slate-500 mt-1">
                        Xe: <span className="text-slate-900">{b.vehicle_plate}</span> ({b.vehicle_name})
                      </div>
                    </div>
                    <a
                      href={`tel:${b.requester_phone}`}
                      className="h-10 px-3 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Phone className="w-3.5 h-3.5" /> Gọi khách
                    </a>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 space-y-2 text-sm">
                    <div className="flex items-center gap-2 text-slate-800 font-medium">
                      <Clock className="w-4 h-4 text-sky-700 shrink-0" />
                      {formatDateTime(b.start_time)} → {formatDateTime(b.end_time)}
                    </div>
                    <div className="flex items-start gap-2 text-slate-700">
                      <MapPin className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                      <span>
                        <strong>Đón:</strong> {b.pickup_location}
                      </span>
                    </div>
                    <div className="flex items-start gap-2 text-slate-700">
                      <MapPin className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
                      <span>
                        <strong>Đến:</strong> {b.destination}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-600 text-xs">
                      <Users className="w-4 h-4 text-sky-700 shrink-0" />
                      <span>
                        {b.requester_name} ({b.department_name}) • {b.passenger_count} người
                      </span>
                    </div>
                  </div>

                  {b.status === 'completed' && (
                    <div className="text-xs text-slate-600 flex flex-wrap gap-3 pt-1">
                      <span>
                        ODO: {formatKm(b.odo_start)} → {formatKm(b.odo_end)} (
                        <strong className="text-sky-700">{formatKm(km)}</strong>)
                      </span>
                      {totalFee > 0 && (
                        <span>
                          Chi phí: <strong>{formatVND(totalFee)}</strong>
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Big touch-friendly action buttons for phone/tablet */}
                {activeTab === 'active' && (
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2">
                    {!b.driver_accepted_at && b.status === 'approved' && (
                      <button
                        type="button"
                        disabled={busyId === b.id}
                        onClick={() => runQuickAction(b.id, 'accept')}
                        className="flex-1 min-w-[130px] h-11 rounded-xl bg-sky-50 text-sky-800 border border-sky-300 font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" /> Nhận lệnh
                      </button>
                    )}

                    {b.status === 'approved' && b.driver_status !== 'arriving' && (
                      <button
                        type="button"
                        disabled={busyId === b.id}
                        onClick={() => runQuickAction(b.id, 'arriving')}
                        className="flex-1 min-w-[130px] h-11 rounded-xl bg-amber-50 text-amber-800 border border-amber-300 font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Navigation className="w-4 h-4" /> Đang đến đón
                      </button>
                    )}

                    {b.status === 'approved' && (
                      <button
                        type="button"
                        disabled={busyId === b.id}
                        onClick={() => openStartModal(b)}
                        className="flex-1 min-w-[150px] h-11 rounded-xl bg-[#0f4c81] text-white font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Play className="w-4 h-4" /> Bắt đầu chạy
                      </button>
                    )}

                    {b.status === 'in_progress' && (
                      <button
                        type="button"
                        disabled={busyId === b.id}
                        onClick={() => openCompleteModal(b)}
                        className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Flag className="w-4 h-4" /> Hoàn thành chuyến & Nhập ODO
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Start Trip (ODO start) */}
      {startingBooking && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={submitStart}
            className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <h3 className="text-lg font-bold text-slate-900">
              Xuất phát chuyến {startingBooking.code}
            </h3>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Chỉ số ODO (Công-tơ-mét) lúc xuất phát (km)
              </label>
              <input
                type="number"
                min={0}
                value={odoStartInput}
                onChange={(e) => setOdoStartInput(e.target.value)}
                placeholder="VD: 42150"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ghi chú lúc đón khách (nếu có)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="VD: Đã đón đủ khách tại cổng A"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex gap-2 pb-safe">
              <button
                type="button"
                onClick={() => setStartingBooking(null)}
                className="flex-1 h-11 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="flex-[2] h-11 rounded-xl bg-[#0f4c81] text-white text-sm font-semibold cursor-pointer"
              >
                Xác nhận Bắt đầu
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Complete Trip (ODO end + expenses) */}
      {completingBooking && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={submitComplete}
            className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                Kết thúc chuyến {completingBooking.code}
              </h3>
              <p className="text-xs text-slate-500">
                ODO lúc đi: {formatKm(completingBooking.odo_start)}
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Chỉ số ODO kết thúc (km)
              </label>
              <input
                type="number"
                min={completingBooking.odo_start || 0}
                value={odoEndInput}
                onChange={(e) => setOdoEndInput(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm font-semibold"
                required
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Cầu đường (đ)
                </label>
                <input
                  type="number"
                  min={0}
                  value={tollFee}
                  onChange={(e) => setTollFee(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Xăng dầu (đ)
                </label>
                <input
                  type="number"
                  min={0}
                  value={fuelFee}
                  onChange={(e) => setFuelFee(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Gửi xe (đ)
                </label>
                <input
                  type="number"
                  min={0}
                  value={parkingFee}
                  onChange={(e) => setParkingFee(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-xl border border-slate-300 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ghi chú kết thúc chuyến
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="VD: Xe về bãi an toàn, không phát sinh sự cố"
                className="w-full p-3 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            {error && (
              <div className="p-2.5 rounded-xl bg-rose-50 text-rose-700 text-xs">{error}</div>
            )}

            <div className="flex gap-2 pb-safe">
              <button
                type="button"
                onClick={() => setCompletingBooking(null)}
                className="flex-1 h-11 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="flex-[2] h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer"
              >
                Xác nhận Hoàn thành
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
