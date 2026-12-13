import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck, User as UserIcon } from 'lucide-react';
import { AppAuthSession } from '../types/pkp';

interface LoginViewProps {
  facilityName: string;
  clusterName: string;
  year: number;
  authReady: boolean;
  onSessionSuccess: (session: AppAuthSession) => void;
  onAdminGoogleLogin: () => Promise<void>;
}

export const LoginView: React.FC<LoginViewProps> = ({
  facilityName,
  clusterName,
  year,
  authReady,
  onSessionSuccess,
  onAdminGoogleLogin,
}) => {
  const [loginTab, setLoginTab] = useState<'staff' | 'admin'>('staff');
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [adminUserId, setAdminUserId] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [adminStatus, setAdminStatus] = useState<{
    loaded: boolean;
    claimed: boolean;
    envConfigured: boolean;
  }>({ loaded: false, claimed: true, envConfigured: false });
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/status')
      .then((res) => res.json())
      .then((data: { claimed?: boolean; envConfigured?: boolean }) => {
        if (!active) return;
        setAdminStatus({
          loaded: true,
          claimed: Boolean(data.claimed),
          envConfigured: Boolean(data.envConfigured),
        });
      })
      .catch(() => {
        if (!active) return;
        setAdminStatus({ loaded: true, claimed: true, envConfigured: false });
      });
    return () => {
      active = false;
    };
  }, []);

  const handleStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmedId = userId.trim();
    if (!trimmedId || !password) {
      setErrorMsg('User ID dan Password wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: trimmedId, password }),
      });
      const data = (await res.json()) as Partial<AppAuthSession> & { error?: string };
      if (!res.ok || !data.token || !data.userId || !data.expiresAt) {
        setErrorMsg(data.error || 'User ID atau Password tidak sesuai.');
        return;
      }
      onSessionSuccess({
        token: data.token,
        userId: data.userId,
        role: 'staff',
        expiresAt: data.expiresAt,
      });
    } catch {
      setErrorMsg('Gagal terhubung ke server autentikasi. Silakan coba lagi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmedAdminId = adminUserId.trim();

    if (!trimmedAdminId || !adminPassword) {
      setErrorMsg('User ID Admin dan Password Admin wajib diisi.');
      return;
    }

    const isClaimFlow = adminStatus.loaded && !adminStatus.claimed && !adminStatus.envConfigured;
    if (isClaimFlow) {
      if (adminPassword.length < 6) {
        setErrorMsg('Password Admin minimal 6 karakter.');
        return;
      }
      if (adminPassword !== adminConfirmPassword) {
        setErrorMsg('Konfirmasi password Admin tidak cocok.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = isClaimFlow ? '/api/admin/claim' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: trimmedAdminId, password: adminPassword }),
      });
      const data = (await res.json()) as Partial<AppAuthSession> & { error?: string };
      if (!res.ok || !data.token || !data.userId || !data.expiresAt) {
        setErrorMsg(data.error || 'Gagal masuk ke Akun Admin.');
        return;
      }
      onSessionSuccess({
        token: data.token,
        userId: data.userId,
        role: 'admin',
        expiresAt: data.expiresAt,
      });
    } catch {
      setErrorMsg('Gagal terhubung ke server autentikasi Admin.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleAdminClick = async () => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await onAdminGoogleLogin();
    } catch {
      setErrorMsg('Login Akun Admin melalui Google dibatalkan atau gagal.');
    } finally {
      setSubmitting(false);
    }
  };

  const isClaimFlow = adminStatus.loaded && !adminStatus.claimed && !adminStatus.envConfigured;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center px-4 py-10">
      <div className="max-w-md w-full mx-auto space-y-6">
        {/* Identity Header */}
        <div className="text-center space-y-1.5">
          <p className="text-xs font-semibold tracking-wide text-teal-800 uppercase">
            Penilaian Kinerja Puskesmas · {year}
          </p>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            {facilityName}
          </h1>
          <p className="text-sm text-slate-600">{clusterName}</p>
        </div>

        {/* Login Card */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          {/* Role Selector Tabs */}
          <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50 text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setLoginTab('staff');
                setErrorMsg(null);
                setShowPassword(false);
              }}
              className={`py-3.5 px-4 flex items-center justify-center gap-2 border-b-2 transition-colors cursor-pointer ${
                loginTab === 'staff'
                  ? 'bg-white border-teal-700 text-teal-800 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserIcon className="w-4 h-4" />
              Login Pengguna
            </button>
            <button
              type="button"
              onClick={() => {
                setLoginTab('admin');
                setErrorMsg(null);
                setShowPassword(false);
              }}
              className={`py-3.5 px-4 flex items-center justify-center gap-2 border-b-2 transition-colors cursor-pointer ${
                loginTab === 'admin'
                  ? 'bg-white border-teal-700 text-teal-800 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              Akun Admin
            </button>
          </div>

          <div className="p-6 sm:p-7">
            {errorMsg && (
              <div
                role="alert"
                className="mb-4 px-3.5 py-2.5 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-md"
              >
                {errorMsg}
              </div>
            )}

            {loginTab === 'staff' ? (
              <form onSubmit={handleStaffSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="login-userid"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    User ID
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-userid"
                      type="text"
                      autoComplete="username"
                      required
                      value={userId}
                      onChange={(e) => setUserId(e.target.value)}
                      placeholder="Masukkan User ID atau email"
                      className="w-full pl-9 pr-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-teal-700 focus:ring-1 focus:ring-teal-700"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan password"
                      className="w-full pl-9 pr-10 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-teal-700 focus:ring-1 focus:ring-teal-700"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Memverifikasi...' : 'Masuk ke Aplikasi'}
                </button>

                <p className="text-xs text-slate-500 leading-relaxed pt-1">
                  Gunakan User ID dan Password dari Tata Usaha / Admin Puskesmas Kebonagung.
                </p>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                    <KeyRound className="w-4 h-4 text-teal-700 shrink-0" />
                    <span>
                      {isClaimFlow
                        ? 'Aktivasi Akun Admin Pertama Kali'
                        : 'Login Akun Admin Mandiri'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {isClaimFlow
                      ? 'Buat User ID dan Password Admin Anda sendiri untuk mengelola akun pengguna tanpa ketergantungan Google/Firebase.'
                      : 'Masuk dengan User ID dan Password Admin untuk mengubah User ID dan Password pengguna.'}
                  </p>
                </div>

                <form onSubmit={handleAdminSubmit} className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="admin-login-userid"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      User ID Admin
                    </label>
                    <input
                      id="admin-login-userid"
                      type="text"
                      autoComplete="username"
                      required
                      value={adminUserId}
                      onChange={(e) => setAdminUserId(e.target.value)}
                      placeholder="Contoh: admin.kebonagung"
                      className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-teal-700 focus:ring-1 focus:ring-teal-700"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="admin-login-password"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      {isClaimFlow ? 'Buat Password Admin (minimal 6 karakter)' : 'Password Admin'}
                    </label>
                    <div className="relative">
                      <input
                        id="admin-login-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={isClaimFlow ? 'new-password' : 'current-password'}
                        required
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        placeholder="Masukkan password Admin"
                        className="w-full pl-3 pr-10 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-teal-700 focus:ring-1 focus:ring-teal-700"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isClaimFlow && (
                    <div>
                      <label
                        htmlFor="admin-claim-confirm"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Ulangi Password Admin
                      </label>
                      <input
                        id="admin-claim-confirm"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        value={adminConfirmPassword}
                        onChange={(e) => setAdminConfirmPassword(e.target.value)}
                        placeholder="Ketik ulang password Admin"
                        className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-teal-700 focus:ring-1 focus:ring-teal-700"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {submitting
                      ? 'Memproses...'
                      : isClaimFlow
                        ? 'Aktifkan & Masuk Akun Admin'
                        : 'Masuk Akun Admin'}
                  </button>
                </form>

                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <p className="text-[11px] text-slate-500 text-center">
                    Opsional: gunakan akun Google Admin apabila sinkronisasi Firebase aktif
                  </p>
                  <button
                    type="button"
                    disabled={!authReady || submitting}
                    onClick={() => void handleGoogleAdminClick()}
                    className="w-full py-2 px-4 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    Masuk dengan Google Admin
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
