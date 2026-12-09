import React, { useState } from 'react';
import { AlertTriangle, Calendar, MapPin, Users, X } from 'lucide-react';
import { api } from '../lib/api';
import { getTodayDateStr, getTomorrowDateStr } from '../lib/format';
import type { Booking } from '../types';

interface BookingModalProps {
  defaultPickup: string;
  onClose: () => void;
  onCreated: (booking: Booking) => void;
}

export const BookingModal: React.FC<BookingModalProps> = ({
  defaultPickup,
  onClose,
  onCreated,
}) => {
  const today = getTodayDateStr();
  const tomorrow = getTomorrowDateStr();

  const [startTime, setStartTime] = useState(`${tomorrow}T08:00`);
  const [endTime, setEndTime] = useState(`${tomorrow}T11:30`);
  const [pickup, setPickup] = useState(defaultPickup || 'Trụ sở chính Cơ quan (Cổng A)');
  const [destination, setDestination] = useState('');
  const [passengerCount, setPassengerCount] = useState(2);
  const [vehicleType, setVehicleType] = useState('4 chỗ');
  const [purpose, setPurpose] = useState('');
  const [urgency, setUrgency] = useState<'normal' | 'urgent'>('normal');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const applyTimePreset = (dateStr: string, sHour: string, eHour: string) => {
    setStartTime(`${dateStr}T${sHour}`);
    setEndTime(`${dateStr}T${eHour}`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.createBooking({
        start_time: startTime,
        end_time: endTime,
        pickup_location: pickup,
        destination,
        passenger_count: passengerCount,
        vehicle_type_pref: vehicleType,
        purpose,
        urgency,
      });
      onCreated(res.booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi yêu cầu đặt xe');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end md:items-center justify-center p-0 md:p-4">
      <div className="bg-white w-full md:max-w-xl rounded-t-3xl md:rounded-2xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Tạo yêu cầu đặt xe mới</h3>
            <p className="text-xs text-slate-500">Điền thông tin lịch trình công tác nội bộ</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {/* Quick Time Presets */}
          <div>
            <span className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
              Chọn nhanh khung giờ
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => applyTimePreset(today, '13:30', '17:00')}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-sky-50 hover:text-sky-700 text-slate-700 transition cursor-pointer"
              >
                Chiều nay (13:30 - 17:00)
              </button>
              <button
                type="button"
                onClick={() => applyTimePreset(tomorrow, '08:00', '11:30')}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-sky-50 hover:text-sky-700 text-slate-700 transition cursor-pointer"
              >
                Sáng mai (08:00 - 11:30)
              </button>
              <button
                type="button"
                onClick={() => applyTimePreset(tomorrow, '13:30', '17:00')}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-sky-50 hover:text-sky-700 text-slate-700 transition cursor-pointer"
              >
                Chiều mai (13:30 - 17:00)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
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
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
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

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-emerald-600" /> Điểm đón
            </label>
            <input
              type="text"
              value={pickup}
              onChange={(e) => setPickup(e.target.value)}
              placeholder="VD: Trụ sở chính Cơ quan (Cổng A)"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-sky-600 focus:outline-none"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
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
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-sky-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Loại xe mong muốn</label>
              <div className="grid grid-cols-3 gap-1.5">
                {['4 chỗ', '7 chỗ', '16 chỗ'].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setVehicleType(t)}
                    className={`h-11 rounded-xl text-xs font-semibold border transition cursor-pointer ${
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
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Mục đích / Nội dung công tác
            </label>
            <textarea
              rows={2}
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              placeholder="VD: Họp thẩm định dự án, bàn giao hồ sơ..."
              className="w-full p-3 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-sky-600 focus:outline-none"
              required
            />
          </div>

          <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer">
            <span className="flex items-center gap-2 text-sm font-medium text-slate-800">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              Đánh dấu chuyến công tác khẩn
            </span>
            <input
              type="checkbox"
              checked={urgency === 'urgent'}
              onChange={(e) => setUrgency(e.target.checked ? 'urgent' : 'normal')}
              className="w-5 h-5 accent-rose-600 rounded"
            />
          </label>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {error}
            </div>
          )}

          <div className="pt-2 flex gap-2.5 pb-safe">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-11 rounded-xl border border-slate-300 text-slate-700 font-semibold text-sm hover:bg-slate-50 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-[2] h-11 rounded-xl bg-[#0f4c81] hover:bg-sky-900 text-white font-semibold text-sm transition cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Đang gửi...' : 'Gửi yêu cầu đặt xe'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
