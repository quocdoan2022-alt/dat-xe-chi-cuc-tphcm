import React, { useState } from 'react';
import {
  Ban,
  CalendarClock,
  Car,
  Check,
  MapPin,
  Phone,
  Star,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTime, formatKm, formatVND } from '../lib/format';
import type { Booking, User } from '../types';
import { DRIVER_STATUS_LABELS } from '../types';
import { StatusBadge } from './StatusBadge';

interface BookingDetailPanelProps {
  booking: Booking;
  currentUser: User;
  onUpdated: (booking: Booking) => void;
  onOpenAssign: (booking: Booking) => void;
  onCloseMobile?: () => void;
}

export const BookingDetailPanel: React.FC<BookingDetailPanelProps> = ({
  booking,
  currentUser,
  onUpdated,
  onOpenAssign,
  onCloseMobile,
}) => {
  const [busy, setBusy] = useState(false);
  const [reasonMode, setReasonMode] = useState<'reject' | 'cancel' | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [ratingVal, setRatingVal] = useState(booking.rating || 5);
  const [ratingComment, setRatingComment] = useState(booking.rating_comment || '');
  const [error, setError] = useState('');

  const isApprover = currentUser.role === 'approver' || currentUser.role === 'admin';
  const isDispatcher = currentUser.role === 'dispatcher' || currentUser.role === 'admin';
  const isOwner = booking.requester_id === currentUser.id;

  const handleDeptApprove = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api.deptApprove(booking.id);
      onUpdated(res.booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi duyệt đơn');
    } finally {
      setBusy(false);
    }
  };

  const submitReasonAction = async () => {
    if (!reasonMode) return;
    setBusy(true);
    setError('');
    try {
      const res =
        reasonMode === 'reject'
          ? await api.rejectBooking(booking.id, reasonText)
          : await api.cancelBooking(booking.id, reasonText);
      setReasonMode(null);
      setReasonText('');
      onUpdated(res.booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Thao tác thất bại');
    } finally {
      setBusy(false);
    }
  };

  const handleRate = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api.rateBooking(booking.id, ratingVal, ratingComment);
      onUpdated(res.booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi đánh giá');
    } finally {
      setBusy(false);
    }
  };

  const totalCost = (booking.toll_fee || 0) + (booking.fuel_fee || 0) + (booking.parking_fee || 0);
  const distanceKm =
    booking.odo_end != null && booking.odo_start != null
      ? booking.odo_end - booking.odo_start
      : null;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col h-full">
      {/* Header */}
      <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="text-base font-extrabold text-[#0f4c81]">{booking.code}</span>
            <StatusBadge status={booking.status} urgency={booking.urgency} />
          </div>
          <p className="text-sm font-semibold text-slate-900">{booking.purpose}</p>
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="md:hidden w-9 h-9 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-600 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Body */}
      <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
        {/* Route & Schedule */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex items-start gap-2.5">
            <CalendarClock className="w-4 h-4 text-sky-700 mt-0.5 shrink-0" />
            <div className="text-sm">
              <div className="font-semibold text-slate-800">
                Đi: {formatDateTime(booking.start_time)}
              </div>
              <div className="text-slate-600">Về dự kiến: {formatDateTime(booking.end_time)}</div>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <MapPin className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
            <div className="text-sm">
              <span className="text-slate-500">Điểm đón: </span>
              <span className="font-medium text-slate-900">{booking.pickup_location}</span>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <MapPin className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
            <div className="text-sm">
              <span className="text-slate-500">Điểm đến: </span>
              <span className="font-medium text-slate-900">{booking.destination}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-sm text-slate-700">
            <Users className="w-4 h-4 text-sky-700 shrink-0" />
            <span>
              <strong>{booking.passenger_count}</strong> người • Yêu cầu xe{' '}
              <strong>{booking.vehicle_type_pref}</strong>
            </span>
          </div>
        </div>

        {/* Requester */}
        <div className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs text-slate-500 font-medium">Người đề nghị</div>
            <div className="text-sm font-bold text-slate-900">{booking.requester_name}</div>
            <div className="text-xs text-slate-600">
              {booking.department_name || 'Cơ quan'} • {booking.requester_phone}
            </div>
          </div>
          <a
            href={`tel:${booking.requester_phone}`}
            className="h-10 px-3 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-emerald-100 shrink-0"
          >
            <Phone className="w-3.5 h-3.5" /> Gọi
          </a>
        </div>

        {/* Assigned Vehicle & Driver */}
        {booking.vehicle_plate ? (
          <div className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-sky-800 flex items-center gap-1.5">
                <Car className="w-4 h-4" /> Thông tin xe & Tài xế
              </span>
              {booking.driver_status && (
                <span className="text-xs font-semibold text-sky-700 bg-white px-2 py-0.5 rounded-full border border-sky-200">
                  {DRIVER_STATUS_LABELS[booking.driver_status] || booking.driver_status}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
              <div>
                <div className="text-xs text-slate-500">Biển số & Loại xe</div>
                <div className="font-bold text-slate-900">{booking.vehicle_plate}</div>
                <div className="text-xs text-slate-600">
                  {booking.vehicle_name} ({booking.vehicle_seats} chỗ)
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs text-slate-500">Tài xế phụ trách</div>
                  <div className="font-bold text-slate-900">{booking.driver_name}</div>
                  <div className="text-xs text-slate-600">{booking.driver_phone}</div>
                </div>
                {booking.driver_phone && (
                  <a
                    href={`tel:${booking.driver_phone}`}
                    className="h-10 px-3 rounded-xl bg-white text-sky-800 border border-sky-300 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-sky-100 shrink-0"
                  >
                    <Phone className="w-3.5 h-3.5" /> Gọi tài xế
                  </a>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="p-3.5 rounded-xl border border-dashed border-slate-300 text-xs text-slate-500 text-center">
            Chưa phân xe và tài xế cho yêu cầu này.
          </div>
        )}

        {/* Trip Log Summary */}
        {(booking.status === 'in_progress' || booking.status === 'completed') && (
          <div className="p-3.5 rounded-xl border border-slate-200 space-y-2 text-sm">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Nhật ký hành trình
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-slate-500">ODO đầu:</span>{' '}
                <strong>{formatKm(booking.odo_start)}</strong>
              </div>
              <div>
                <span className="text-slate-500">ODO cuối:</span>{' '}
                <strong>{formatKm(booking.odo_end)}</strong>
              </div>
              {distanceKm != null && (
                <div>
                  <span className="text-slate-500">Quãng đường:</span>{' '}
                  <strong className="text-sky-700">{formatKm(distanceKm)}</strong>
                </div>
              )}
              {totalCost > 0 && (
                <div>
                  <span className="text-slate-500">Chi phí phát sinh:</span>{' '}
                  <strong>{formatVND(totalCost)}</strong>
                </div>
              )}
            </div>
            {booking.trip_notes && (
              <p className="text-xs text-slate-600 bg-slate-50 p-2 rounded-lg">
                Ghi chú tài xế: {booking.trip_notes}
              </p>
            )}
          </div>
        )}

        {/* Rejection / Cancel Reason */}
        {(booking.rejection_reason || booking.cancel_reason) && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
            <strong>Lý do: </strong>
            {booking.rejection_reason || booking.cancel_reason}
          </div>
        )}

        {/* Rating section for completed trip */}
        {booking.status === 'completed' && (
          <div className="p-3.5 rounded-xl border border-slate-200 space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Đánh giá chất lượng chuyến đi
            </div>
            {booking.rating ? (
              <div className="space-y-1">
                <div className="flex items-center gap-1 text-amber-500">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star
                      key={n}
                      className={`w-4 h-4 ${n <= booking.rating! ? 'fill-amber-400' : 'text-slate-300'}`}
                    />
                  ))}
                  <span className="ml-1.5 text-xs font-semibold text-slate-700">
                    {booking.rating}/5 sao
                  </span>
                </div>
                {booking.rating_comment && (
                  <p className="text-xs text-slate-600 italic">"{booking.rating_comment}"</p>
                )}
              </div>
            ) : isOwner ? (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRatingVal(n)}
                      className="p-1 cursor-pointer"
                    >
                      <Star
                        className={`w-6 h-6 ${
                          n <= ratingVal ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={ratingComment}
                  onChange={(e) => setRatingComment(e.target.value)}
                  placeholder="Nhận xét về xe và tài xế (không bắt buộc)..."
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRate}
                  className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Gửi đánh giá
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-400">Chưa có đánh giá từ người đặt xe.</p>
            )}
          </div>
        )}

        {/* Reason input box when rejecting or cancelling */}
        {reasonMode && (
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-300 space-y-2.5">
            <div className="text-xs font-bold text-slate-800">
              {reasonMode === 'reject' ? 'Nhập lý do từ chối' : 'Nhập lý do hủy chuyến'}
            </div>
            <input
              type="text"
              value={reasonText}
              onChange={(e) => setReasonText(e.target.value)}
              placeholder="Nhập lý do cụ thể..."
              className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setReasonMode(null)}
                className="flex-1 h-9 rounded-lg border border-slate-300 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Quay lại
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={submitReasonAction}
                className="flex-1 h-9 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
              >
                Xác nhận
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            {error}
          </div>
        )}
      </div>

      {/* Action Footer */}
      {!reasonMode && (
        <div className="p-4 border-t border-slate-200 bg-slate-50/70 flex flex-wrap gap-2">
          {isApprover && booking.status === 'pending_dept' && (
            <button
              type="button"
              disabled={busy}
              onClick={handleDeptApprove}
              className="flex-1 min-w-[140px] h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" /> Duyệt cấp phòng
            </button>
          )}

          {isDispatcher &&
            ['pending_dept', 'pending_dispatch', 'approved'].includes(booking.status) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onOpenAssign(booking)}
                className="flex-1 min-w-[160px] h-11 px-4 rounded-xl bg-[#0f4c81] hover:bg-sky-900 text-white text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <UserCheck className="w-4 h-4" />
                {booking.vehicle_plate ? 'Đổi xe / Tài xế' : 'Duyệt & Phân xe'}
              </button>
            )}

          {(isApprover || isDispatcher) &&
            ['pending_dept', 'pending_dispatch'].includes(booking.status) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setReasonMode('reject')}
                className="h-11 px-4 rounded-xl border border-rose-300 text-rose-700 hover:bg-rose-50 text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Ban className="w-4 h-4" /> Từ chối
              </button>
            )}

          {(isOwner || isDispatcher) &&
            ['pending_dept', 'pending_dispatch', 'approved'].includes(booking.status) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setReasonMode('cancel')}
                className="h-11 px-4 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 text-sm font-semibold cursor-pointer"
              >
                Hủy đơn
              </button>
            )}
        </div>
      )}
    </div>
  );
};
