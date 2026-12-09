import React from 'react';
import type { BookingStatus, VehicleStatus } from '../types';
import { STATUS_LABELS } from '../types';

const BOOKING_STATUS_STYLES: Record<BookingStatus, string> = {
  pending_dept: 'bg-amber-50 text-amber-700 border-amber-200',
  pending_dispatch: 'bg-orange-50 text-orange-700 border-orange-200',
  approved: 'bg-sky-50 text-sky-700 border-sky-200',
  in_progress: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  completed: 'bg-slate-100 text-slate-700 border-slate-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  cancelled: 'bg-zinc-100 text-zinc-500 border-zinc-200',
};

export const StatusBadge: React.FC<{ status: BookingStatus; urgency?: 'normal' | 'urgent' }> = ({
  status,
  urgency,
}) => {
  return (
    <span className="inline-flex items-center gap-1.5 flex-wrap">
      <span
        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${BOOKING_STATUS_STYLES[status]}`}
      >
        {status === 'in_progress' && (
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mr-1.5 animate-pulse" />
        )}
        {STATUS_LABELS[status]}
      </span>
      {urgency === 'urgent' && (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-600 text-white">
          KHẨN
        </span>
      )}
    </span>
  );
};

const VEHICLE_STATUS_MAP: Record<VehicleStatus, { label: string; style: string }> = {
  available: { label: 'Sẵn sàng', style: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  in_use: { label: 'Đang chạy', style: 'bg-sky-50 text-sky-700 border-sky-200' },
  maintenance: { label: 'Bảo dưỡng', style: 'bg-amber-50 text-amber-700 border-amber-200' },
};

export const VehicleStatusBadge: React.FC<{ status: VehicleStatus }> = ({ status }) => {
  const cfg = VEHICLE_STATUS_MAP[status];
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cfg.style}`}
    >
      {cfg.label}
    </span>
  );
};
