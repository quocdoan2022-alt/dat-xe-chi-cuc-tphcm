import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CalendarDays,
  Car,
  CheckCheck,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Truck,
} from 'lucide-react';
import { api, getStoredToken, setStoredToken } from './lib/api';
import { formatDateTime } from './lib/format';
import type { AppNotification, AppSettings, Booking, User } from './types';
import { ROLE_LABELS } from './types';
import { AdminView } from './components/AdminView';
import { AssignModal } from './components/AssignModal';
import { BookingDetailPanel } from './components/BookingDetailPanel';
import { BookingModal } from './components/BookingModal';
import { DriverView } from './components/DriverView';
import { FleetTimeline } from './components/FleetTimeline';
import { LoginView } from './components/LoginView';
import { PublicQuickBookView } from './components/PublicQuickBookView';
import { StatusBadge } from './components/StatusBadge';

type NavSection = 'bookings' | 'timeline' | 'driver' | 'admin';

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [showLoginScreen, setShowLoginScreen] = useState(false);
  const [settings, setSettings] = useState<AppSettings>({
    agency_name: 'Chi Cục Chăn Nuôi và Thú y TPHCM',
    approval_mode: '1_step',
    default_pickup: 'Trụ sở chính Cơ quan (Cổng A)',
  });

  const [section, setSection] = useState<NavSection>('bookings');
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  const [statusFilter, setStatusFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [loadingBookings, setLoadingBookings] = useState(false);

  const [showBookingModal, setShowBookingModal] = useState(false);
  const [assignTarget, setAssignTarget] = useState<Booking | null>(null);

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const [timelineRefresh, setTimelineRefresh] = useState(0);

  // Restore session on load
  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setAuthChecking(false);
      return;
    }
    api
      .me()
      .then((res) => {
        setUser(res.user);
        setSection(res.user.role === 'driver' ? 'driver' : 'bookings');
      })
      .catch(() => setStoredToken(null))
      .finally(() => setAuthChecking(false));
  }, []);

  const loadBookings = async (currentUser: User) => {
    setLoadingBookings(true);
    try {
      const scope =
        currentUser.role === 'driver'
          ? 'driver'
          : currentUser.role === 'staff'
          ? 'mine'
          : currentUser.role === 'approver'
          ? 'dept'
          : 'all';
      const res = await api.getBookings({ scope });
      setBookings(res.bookings);
      if (res.bookings.length > 0 && !selectedId) {
        setSelectedId(res.bookings[0].id);
      }
    } catch {
      // handled silently
    } finally {
      setLoadingBookings(false);
    }
  };

  const loadNotifications = async () => {
    try {
      const res = await api.getNotifications();
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!user) return;
    api
      .getSettings()
      .then((res) => setSettings(res.settings))
      .catch(() => {});
    loadBookings(user);
    loadNotifications();

    const timer = setInterval(() => {
      loadNotifications();
      loadBookings(user);
    }, 15000);
    return () => clearInterval(timer);
  }, [user?.id]);

  const handleLogin = (token: string, loggedInUser: User) => {
    setStoredToken(token);
    setUser(loggedInUser);
    setSelectedId(null);
    setSection(loggedInUser.role === 'driver' ? 'driver' : 'bookings');
  };

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
    setBookings([]);
    setSelectedId(null);
  };

  const handleBookingCreated = (created: Booking) => {
    setShowBookingModal(false);
    setBookings((prev) => [created, ...prev]);
    setSelectedId(created.id);
    setSection('bookings');
    setTimelineRefresh((n) => n + 1);
    loadNotifications();
  };

  const handleBookingUpdated = (updated: Booking) => {
    setBookings((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
    setSelectedId(updated.id);
    setTimelineRefresh((n) => n + 1);
    loadNotifications();
  };

  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      if (statusFilter === 'pending_any') {
        if (!['pending_dept', 'pending_dispatch'].includes(b.status)) return false;
      } else if (statusFilter !== 'all' && b.status !== statusFilter) {
        return false;
      }
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const hay = `${b.code} ${b.destination} ${b.purpose} ${b.requester_name} ${b.vehicle_plate || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [bookings, statusFilter, searchTerm]);

  const selectedBooking = useMemo(
    () => bookings.find((b) => b.id === selectedId) || filteredBookings[0] || null,
    [bookings, selectedId, filteredBookings]
  );

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 text-sm">
        Đang tải ứng dụng Đặt Xe Nội Bộ...
      </div>
    );
  }

  if (!user) {
    if (showLoginScreen) {
      return (
        <LoginView
          onLogin={(token, loggedInUser) => {
            setShowLoginScreen(false);
            handleLogin(token, loggedInUser);
          }}
          onBack={() => setShowLoginScreen(false)}
        />
      );
    }
    return <PublicQuickBookView onOpenLogin={() => setShowLoginScreen(true)} />;
  }

  const canSeeTimeline = ['approver', 'dispatcher', 'admin'].includes(user.role);
  const canSeeAdmin = ['dispatcher', 'admin'].includes(user.role);
  const isDriver = user.role === 'driver';
  const pendingCount = bookings.filter((b) =>
    ['pending_dept', 'pending_dispatch'].includes(b.status)
  ).length;

  const rawNavItems: {
    id: NavSection;
    label: string;
    icon: React.ReactNode;
    show: boolean;
    badge?: number;
  }[] = [
    {
      id: 'bookings',
      label: user.role === 'staff' ? 'Đơn của tôi' : 'Yêu cầu đặt xe',
      icon: <ClipboardList className="w-5 h-5" />,
      show: !isDriver,
      badge: user.role !== 'staff' && pendingCount > 0 ? pendingCount : undefined,
    },
    {
      id: 'driver',
      label: 'Lịch chạy xe',
      icon: <Truck className="w-5 h-5" />,
      show: isDriver,
    },
    {
      id: 'timeline',
      label: 'Lịch biểu đội xe',
      icon: <CalendarDays className="w-5 h-5" />,
      show: canSeeTimeline,
    },
    {
      id: 'admin',
      label: user.role === 'admin' ? 'Quản trị & Báo cáo' : 'Đội xe & Báo cáo',
      icon: <LayoutDashboard className="w-5 h-5" />,
      show: canSeeAdmin,
    },
  ];
  const navItems = rawNavItems.filter((item) => item.show);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row">
      {/* TABLET / DESKTOP LEFT SIDEBAR */}
      <aside className="hidden md:flex md:w-64 lg:w-68 bg-[#0f4c81] text-white flex-col shrink-0 sticky top-0 h-screen">
        <div className="p-5 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
              <Car className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm truncate">Ứng dụng đặt xe</div>
              <div className="text-[11px] text-sky-200 truncate">{settings.agency_name}</div>
            </div>
          </div>
        </div>

        <div className="p-3 flex-1 space-y-1.5 overflow-y-auto">
          {!isDriver && (
            <button
              type="button"
              onClick={() => setShowBookingModal(true)}
              className="w-full h-11 mb-3 rounded-xl bg-white text-[#0f4c81] hover:bg-sky-50 font-bold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer transition"
            >
              <Plus className="w-4 h-4" /> Đặt xe mới
            </button>
          )}

          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`w-full h-11 px-3.5 rounded-xl text-sm font-medium flex items-center justify-between transition cursor-pointer ${
                section === item.id
                  ? 'bg-white/20 text-white font-semibold'
                  : 'text-sky-100 hover:bg-white/10'
              }`}
            >
              <span className="flex items-center gap-3">
                {item.icon}
                {item.label}
              </span>
              {item.badge !== undefined && (
                <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-900 text-xs font-bold">
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* User Profile Footer */}
        <div className="p-4 border-t border-white/10 bg-black/10">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">{user.full_name}</div>
              <div className="text-xs text-sky-200 truncate">
                {ROLE_LABELS[user.role]} • {user.employee_code}
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Đăng xuất"
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT SHELL */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-6">
        {/* TOP BAR (Both Mobile & Tablet) */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="md:hidden w-9 h-9 rounded-xl bg-[#0f4c81] text-white flex items-center justify-center shrink-0">
              <Car className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                {section === 'bookings' && (user.role === 'staff' ? 'Đơn đặt xe của tôi' : 'Quản lý Yêu cầu Đặt xe')}
                {section === 'timeline' && 'Lịch biểu Đội xe'}
                {section === 'driver' && 'Bảng điều khiển Tài xế'}
                {section === 'admin' && 'Quản trị Đội xe & Báo cáo'}
              </h1>
              <p className="md:hidden text-[11px] text-slate-500 truncate">
                {user.full_name} • {ROLE_LABELS[user.role]}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => loadBookings(user)}
              className="w-9 h-9 rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-600 cursor-pointer"
              title="Làm mới dữ liệu"
            >
              <RefreshCw className={`w-4 h-4 ${loadingBookings ? 'animate-spin' : ''}`} />
            </button>

            {/* Notifications Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen(!notifOpen)}
                className="w-9 h-9 rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-700 relative cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setNotifOpen(false)}
                  />
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-2xl border border-slate-200 z-50 overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                      <span className="text-sm font-bold text-slate-900">
                        Thông báo ({unreadCount} mới)
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.markAllNotificationsRead();
                            loadNotifications();
                          }}
                          className="text-xs text-sky-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCheck className="w-3.5 h-3.5" /> Đã đọc hết
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                      {notifications.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500">
                          Chưa có thông báo nào.
                        </div>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={async () => {
                              if (!n.is_read) {
                                await api.markNotificationRead(n.id);
                                loadNotifications();
                              }
                              if (n.booking_id) {
                                setSelectedId(n.booking_id);
                                if (!isDriver) setSection('bookings');
                              }
                              setNotifOpen(false);
                            }}
                            className={`w-full text-left p-3.5 hover:bg-slate-50 transition cursor-pointer ${
                              !n.is_read ? 'bg-sky-50/50' : ''
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-bold text-slate-900">{n.title}</span>
                              {!n.is_read && (
                                <span className="w-2 h-2 rounded-full bg-sky-600 shrink-0 mt-1" />
                              )}
                            </div>
                            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                              {n.message}
                            </p>
                            <div className="text-[10px] text-slate-400 mt-1">
                              {formatDateTime(n.created_at)}
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="md:hidden w-9 h-9 rounded-xl border border-slate-200 flex items-center justify-center text-slate-600"
              title="Đăng xuất"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* PAGE BODY */}
        <main className="p-4 sm:p-6 flex-1">
          {/* SECTION: BOOKINGS (Master-Detail on Tablet, List + Drawer on Phone) */}
          {section === 'bookings' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
              {/* Left Master List */}
              <div className="md:col-span-5 space-y-3">
                {/* Search & Filter */}
                <div className="bg-white p-3 rounded-2xl border border-slate-200 space-y-2.5">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Tìm mã đơn, điểm đến, biển số..."
                      className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600"
                    />
                  </div>
                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {[
                      { id: 'all', label: 'Tất cả' },
                      { id: 'pending_any', label: 'Chờ duyệt' },
                      { id: 'approved', label: 'Đã phân xe' },
                      { id: 'in_progress', label: 'Đang chạy' },
                      { id: 'completed', label: 'Hoàn thành' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setStatusFilter(f.id)}
                        className={`px-3 h-8 rounded-lg text-xs font-semibold shrink-0 transition cursor-pointer ${
                          statusFilter === f.id
                            ? 'bg-[#0f4c81] text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Booking Cards */}
                <div className="space-y-2.5">
                  {filteredBookings.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                      Không có đơn đặt xe nào phù hợp.
                    </div>
                  ) : (
                    filteredBookings.map((b) => {
                      const active = selectedBooking?.id === b.id;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => {
                            setSelectedId(b.id);
                            setMobileDetailOpen(true);
                          }}
                          className={`w-full text-left p-4 rounded-2xl border transition cursor-pointer ${
                            active
                              ? 'bg-sky-50/70 border-sky-600 ring-2 ring-sky-600/15'
                              : 'bg-white border-slate-200 hover:border-sky-300'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2 mb-1.5">
                            <span className="text-sm font-extrabold text-[#0f4c81]">{b.code}</span>
                            <StatusBadge status={b.status} urgency={b.urgency} />
                          </div>
                          <div className="text-sm font-bold text-slate-900 line-clamp-1">
                            {b.destination}
                          </div>
                          <div className="text-xs text-slate-600 line-clamp-1 mt-0.5">
                            {b.purpose}
                          </div>
                          <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                            <span>{formatDateTime(b.start_time)}</span>
                            <span className="font-semibold text-slate-700">
                              {b.vehicle_plate ? `Xe ${b.vehicle_plate}` : `${b.passenger_count} người`}
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Detail Panel (Tablet & Desktop) */}
              <div className="hidden md:block md:col-span-7 sticky top-20 max-h-[calc(100vh-6rem)]">
                {selectedBooking ? (
                  <BookingDetailPanel
                    booking={selectedBooking}
                    currentUser={user}
                    onUpdated={handleBookingUpdated}
                    onOpenAssign={(b) => setAssignTarget(b)}
                  />
                ) : (
                  <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500">
                    Chọn một yêu cầu đặt xe ở cột bên trái để xem chi tiết và xử lý.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION: FLEET TIMELINE */}
          {section === 'timeline' && (
            <FleetTimeline
              refreshTrigger={timelineRefresh}
              onSelectBooking={(b) => {
                setSelectedId(b.id);
                setSection('bookings');
                setMobileDetailOpen(true);
              }}
            />
          )}

          {/* SECTION: DRIVER CONSOLE */}
          {section === 'driver' && (
            <DriverView bookings={bookings} onUpdated={handleBookingUpdated} />
          )}

          {/* SECTION: ADMIN & REPORTS */}
          {section === 'admin' && (
            <AdminView
              currentUser={user}
              settings={settings}
              onSettingsUpdated={setSettings}
            />
          )}
        </main>
      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 px-2 pt-1.5 pb-safe flex items-center justify-around">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSection(item.id)}
            className={`flex-1 flex flex-col items-center justify-center py-1 rounded-xl text-[11px] font-semibold relative ${
              section === item.id ? 'text-[#0f4c81]' : 'text-slate-500'
            }`}
          >
            <div className="relative">
              {item.icon}
              {item.badge !== undefined && (
                <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-amber-400 text-slate-900 text-[10px] font-bold flex items-center justify-center">
                  {item.badge}
                </span>
              )}
            </div>
            <span className="mt-0.5 truncate max-w-[84px]">{item.label}</span>
          </button>
        ))}

        {!isDriver && (
          <button
            type="button"
            onClick={() => setShowBookingModal(true)}
            className="flex-1 flex flex-col items-center justify-center py-1 text-[11px] font-bold text-[#0f4c81]"
          >
            <span className="w-9 h-9 -mt-4 rounded-full bg-[#0f4c81] text-white shadow-lg flex items-center justify-center">
              <Plus className="w-5 h-5" />
            </span>
            <span className="mt-0.5">Đặt xe</span>
          </button>
        )}
      </nav>

      {/* MOBILE DETAIL DRAWER */}
      {mobileDetailOpen && selectedBooking && section === 'bookings' && (
        <div className="md:hidden fixed inset-0 z-50 bg-slate-900/50 flex flex-col justify-end">
          <div className="h-[88vh] bg-white rounded-t-3xl overflow-hidden shadow-2xl">
            <BookingDetailPanel
              booking={selectedBooking}
              currentUser={user}
              onUpdated={handleBookingUpdated}
              onOpenAssign={(b) => setAssignTarget(b)}
              onCloseMobile={() => setMobileDetailOpen(false)}
            />
          </div>
        </div>
      )}

      {/* CREATE BOOKING MODAL */}
      {showBookingModal && (
        <BookingModal
          defaultPickup={settings.default_pickup}
          onClose={() => setShowBookingModal(false)}
          onCreated={handleBookingCreated}
        />
      )}

      {/* DISPATCH ASSIGN MODAL */}
      {assignTarget && (
        <AssignModal
          booking={assignTarget}
          onClose={() => setAssignTarget(null)}
          onAssigned={(updated) => {
            setAssignTarget(null);
            handleBookingUpdated(updated);
          }}
        />
      )}
    </div>
  );
}

export default App;
