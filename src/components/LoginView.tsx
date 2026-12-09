import React, { useEffect, useState } from 'react';
import { ArrowLeft, Car, KeyRound, ShieldCheck, Smartphone, Tablet, UserCheck } from 'lucide-react';
import { api } from '../lib/api';
import type { User } from '../types';
import { ROLE_LABELS } from '../types';

interface LoginViewProps {
  onLogin: (token: string, user: User) => void;
  onBack?: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ onLogin, onBack }) => {
  const [identifier, setIdentifier] = useState('DP001');
  const [password, setPassword] = useState('123456');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState<User[]>([]);
  const [showDemo, setShowDemo] = useState(false);

  useEffect(() => {
    api
      .getDemoAccounts()
      .then((res) => setDemoAccounts(res.accounts))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.login(identifier, password);
      onLogin(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập thất bại');
    } finally {
      setLoading(false);
    }
  };

  const quickLogin = async (employeeCode: string) => {
    setIdentifier(employeeCode);
    setPassword('123456');
    setError('');
    setLoading(true);
    try {
      const res = await api.login(employeeCode, '123456');
      onLogin(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập thất bại');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-sky-950 to-slate-900 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-12 bg-white rounded-3xl shadow-2xl overflow-hidden">
        {/* Left Branding Panel */}
        <div className="md:col-span-5 bg-gradient-to-br from-[#0f4c81] to-sky-700 text-white p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-white/15 text-xs font-medium mb-6">
              <ShieldCheck className="w-4 h-4" />
              Chi Cục Chăn Nuôi và Thú y TPHCM
            </div>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center backdrop-blur-sm">
                <Car className="w-7 h-7 text-white" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-bold leading-tight">Ứng dụng đặt xe</h1>
                <p className="text-sky-100 text-xs sm:text-sm">Chi Cục Chăn Nuôi và Thú y TPHCM</p>
              </div>
            </div>
            <p className="text-sky-100 text-sm leading-relaxed mt-4">
              Đặt xe công tác nhanh chóng, phê duyệt minh bạch, theo dõi lịch biểu đội xe và nhật ký hành trình trên mọi thiết bị.
            </p>
          </div>

          <div className="mt-8 pt-6 border-t border-white/15 flex items-center gap-4 text-xs text-sky-100">
            <span className="inline-flex items-center gap-1.5">
              <Smartphone className="w-4 h-4" /> Điện thoại
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Tablet className="w-4 h-4" /> Máy tính bảng
            </span>
          </div>
        </div>

        {/* Right Login Form & Demo Switcher */}
        <div className="md:col-span-7 p-6 sm:p-8">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 hover:text-sky-900 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" /> Quay lại trang Đặt xe nhanh
            </button>
          )}
          <h2 className="text-xl font-bold text-slate-900 mb-1">Đăng nhập Quản lý / Tài xế</h2>
          <p className="text-sm text-slate-500 mb-6">
            Dành cho Trưởng phòng, Điều phối viên, Tài xế và Quản trị viên
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Mã nhân viên / Email / SĐT
              </label>
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="VD: NV001 hoặc tuan.nm@coquan.gov.vn"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-transparent text-sm"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Mật khẩu</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Nhập mật khẩu"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-transparent text-sm"
                required
              />
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-xl bg-[#0f4c81] hover:bg-sky-900 text-white font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
            >
              <KeyRound className="w-4 h-4" />
              {loading ? 'Đang xác thực...' : 'Đăng nhập'}
            </button>
          </form>

          {/* Demo Role Shortcuts (Collapsible) */}
          {demoAccounts.length > 0 && (
            <div className="mt-7 pt-5 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowDemo(!showDemo)}
                className="w-full flex items-center justify-between text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-sky-700" />
                  Tài khoản dùng thử theo vai trò (Mật khẩu mẫu: 123456)
                </span>
                <span className="text-sky-700">{showDemo ? 'Thu gọn' : 'Mở danh sách'}</span>
              </button>
              {showDemo && (
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                  {demoAccounts
                    .filter((acc) => acc.role !== 'staff')
                    .map((acc) => (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => quickLogin(acc.employee_code)}
                        disabled={loading}
                        className="text-left p-2.5 rounded-xl border border-slate-200 hover:border-sky-500 hover:bg-sky-50/60 transition flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-800 truncate">
                            {acc.full_name}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {acc.employee_code} • {acc.department_name || 'Cơ quan'}
                          </div>
                        </div>
                        <span className="shrink-0 px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-semibold">
                          {ROLE_LABELS[acc.role]}
                        </span>
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
