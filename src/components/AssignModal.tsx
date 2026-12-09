import React, { useEffect, useState } from 'react';
import { AlertCircle, Car, CheckCircle2, GitMerge, User, X } from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/format';
import type { Booking, DriverOption, Vehicle } from '../types';

interface AssignModalProps {
  booking: Booking;
  onClose: () => void;
  onAssigned: (updated: Booking) => void;
}

export const AssignModal: React.FC<AssignModalProps> = ({ booking, onClose, onAssigned }) => {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<DriverOption[]>([]);
  const [overlappingTrips, setOverlappingTrips] = useState<
    { id: number; code: string; start_time: string; end_time: string; destination: string; plate_number: string; driver_name: string }[]
  >([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState<number | ''>(booking.vehicle_id || '');
  const [selectedDriverId, setSelectedDriverId] = useState<number | ''>(booking.driver_id || '');
  const [sharedBookingId, setSharedBookingId] = useState<number | null>(
    booking.shared_with_booking_id || null
  );
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    api
      .getAvailability(booking.start_time, booking.end_time, booking.id, sharedBookingId)
      .then((res) => {
        setVehicles(res.vehicles);
        setDrivers(res.drivers);
        setOverlappingTrips(res.overlappingTrips);

        if (!selectedVehicleId) {
          const firstReady = res.vehicles.find(
            (v) =>
              v.status !== 'maintenance' &&
              !v.conflict &&
              v.seats >= booking.passenger_count
          ) || res.vehicles.find((v) => v.status !== 'maintenance' && !v.conflict);
          if (firstReady) setSelectedVehicleId(firstReady.id);
        }
        if (!selectedDriverId) {
          const firstDriver = res.drivers.find((d) => !d.conflict);
          if (firstDriver) setSelectedDriverId(firstDriver.id);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Lỗi tải danh sách xe'))
      .finally(() => setLoading(false));
  }, [booking.id, booking.start_time, booking.end_time, sharedBookingId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVehicleId || !selectedDriverId) {
      setError('Vui lòng chọn cả Xe và Tài xế.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const res = await api.assignBooking(booking.id, {
        vehicle_id: Number(selectedVehicleId),
        driver_id: Number(selectedDriverId),
        shared_with_booking_id: sharedBookingId,
      });
      onAssigned(res.booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể phân xe');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end md:items-center justify-center p-0 md:p-4">
      <div className="bg-white w-full md:max-w-2xl rounded-t-3xl md:rounded-2xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              Điều phối & Phân xe ({booking.code})
            </h3>
            <p className="text-xs text-slate-500">
              {formatDateTime(booking.start_time)} → {formatDateTime(booking.end_time)} •{' '}
              {booking.passenger_count} người ({booking.vehicle_type_pref})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5 overflow-y-auto">
          {/* Carpool / Ride Share option */}
          {overlappingTrips.length > 0 && (
            <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200">
              <label className="block text-xs font-bold text-sky-900 mb-1.5 flex items-center gap-1.5">
                <GitMerge className="w-4 h-4" />
                Tùy chọn Ghép chuyến (nếu đi cùng tuyến)
              </label>
              <select
                value={sharedBookingId || ''}
                onChange={(e) => setSharedBookingId(e.target.value ? Number(e.target.value) : null)}
                className="w-full h-10 px-3 rounded-lg border border-sky-300 bg-white text-sm"
              >
                <option value="">-- Không ghép (Chạy xe riêng) --</option>
                {overlappingTrips.map((t) => (
                  <option key={t.id} value={t.id}>
                    Ghép với {t.code}: {t.destination} ({t.plate_number} - {t.driver_name})
                  </option>
                ))}
              </select>
            </div>
          )}

          {loading ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Đang kiểm tra lịch trống xe và tài xế...
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Vehicle Selection */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
                  <Car className="w-4 h-4 text-sky-700" /> Chọn Xe ({vehicles.length})
                </h4>
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {vehicles.map((v) => {
                    const isMaintenance = v.status === 'maintenance';
                    const hasConflict = Boolean(v.conflict);
                    const disabled = isMaintenance || hasConflict;
                    const selected = Number(selectedVehicleId) === v.id;
                    const enoughSeats = v.seats >= booking.passenger_count;

                    return (
                      <button
                        key={v.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => setSelectedVehicleId(v.id)}
                        className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                          disabled
                            ? 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed'
                            : selected
                            ? 'bg-sky-50 border-sky-600 ring-2 ring-sky-600/20'
                            : 'bg-white border-slate-200 hover:border-sky-400'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-sm text-slate-900">{v.plate_number}</span>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                              isMaintenance
                                ? 'bg-amber-100 text-amber-800'
                                : hasConflict
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {isMaintenance
                              ? 'Bảo dưỡng'
                              : hasConflict
                              ? `Trùng ${v.conflict?.code}`
                              : 'Sẵn sàng'}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          {v.name} • {v.seats} chỗ
                          {!enoughSeats && (
                            <span className="text-amber-700 font-medium"> (Ít hơn số khách)</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Driver Selection */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
                  <User className="w-4 h-4 text-sky-700" /> Chọn Tài xế ({drivers.length})
                </h4>
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {drivers.map((d) => {
                    const hasConflict = Boolean(d.conflict);
                    const selected = Number(selectedDriverId) === d.id;

                    return (
                      <button
                        key={d.id}
                        type="button"
                        disabled={hasConflict}
                        onClick={() => setSelectedDriverId(d.id)}
                        className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                          hasConflict
                            ? 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed'
                            : selected
                            ? 'bg-sky-50 border-sky-600 ring-2 ring-sky-600/20'
                            : 'bg-white border-slate-200 hover:border-sky-400'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-sm text-slate-900">{d.full_name}</span>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                              hasConflict
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {hasConflict ? `Trùng ${d.conflict?.code}` : 'Sẵn sàng'}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          {d.license_class || 'Bằng lái B2'} • {d.phone}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="pt-2 flex gap-2.5 pb-safe">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-11 rounded-xl border border-slate-300 text-slate-700 font-semibold text-sm hover:bg-slate-50 cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={submitting || loading}
              className="flex-[2] h-11 rounded-xl bg-[#0f4c81] hover:bg-sky-900 text-white font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting ? 'Đang lưu...' : 'Xác nhận Duyệt & Phân xe'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
