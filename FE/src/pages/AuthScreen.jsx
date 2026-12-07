import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  HeartPulse,
  KeyRound,
  Leaf,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from 'lucide-react';
import { authApi, authService, normalizeRole } from '../api';

export const AuthScreen = ({ onLoginSuccess }) => {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [name, setName] = useState('');
  const [role, setRole] = useState('Mod');
  const [inviteCode, setInviteCode] = useState('');

  const [otpPending, setOtpPending] = useState(false);
  const [pendingEmail, setPendingEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpNotice, setOtpNotice] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setOtpNotice('');

    if (otpPending) {
      if (!otpCode.trim()) {
        setError('Vui lòng nhập mã OTP 6 số đã gửi về email.');
        return;
      }
      setIsLoading(true);
      try {
        const res = await authService.verifyCode({
          email: pendingEmail,
          otpCode: otpCode.trim(),
        });
        const user = res?.user;
        const normalized = normalizeRole(user?.role);
        if (normalized !== 'SuperAdmin' && normalized !== 'Mod') {
          setError('Chỉ tài khoản SuperAdmin và Mod mới được phép truy cập Cổng Quản trị.');
          return;
        }
        onLoginSuccess({ ...user, role: normalized });
      } catch (err) {
        setError(err.message || 'Mã OTP không hợp lệ hoặc đã hết hạn.');
      } finally {
        setIsLoading(false);
      }
      return;
    }

    if (isLogin) {
      if (!email.trim() || !password) {
        setError('Vui lòng nhập đầy đủ email và mật khẩu.');
        return;
      }
    } else {
      if (!name.trim() || !email.trim() || !password || !inviteCode.trim()) {
        setError('Vui lòng điền đầy đủ họ tên, email, mật khẩu và mã mời xác thực.');
        return;
      }
    }

    setIsLoading(true);
    try {
      const data = isLogin
        ? await authApi.login(email.trim(), password, true)
        : await authApi.register({
            name: name.trim(),
            email: email.trim(),
            password,
            role,
            inviteCode: inviteCode.trim(),
          });

      if (!isLogin && (data?.requiresVerification || data?.status === 'pending' || !data?.token)) {
        setOtpPending(true);
        setPendingEmail(data?.email || email.trim().toLowerCase());
        setOtpCode('');
        setOtpNotice(
          data?.codeSent === false
            ? 'Mã OTP trước đó vẫn còn hiệu lực. Vui lòng kiểm tra email và nhập mã.'
            : 'Đã gửi mã xác thực OTP 6 số tới email công việc của bạn.'
        );
        return;
      }

      const user = data?.user;
      const normalized = normalizeRole(user?.role);
      if (normalized !== 'SuperAdmin' && normalized !== 'Mod') {
        setError('Chỉ tài khoản SuperAdmin và Mod mới được phép truy cập Cổng Quản trị.');
        return;
      }

      onLoginSuccess(user);
    } catch (err) {
      setError(err.message || 'Xác thực không thành công. Vui lòng kiểm tra lại thông tin.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (!pendingEmail || isLoading) return;
    setError('');
    setOtpNotice('');
    setIsLoading(true);
    try {
      await authService.resendCode({ email: pendingEmail });
      setOtpNotice('Đã gửi lại mã OTP mới tới email của bạn.');
    } catch (err) {
      setError(err.message || 'Chưa thể gửi lại mã OTP lúc này.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen w-full flex antialiased"
      style={{
        backgroundColor: '#f6f4ed',
        color: '#203b2c',
        fontFamily: "'Be Vietnam Pro', 'Plus Jakarta Sans', system-ui, sans-serif",
      }}
    >
      {/* Left Branding Panel */}
      <div
        className="hidden lg:flex lg:w-[52%] relative overflow-hidden border-r"
        style={{ backgroundColor: '#eff3e8', borderColor: '#dde4d5' }}
      >
        <div className="relative z-10 flex flex-col justify-between h-full p-12 lg:p-16">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: '#2b543c', color: '#fffefa' }}
            >
              <Leaf className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <span className="font-bold text-xl tracking-tight block leading-none">
                VeggieAI
              </span>
              <span className="text-[11px] uppercase tracking-[0.14em]" style={{ color: '#616d5e' }}>
                Operations Portal
              </span>
            </div>
          </div>

          <div className="max-w-xl space-y-5">
            <span
              className="inline-block px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-widest border"
              style={{
                backgroundColor: '#d9ed94',
                color: '#203b2c',
                borderColor: '#dde4d5',
              }}
            >
              Cổng Quản trị &amp; Điều phối Nội bộ
            </span>
            <h1
              className="text-4xl xl:text-[44px] font-semibold leading-tight"
              style={{ fontFamily: "'Lora', 'Be Vietnam Pro', serif", color: '#203b2c' }}
            >
              Nền tảng Quản trị Thực dưỡng Thuần Chay
            </h1>
            <p className="text-base leading-relaxed" style={{ color: '#616d5e' }}>
              Phân tách rõ ràng giữa <b style={{ color: '#203b2c' }}>SuperAdmin</b> (quản trị hệ thống, tài khoản, phân quyền, cấu hình) và{' '}
              <b style={{ color: '#203b2c' }}>Mod</b> (vận hành nội dung, vi chất, kiểm duyệt và dữ liệu dinh dưỡng).
            </p>
          </div>

          <div
            className="rounded-2xl overflow-hidden border aspect-[16/8]"
            style={{ borderColor: '#dde4d5', backgroundColor: '#fffefa' }}
          >
            <img
              src="/images/brand/veggie-kitchen.webp"
              alt="VeggieAI Botanical Kitchen"
              className="w-full h-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </div>
        </div>
      </div>

      {/* Right Auth Form */}
      <div
        className="w-full lg:w-[48%] flex items-center justify-center p-6 sm:p-12 xl:p-16"
        style={{ backgroundColor: '#fffefa' }}
      >
        <div className="w-full max-w-md">
          <div className="lg:hidden flex items-center gap-2.5 mb-8">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: '#2b543c', color: '#fffefa' }}
            >
              <Leaf className="w-4 h-4" aria-hidden="true" />
            </div>
            <span className="font-bold text-lg tracking-tight">VeggieAI Management</span>
          </div>

          <div className="mb-7 space-y-2">
            <span
              className="inline-block px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider"
              style={{ backgroundColor: '#e8efdf', color: '#2b543c' }}
            >
              Web Admin Portal • Nội bộ
            </span>
            <h2
              className="text-2xl sm:text-3xl font-semibold tracking-tight"
              style={{ fontFamily: "'Lora', 'Be Vietnam Pro', serif", color: '#203b2c' }}
            >
              {otpPending
                ? 'Xác thực mã OTP'
                : isLogin
                ? 'Đăng nhập Cổng Quản trị'
                : 'Kích hoạt tài khoản quản trị'}
            </h2>
            <p className="text-sm leading-relaxed" style={{ color: '#616d5e' }}>
              {otpPending
                ? `Nhập mã 6 số đã gửi tới ${pendingEmail}.`
                : isLogin
                ? 'Cổng Web này dành riêng cho SuperAdmin và Mod. Tài khoản hội viên sử dụng trên Cổng Người dùng VeggieAI.'
                : 'Yêu cầu mã mời nội bộ được xác thực trực tiếp từ máy chủ.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-xl border flex items-start gap-2.5"
                style={{
                  backgroundColor: '#fde8e4',
                  borderColor: '#f5c2ba',
                  color: '#b42318',
                }}
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <p className="text-[13px] font-medium leading-relaxed">{error}</p>
              </div>
            )}

            {otpNotice && (
              <div
                role="status"
                className="p-3.5 rounded-xl border text-[13px] font-medium"
                style={{
                  backgroundColor: '#e8efdf',
                  borderColor: '#dde4d5',
                  color: '#203b2c',
                }}
              >
                {otpNotice}
              </div>
            )}

            {otpPending ? (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-[13px] font-semibold block">Mã OTP (6 chữ số)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-full h-12 px-4 rounded-xl border text-center text-xl tracking-[0.4em] font-mono font-bold focus:outline-none"
                    style={{
                      backgroundColor: '#fffefa',
                      borderColor: '#dde4d5',
                      color: '#203b2c',
                    }}
                    placeholder="••••••"
                  />
                </div>
                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={handleResendOtp}
                    disabled={isLoading}
                    className="font-semibold hover:underline cursor-pointer disabled:opacity-50"
                    style={{ color: '#2b543c' }}
                  >
                    Gửi lại mã OTP
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOtpPending(false);
                      setOtpCode('');
                      setError('');
                      setOtpNotice('');
                    }}
                    className="font-medium hover:underline cursor-pointer"
                    style={{ color: '#616d5e' }}
                  >
                    Đổi thông tin đăng ký
                  </button>
                </div>
              </div>
            ) : (
              <>
                {!isLogin && (
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <label className="text-[13px] font-semibold block">
                        Họ và tên hiển thị
                      </label>
                      <div className="relative">
                        <User
                          className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                          style={{ color: '#616d5e' }}
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          className="w-full h-11 pl-10 pr-4 rounded-xl border text-sm focus:outline-none"
                          style={{
                            backgroundColor: '#fffefa',
                            borderColor: '#dde4d5',
                            color: '#203b2c',
                          }}
                          placeholder="Nhập họ và tên"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[13px] font-semibold block">
                        Vai trò quản trị
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => setRole('Mod')}
                          className="flex flex-col items-center justify-center p-3 rounded-xl border-2 transition-all cursor-pointer"
                          style={{
                            borderColor: role === 'Mod' ? '#2b543c' : '#dde4d5',
                            backgroundColor: role === 'Mod' ? '#e8efdf' : '#fffefa',
                            color: role === 'Mod' ? '#203b2c' : '#616d5e',
                          }}
                        >
                          <HeartPulse className="w-5 h-5 mb-1" aria-hidden="true" />
                          <span className="text-[13px] font-bold">Mod (Vận hành)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setRole('SuperAdmin')}
                          className="flex flex-col items-center justify-center p-3 rounded-xl border-2 transition-all cursor-pointer"
                          style={{
                            borderColor: role === 'SuperAdmin' ? '#2b543c' : '#dde4d5',
                            backgroundColor: role === 'SuperAdmin' ? '#e8efdf' : '#fffefa',
                            color: role === 'SuperAdmin' ? '#203b2c' : '#616d5e',
                          }}
                        >
                          <ShieldCheck className="w-5 h-5 mb-1" aria-hidden="true" />
                          <span className="text-[13px] font-bold">SuperAdmin</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-[13px] font-semibold">
                          Mã mời xác thực (Invite Code)
                        </label>
                        <span className="text-[11px] font-bold" style={{ color: '#b42318' }}>
                          BẮT BUỘC
                        </span>
                      </div>
                      <div className="relative">
                        <KeyRound
                          className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                          style={{ color: '#616d5e' }}
                          aria-hidden="true"
                        />
                        <input
                          type="password"
                          value={inviteCode}
                          onChange={(e) => setInviteCode(e.target.value)}
                          className="w-full h-11 pl-10 pr-4 rounded-xl border text-sm font-mono focus:outline-none"
                          style={{
                            backgroundColor: '#fffefa',
                            borderColor: '#dde4d5',
                            color: '#203b2c',
                          }}
                          placeholder="Nhập mã mời được cấp"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-[13px] font-semibold block">Email công việc</label>
                  <div className="relative">
                    <Mail
                      className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                      style={{ color: '#616d5e' }}
                      aria-hidden="true"
                    />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full h-11 pl-10 pr-4 rounded-xl border text-sm focus:outline-none"
                      style={{
                        backgroundColor: '#fffefa',
                        borderColor: '#dde4d5',
                        color: '#203b2c',
                      }}
                      placeholder="name@veggie.vn"
                      autoComplete="email"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[13px] font-semibold block">Mật khẩu</label>
                  <div className="relative">
                    <Lock
                      className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                      style={{ color: '#616d5e' }}
                      aria-hidden="true"
                    />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full h-11 pl-10 pr-11 rounded-xl border text-sm focus:outline-none"
                      style={{
                        backgroundColor: '#fffefa',
                        borderColor: '#dde4d5',
                        color: '#203b2c',
                      }}
                      placeholder="••••••••"
                      autoComplete={isLogin ? 'current-password' : 'new-password'}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 cursor-pointer"
                      style={{ color: '#616d5e' }}
                    >
                      {showPassword ? (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full h-11 mt-2 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-opacity disabled:opacity-60 cursor-pointer"
              style={{ backgroundColor: '#2b543c', color: '#fffefa' }}
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Đang xác thực...</span>
                </>
              ) : (
                <>
                  <span>
                    {otpPending
                      ? 'Xác thực OTP & Kích hoạt'
                      : isLogin
                      ? 'Đăng nhập'
                      : 'Kích hoạt tài khoản'}
                  </span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </>
              )}
            </button>
          </form>

          <div className="mt-6 text-center text-sm" style={{ color: '#616d5e' }}>
            {isLogin ? 'Có mã mời nội bộ?' : 'Đã có tài khoản quản trị?'}{' '}
            <button
              type="button"
              onClick={() => {
                setIsLogin(!isLogin);
                setOtpPending(false);
                setOtpCode('');
                setOtpNotice('');
                setError('');
              }}
              className="font-bold hover:underline cursor-pointer"
              style={{ color: '#2b543c' }}
            >
              {isLogin ? 'Đăng ký bằng mã mời' : 'Quay lại đăng nhập'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
