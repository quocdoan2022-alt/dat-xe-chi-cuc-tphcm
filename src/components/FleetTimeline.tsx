import React, { useEffect, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { api } from '../lib/api';
import { formatTimeOnly, getTodayDateStr, getTomorrowDateStr } from '../lib/format';
import type { Booking, Vehicle } from '../types';
import { VehicleStatusBadge } from './StatusBadge';

interface FleetTimelineProps {
  onSelectBooking: (booking: Booking) => void;
  refreshTrigger: number;
}

const START_HOUR = 6;
const END_HOUR = 20;
const TOTAL_HOURS = END_HOUR - START_HOUR; // 14 hours: 06:00 -> 20:00
const HOURS = Array.from({ length: TOTAL_HOURS + 1 }, (_, i) => START_HOUR + i);

function getMinutesSinceStart(iso: string, targetDate: string): number {
  const [datePart, timePart] = iso.split('T');
  if (datePart < targetDate) return 0;
  if (datePart > targetDate) return TOTAL_HOURS * 60;
  const [h, m] = (timePart || '00:00').split(':').map(Number);
  return Math.max(0, Math.min(TOTAL_HOURS * 60, (h - START_HOUR) * 60 + m));
}

export const FleetTimeline: React.FC<FleetTimelineProps> = ({
  onSelectBooking,
  refreshTrigger,
}) => {
  const [date, setDate] = useState(getTodayDateStr());
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [trips, setTrips] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getTimeline(date);
      setVehicles(res.vehicles);
      setTrips(res.trips);
    } catch {
      // handled silently
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [date, refreshTrigger]);

  const shiftDay = (delta: number) => {
    const d = new Date(`${date}T00:00:00`);
    d.setDate(d.getDate() + delta);
    const pad = (n: number) => String(n).padStart(2, '0');
    setDate(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
  };

  const tripColor = (status: string) => {
    if (status === 'in_progress') return 'bg-emerald-600 text-white border-emerald-700';
    if (status === 'completed') return 'bg-slate-600 text-white border-slate-700';
    return 'bg-[#0f4c81] text-white border-sky-900';
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      {/* Toolbar */}
      <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900">Lịch biểu Đội xe</h2>
          <p className="text-xs text-slate-500">
            Theo dõi trực quan giờ xe chạy & trống lịch theo ngày (06:00 – 20:00)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDate(getTodayDateStr())}
            className={`px-3 h-9 rounded-xl text-xs font-semibold border cursor-pointer ${
              date === getTodayDateStr()
                ? 'bg-[#0f4c81] text-white border-[#0f4c81]'
                : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            Hôm nay
          </button>
          <button
            type="button"
            onClick={() => setDate(getTomorrowDateStr())}
            className={`px-3 h-9 rounded-xl text-xs font-semibold border cursor-pointer ${
              date === getTomorrowDateStr()
                ? 'bg-[#0f4c81] text-white border-[#0f4c81]'
                : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            Ngày mai
          </button>

          <div className="flex items-center bg-white border border-slate-300 rounded-xl h-9 px-1">
            <button
              type="button"
              onClick={() => shiftDay(-1)}
              className="p-1.5 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <label className="flex items-center gap-1.5 px-2 text-xs font-semibold text-slate-800">
              <Calendar className="w-3.5 h-3.5 text-sky-700" />
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="bg-transparent focus:outline-none text-xs font-semibold"
              />
            </label>
            <button
              type="button"
              onClick={() => shiftDay(1)}
              className="p-1.5 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={load}
            className="w-9 h-9 rounded-xl border border-slate-300 bg-white flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer"
            title="Làm mới"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="px-4 py-2.5 border-b border-slate-100 flex flex-wrap items-center gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-[#0f4c81]" /> Đã phân xe
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-emerald-600" /> Đang chạy
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-slate-600" /> Hoàn thành
        </span>
      </div>

      {/* Scrollable Timeline Grid */}
      <div className="overflow-x-auto">
        <div className="min-w-[820px]">
          {/* Time Header */}
          <div className="grid grid-cols-[200px_1fr] border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
            <div className="px-4 py-2.5 border-r border-slate-200">Phương tiện</div>
            <div className="relative h-9">
              {HOURS.slice(0, -1).map((h, idx) => (
                <div
                  key={h}
                  style={{ left: `${(idx / TOTAL_HOURS) * 100}%`, width: `${(1 / TOTAL_HOURS) * 100}%` }}
                  className="absolute top-0 bottom-0 border-l border-slate-200 px-1.5 flex items-center"
                >
                  {String(h).padStart(2, '0')}:00
                </div>
              ))}
            </div>
          </div>

          {/* Vehicle Rows */}
          {vehicles.map((v) => {
            const vTrips = trips.filter((t) => t.vehicle_id === v.id);
            return (
              <div
                key={v.id}
                className="grid grid-cols-[200px_1fr] border-b border-slate-100 hover:bg-slate-50/40"
              >
                <div className="p-3 border-r border-slate-200 flex flex-col justify-center gap-1">
                  <div className="font-bold text-sm text-slate-900">{v.plate_number}</div>
                  <div className="text-xs text-slate-500 truncate">
                    {v.name} • {v.seats} chỗ
                  </div>
                  <div>
                    <VehicleStatusBadge status={v.status} />
                  </div>
                </div>

                <div className="relative min-h-[76px] py-2">
                  {/* Vertical Grid Lines */}
                  {HOURS.slice(0, -1).map((h, idx) => (
                    <div
                      key={h}
                      style={{ left: `${(idx / TOTAL_HOURS) * 100}%` }}
                      className="absolute top-0 bottom-0 border-l border-slate-100 pointer-events-none"
                    />
                  ))}

                  {v.status === 'maintenance' && vTrips.length === 0 && (
                    <div className="h-full flex items-center justify-center text-xs text-amber-700 italic">
                      Xe đang bảo dưỡng: {v.notes || 'Không khả dụng'}
                    </div>
                  )}

                  {vTrips.map((t) => {
                    const startMin = getMinutesSinceStart(t.start_time, date);
                    const endMin = getMinutesSinceStart(t.end_time, date);
                    const leftPct = (startMin / (TOTAL_HOURS * 60)) * 100;
                    const widthPct = Math.max(8, ((endMin - startMin) / (TOTAL_HOURS * 60)) * 100);

                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onSelectBooking(t)}
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        className={`absolute top-2 bottom-2 rounded-xl border px-2.5 py-1 text-left shadow-xs hover:brightness-110 transition overflow-hidden cursor-pointer ${tripColor(
                          t.status
                        )}`}
                      >
                        <div className="text-[11px] font-bold truncate">
                          {t.code} • {formatTimeOnly(t.start_time)}–{formatTimeOnly(t.end_time)}
                        </div>
                        <div className="text-[11px] opacity-95 truncate">{t.destination}</div>
                        <div className="text-[10px] opacity-80 truncate">
                          {t.requester_name} ({t.driver_name})
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
