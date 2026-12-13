import React, { useCallback, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Plus,
  ShieldCheck,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AppAuthSession, StaffAccountSummary } from '../types/pkp';

interface AdminAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  firebaseUser: User | null;
  authSession: AppAuthSession | null;
  isAdmin: boolean;
  onSessionElevated: (session: AppAuthSession) => void;
  onGoogleAdminSignIn: () => Promise<void>;
  onSignOutAll: () => Promise<void>;
  onCredentialsUpdated: (newUserId: string) => void;
}

export const AdminAccountModal: React.FC<AdminAccountModalProps> = ({
  isOpen,
  onClose,
  firebaseUser,
  authSession,
  isAdmin,
  onSessionElevated,
  onGoogleAdminSignIn,
  onSignOutAll,
  onCredentialsUpdated,
}) => {
  const [adminTab, setAdminTab] = useState<'staff' | 'self'>('staff');
  const [staffAccounts, setStaffAccounts] = useState<StaffAccountSummary[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [nextStaffUserId, setNextStaffUserId] = useState<string>('');
  const [nextStaffLabel, setNextStaffLabel] = useState<string>('');
  const [staffNewPassword, setStaffNewPassword] = useState<string>('');
  const [staffConfirmPassword, setStaffConfirmPassword] = useState<string>('');

  // Create new employee account form state
  const [showCreateStaff, setShowCreateStaff] = useState(false);
  const [createUserId, setCreateUserId] = useState('');
  const [createLabel, setCreateLabel] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [createConfirmPassword, setCreateConfirmPassword] = useState('');

  const [currentAdminUserId, setCurrentAdminUserId] = useState<string>('');
  const [nextAdminUserId, setNextAdminUserId] = useState<string>('');
  const [adminNewPassword, setAdminNewPassword] = useState<string>('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState<string>('');
  const [adminEnvManaged, setAdminEnvManaged] = useState(false);

  // Elevation form for staff users switching to standalone Admin inside the modal
  const [elevateUserId, setElevateUserId] = useState('');
  const [elevatePassword, setElevatePassword] = useState('');
  const [elevateConfirmPassword, setElevateConfirmPassword] = useState('');
  const [adminClaimed, setAdminClaimed] = useState(true);

  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const getAdminBearerToken = useCallback(async (): Promise<string | null> => {
    if (authSession?.role === 'admin' && authSession.token) {
      return authSession.token;
    }
    if (firebaseUser) {
      return firebaseUser.getIdToken();
    }
    return null;
  }, [authSession, firebaseUser]);

  const selectAccountForEdit = useCallback((account: StaffAccountSummary) => {
    setSelectedAccountId(account.id);
    setNextStaffUserId(account.userId);
    setNextStaffLabel(account.label);
    setStaffNewPassword('');
    setStaffConfirmPassword('');
    setShowCreateStaff(false);
  }, []);

  const loadCredentials = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const token = await getAdminBearerToken();
      if (!token) {
        setErrorMsg('Sesi autentikasi Admin tidak ditemukan.');
        return;
      }
      const res = await fetch('/api/admin/credentials', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as {
        userId?: string;
        updatedAt?: string;
        updatedBy?: string;
        staffAccounts?: StaffAccountSummary[];
        adminUserId?: string;
        adminEnvManaged?: boolean;
        error?: string;
      };
      if (!res.ok || (!data.userId && !data.staffAccounts?.length)) {
        setErrorMsg(data.error || 'Gagal memuat informasi akun pengguna.');
        return;
      }

      const list: StaffAccountSummary[] =
        Array.isArray(data.staffAccounts) && data.staffAccounts.length > 0
          ? data.staffAccounts
          : [
              {
                id: 'staff-tu',
                userId: data.userId ?? '',
                label: 'Tata Usaha / Umum',
                updatedAt: data.updatedAt ?? new Date().toISOString(),
                updatedBy: data.updatedBy ?? 'system',
              },
            ];

      setStaffAccounts(list);
      const preferred =
        list.find((acc) => acc.id === selectedAccountId) ?? list[0];
      if (preferred) {
        selectAccountForEdit(preferred);
      }

      setCurrentAdminUserId(data.adminUserId ?? '');
      setNextAdminUserId(data.adminUserId ?? '');
      setAdminEnvManaged(Boolean(data.adminEnvManaged));
    } catch {
      setErrorMsg('Gagal menghubungi server untuk membaca kredensial.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, getAdminBearerToken, selectedAccountId, selectAccountForEdit]);

  useEffect(() => {
    if (!isOpen) return;
    setSuccessMsg(null);
    setErrorMsg(null);
    setStaffNewPassword('');
    setStaffConfirmPassword('');
    setAdminNewPassword('');
    setAdminConfirmPassword('');
    setElevatePassword('');
    setElevateConfirmPassword('');
    setCreateUserId('');
    setCreateLabel('');
    setCreatePassword('');
    setCreateConfirmPassword('');
    setShowCreateStaff(false);
    setShowPassword(false);

    if (isAdmin) {
      void loadCredentials();
    } else {
      fetch('/api/admin/status')
        .then((r) => r.json())
        .then((data: { claimed?: boolean; envConfigured?: boolean }) => {
          setAdminClaimed(Boolean(data.claimed || data.envConfigured));
        })
        .catch(() => {
          setAdminClaimed(true);
        });
    }
  }, [isOpen, isAdmin, loadCredentials]);

  if (!isOpen) return null;

  const selectedAccount =
    staffAccounts.find((a) => a.id === selectedAccountId) ?? staffAccounts[0] ?? null;

  const handleSaveStaffCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const trimmedUserId = nextStaffUserId.trim().toLowerCase();
    if (trimmedUserId.length < 3) {
      setErrorMsg('User ID baru minimal 3 karakter.');
      return;
    }
    if (staffNewPassword && staffNewPassword.length < 6) {
      setErrorMsg('Password baru minimal 6 karakter.');
      return;
    }
    if (staffNewPassword !== staffConfirmPassword) {
      setErrorMsg('Konfirmasi password tidak cocok.');
      return;
    }

    setSaving(true);
    try {
      const token = await getAdminBearerToken();
      if (!token) {
        setErrorMsg('Sesi Admin tidak valid.');
        return;
      }
      const res = await fetch('/api/admin/credentials', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          accountId: selectedAccount?.id,
          userId: trimmedUserId,
          label: nextStaffLabel.trim() || undefined,
          newPassword: staffNewPassword || undefined,
        }),
      });
      const data = (await res.json()) as {
        id?: string;
        userId?: string;
        label?: string;
        updatedAt?: string;
        updatedBy?: string;
        passwordUpdated?: boolean;
        error?: string;
      };
      if (!res.ok || !data.userId) {
        setErrorMsg(data.error || 'Gagal memperbarui User ID dan Password.');
        return;
      }

      setStaffAccounts((prev) =>
        prev.map((acc) =>
          acc.id === (data.id ?? selectedAccount?.id)
            ? {
                ...acc,
                userId: data.userId!,
                label: data.label ?? acc.label,
                updatedAt: data.updatedAt ?? acc.updatedAt,
                updatedBy: data.updatedBy ?? acc.updatedBy,
              }
            : acc,
        ),
      );
      setNextStaffUserId(data.userId);
      if (data.label) setNextStaffLabel(data.label);
      setStaffNewPassword('');
      setStaffConfirmPassword('');
      setSuccessMsg(
        data.passwordUpdated
          ? `User ID (${data.userId}) dan Password akun berhasil diperbarui.`
          : `User ID akun berhasil diperbarui menjadi ${data.userId}.`,
      );
      onCredentialsUpdated(data.userId);
    } catch {
      setErrorMsg('Gagal menyimpan perubahan ke server.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateStaffAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const trimmedUserId = createUserId.trim().toLowerCase();
    if (trimmedUserId.length < 3) {
      setErrorMsg('User ID karyawan minimal 3 karakter.');
      return;
    }
    if (createPassword.length < 6) {
      setErrorMsg('Password karyawan minimal 6 karakter.');
      return;
    }
    if (createPassword !== createConfirmPassword) {
      setErrorMsg('Konfirmasi password karyawan tidak cocok.');
      return;
    }

    setSaving(true);
    try {
      const token = await getAdminBearerToken();
      if (!token) {
        setErrorMsg('Sesi Admin tidak valid.');
        return;
      }
      const res = await fetch('/api/admin/staff-accounts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          userId: trimmedUserId,
          label: createLabel.trim() || 'Karyawan Pengisi Data',
          password: createPassword,
        }),
      });
      const data = (await res.json()) as {
        account?: StaffAccountSummary;
        error?: string;
      };
      if (!res.ok || !data.account) {
        setErrorMsg(data.error || 'Gagal membuat akun karyawan baru.');
        return;
      }

      setStaffAccounts((prev) => [...prev, data.account!]);
      selectAccountForEdit(data.account);
      setCreateUserId('');
      setCreateLabel('');
      setCreatePassword('');
      setCreateConfirmPassword('');
      setSuccessMsg(`Akun karyawan baru (${data.account.userId}) berhasil dibuat.`);
      onCredentialsUpdated(data.account.userId);
    } catch {
      setErrorMsg('Gagal menghubungi server untuk membuat akun karyawan.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStaffAccount = async (account: StaffAccountSummary) => {
    if (staffAccounts.length <= 1) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setSaving(true);
    try {
      const token = await getAdminBearerToken();
      if (!token) {
        setErrorMsg('Sesi Admin tidak valid.');
        return;
      }
      const res = await fetch(`/api/admin/staff-accounts/${encodeURIComponent(account.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Gagal menghapus akun karyawan.');
        return;
      }

      const remaining = staffAccounts.filter((a) => a.id !== account.id);
      setStaffAccounts(remaining);
      if (remaining[0]) {
        selectAccountForEdit(remaining[0]);
      }
      setSuccessMsg(`Akun ${account.userId} berhasil dihapus.`);
    } catch {
      setErrorMsg('Gagal menghubungi server saat menghapus akun.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSelfAdminCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const trimmedAdminId = nextAdminUserId.trim().toLowerCase();
    if (trimmedAdminId.length < 3) {
      setErrorMsg('User ID Admin minimal 3 karakter.');
      return;
    }
    if (adminNewPassword && adminNewPassword.length < 6) {
      setErrorMsg('Password Admin baru minimal 6 karakter.');
      return;
    }
    if (adminNewPassword !== adminConfirmPassword) {
      setErrorMsg('Konfirmasi password Admin tidak cocok.');
      return;
    }

    setSaving(true);
    try {
      const token = await getAdminBearerToken();
      if (!token) {
        setErrorMsg('Sesi Admin tidak valid.');
        return;
      }
      const res = await fetch('/api/admin/self-credentials', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          userId: trimmedAdminId,
          newPassword: adminNewPassword || undefined,
        }),
      });
      const data = (await res.json()) as {
        userId?: string;
        token?: string;
        expiresAt?: number;
        passwordUpdated?: boolean;
        error?: string;
      };
      if (!res.ok || !data.userId) {
        setErrorMsg(data.error || 'Gagal memperbarui kredensial Admin.');
        return;
      }

      if (data.token && data.expiresAt && authSession?.role === 'admin') {
        onSessionElevated({
          token: data.token,
          userId: data.userId,
          role: 'admin',
          expiresAt: data.expiresAt,
        });
      }

      setCurrentAdminUserId(data.userId);
      setNextAdminUserId(data.userId);
      setAdminNewPassword('');
      setAdminConfirmPassword('');
      setSuccessMsg(
        data.passwordUpdated
          ? `User ID Admin (${data.userId}) dan Password Admin berhasil diperbarui.`
          : `User ID Admin berhasil diperbarui menjadi ${data.userId}.`,
      );
    } catch {
      setErrorMsg('Gagal menyimpan perubahan akun Admin ke server.');
    } finally {
      setSaving(false);
    }
  };

  const handleElevateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmed = elevateUserId.trim();
    if (!trimmed || !elevatePassword) {
      setErrorMsg('User ID Admin dan Password Admin wajib diisi.');
      return;
    }
    if (!adminClaimed && elevatePassword !== elevateConfirmPassword) {
      setErrorMsg('Konfirmasi password Admin tidak cocok.');
      return;
    }

    setSaving(true);
    try {
      const endpoint = adminClaimed ? '/api/admin/login' : '/api/admin/claim';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: trimmed, password: elevatePassword }),
      });
      const data = (await res.json()) as Partial<AppAuthSession> & { error?: string };
      if (!res.ok || !data.token || !data.userId || !data.expiresAt) {
        setErrorMsg(data.error || 'Gagal masuk ke Akun Admin.');
        return;
      }
      onSessionElevated({
        token: data.token,
        userId: data.userId,
        role: 'admin',
        expiresAt: data.expiresAt,
      });
      setSuccessMsg(`Berhasil masuk sebagai Admin (${data.userId}).`);
    } catch {
      setErrorMsg('Gagal menghubungi server autentikasi Admin.');
    } finally {
      setSaving(false);
    }
  };

  const activeIdentityLabel =
    authSession?.role === 'admin'
      ? `Admin (${authSession.userId})`
      : firebaseUser?.email || authSession?.userId || 'Sesi Aktif';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-account-title"
        className="bg-white border border-slate-200 rounded-xl max-w-xl w-full shadow-xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {isAdmin ? (
              <ShieldCheck className="w-5 h-5 text-teal-700" />
            ) : (
              <UserIcon className="w-5 h-5 text-teal-700" />
            )}
            <div>
              <h2 id="admin-account-title" className="text-base font-semibold text-slate-900">
                {isAdmin ? 'Akun Admin — Kelola Akun & Password' : 'Informasi Akun Pengguna'}
              </h2>
              <p className="text-xs text-slate-500">{activeIdentityLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela akun"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isAdmin && (
          <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50 text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setAdminTab('staff');
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
              className={`py-2.5 px-4 border-b-2 transition-colors cursor-pointer ${
                adminTab === 'staff'
                  ? 'bg-white border-teal-700 text-teal-800 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Akun Karyawan & Staff ({staffAccounts.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setAdminTab('self');
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
              className={`py-2.5 px-4 border-b-2 transition-colors cursor-pointer ${
                adminTab === 'self'
                  ? 'bg-white border-teal-700 text-teal-800 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Akun Admin Mandiri
            </button>
          </div>
        )}

        <div className="p-6 space-y-5 max-h-[78vh] overflow-y-auto">
          {errorMsg && (
            <div className="px-3.5 py-2.5 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-md">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div className="px-3.5 py-2.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {isAdmin ? (
            adminTab === 'staff' ? (
              <div className="space-y-4">
                {/* Daftar Akun Staff & Karyawan */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700">
                      Daftar Akun Pengisi Data
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowCreateStaff((prev) => !prev);
                        setErrorMsg(null);
                        setSuccessMsg(null);
                      }}
                      className="px-2.5 py-1 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {showCreateStaff ? 'Batal Tambah' : 'Tambah Akun Karyawan'}
                    </button>
                  </div>

                  <div className="border border-slate-200 rounded-md divide-y divide-slate-200 bg-slate-50/50">
                    {loading ? (
                      <div className="px-3.5 py-3 text-xs text-slate-500">
                        Memuat daftar akun...
                      </div>
                    ) : (
                      staffAccounts.map((acc) => {
                        const isSelected = !showCreateStaff && acc.id === selectedAccount?.id;
                        return (
                          <div
                            key={acc.id}
                            className={`px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                              isSelected ? 'bg-teal-50/80' : 'hover:bg-white'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setErrorMsg(null);
                                setSuccessMsg(null);
                                selectAccountForEdit(acc);
                              }}
                              className="flex-1 text-left cursor-pointer min-w-0"
                            >
                              <div className="font-mono-num text-xs font-semibold text-slate-900 truncate">
                                {acc.userId}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {acc.label || 'Pengisi Data'}
                              </div>
                            </button>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setErrorMsg(null);
                                  setSuccessMsg(null);
                                  selectAccountForEdit(acc);
                                }}
                                className={`px-2 py-1 text-[11px] font-medium rounded border cursor-pointer ${
                                  isSelected
                                    ? 'bg-teal-700 text-white border-teal-700'
                                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                                }`}
                              >
                                {isSelected ? 'Dipilih' : 'Ubah'}
                              </button>
                              {staffAccounts.length > 1 && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void handleDeleteStaffAccount(acc)}
                                  aria-label={`Hapus akun ${acc.userId}`}
                                  className="p-1 text-slate-400 hover:text-rose-700 rounded cursor-pointer disabled:opacity-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {showCreateStaff ? (
                  <form
                    onSubmit={handleCreateStaffAccount}
                    className="space-y-3.5 pt-2 border-t border-slate-200"
                  >
                    <div className="text-xs font-semibold text-slate-900">
                      Buat Akun Karyawan Baru
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="create-staff-userid"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          User ID Baru
                        </label>
                        <input
                          id="create-staff-userid"
                          type="text"
                          required
                          value={createUserId}
                          onChange={(e) => setCreateUserId(e.target.value)}
                          placeholder="Contoh: kluster2"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="create-staff-label"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Bagian / Keterangan
                        </label>
                        <input
                          id="create-staff-label"
                          type="text"
                          value={createLabel}
                          onChange={(e) => setCreateLabel(e.target.value)}
                          placeholder="Karyawan Pengisi Data"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="create-staff-password"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Password Awal (minimal 6 karakter)
                      </label>
                      <div className="relative">
                        <input
                          id="create-staff-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          value={createPassword}
                          onChange={(e) => setCreatePassword(e.target.value)}
                          placeholder="Minimal 6 karakter"
                          className="w-full pl-3 pr-10 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="create-staff-confirm"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Ulangi Password Awal
                      </label>
                      <input
                        id="create-staff-confirm"
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={createConfirmPassword}
                        onChange={(e) => setCreateConfirmPassword(e.target.value)}
                        placeholder="Ketik ulang password"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => void onSignOutAll()}
                        className="px-3.5 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Keluar Akun
                      </button>
                      <button
                        type="submit"
                        disabled={saving}
                        className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {saving ? 'Menyimpan...' : 'Buat Akun Karyawan'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <form
                    onSubmit={handleSaveStaffCredentials}
                    className="space-y-3.5 pt-2 border-t border-slate-200"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-semibold text-slate-900">
                        Ubah Akun: {selectedAccount?.userId || '—'}
                      </span>
                      {selectedAccount?.updatedAt && (
                        <span className="font-mono-num text-[11px]">
                          Diperbarui:{' '}
                          {new Intl.DateTimeFormat('id-ID', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          }).format(new Date(selectedAccount.updatedAt))}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="admin-next-userid"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          User ID
                        </label>
                        <input
                          id="admin-next-userid"
                          type="text"
                          required
                          value={nextStaffUserId}
                          onChange={(e) => setNextStaffUserId(e.target.value)}
                          placeholder="kluster1"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="admin-next-label"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Bagian / Keterangan
                        </label>
                        <input
                          id="admin-next-label"
                          type="text"
                          value={nextStaffLabel}
                          onChange={(e) => setNextStaffLabel(e.target.value)}
                          placeholder="Karyawan Pengisi Data"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="admin-new-password"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Password Baru (kosongkan jika tidak diganti)
                      </label>
                      <div className="relative">
                        <input
                          id="admin-new-password"
                          type={showPassword ? 'text' : 'password'}
                          value={staffNewPassword}
                          onChange={(e) => setStaffNewPassword(e.target.value)}
                          placeholder="Minimal 6 karakter"
                          className="w-full pl-3 pr-10 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {staffNewPassword.length > 0 && (
                      <div>
                        <label
                          htmlFor="admin-confirm-password"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Ulangi Password Baru
                        </label>
                        <input
                          id="admin-confirm-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          value={staffConfirmPassword}
                          onChange={(e) => setStaffConfirmPassword(e.target.value)}
                          placeholder="Ketik ulang password baru"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                        />
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => void onSignOutAll()}
                        className="px-3.5 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Keluar Akun
                      </button>
                      <button
                        type="submit"
                        disabled={saving || loading || !selectedAccount}
                        className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {saving ? 'Menyimpan...' : 'Simpan Perubahan Akun'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : (
              <form onSubmit={handleSaveSelfAdminCredentials} className="space-y-4">
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">User ID Admin Saat Ini:</span>
                    <span className="font-mono-num font-semibold text-slate-900">
                      {loading ? 'Memuat...' : currentAdminUserId || 'Belum diatur'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Akun Admin Mandiri memungkinkan Anda login sebagai Admin tanpa memerlukan akun Google/Firebase.
                  </p>
                </div>

                {adminEnvManaged ? (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-3">
                    Password Admin saat ini dikelola melalui Environment Secrets (`PKP_ADMIN_PASSWORD`).
                  </p>
                ) : (
                  <>
                    <div>
                      <label
                        htmlFor="admin-self-userid"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        User ID Admin
                      </label>
                      <input
                        id="admin-self-userid"
                        type="text"
                        required
                        value={nextAdminUserId}
                        onChange={(e) => setNextAdminUserId(e.target.value)}
                        placeholder="admin.kebonagung"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="admin-self-password"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Password Admin Baru (kosongkan jika tidak diganti)
                      </label>
                      <div className="relative">
                        <input
                          id="admin-self-password"
                          type={showPassword ? 'text' : 'password'}
                          value={adminNewPassword}
                          onChange={(e) => setAdminNewPassword(e.target.value)}
                          placeholder="Minimal 6 karakter"
                          className="w-full pl-3 pr-10 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {adminNewPassword.length > 0 && (
                      <div>
                        <label
                          htmlFor="admin-self-confirm"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Ulangi Password Admin Baru
                        </label>
                        <input
                          id="admin-self-confirm"
                          type={showPassword ? 'text' : 'password'}
                          required
                          value={adminConfirmPassword}
                          onChange={(e) => setAdminConfirmPassword(e.target.value)}
                          placeholder="Ketik ulang password Admin baru"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                        />
                      </div>
                    )}
                  </>
                )}

                <div className="flex items-center justify-between gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => void onSignOutAll()}
                    className="px-3.5 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Keluar Akun
                  </button>
                  {!adminEnvManaged && (
                    <button
                      type="submit"
                      disabled={saving || loading}
                      className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {saving ? 'Menyimpan...' : 'Simpan Kredensial Admin'}
                    </button>
                  )}
                </div>
              </form>
            )
          ) : (
            <div className="space-y-4">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-1.5 text-xs text-slate-700">
                <div>
                  <span className="text-slate-500">Status Login:</span>{' '}
                  <strong className="text-slate-900">{activeIdentityLabel}</strong>
                </div>
                <p className="text-slate-600 leading-relaxed">
                  {adminClaimed
                    ? 'Masukkan User ID & Password Admin untuk membuka menu kelola akun karyawan dan ubah password.'
                    : 'Aktifkan User ID & Password Admin pertama kali untuk mengelola kredensial tanpa Google.'}
                </p>
              </div>

              <form onSubmit={handleElevateAdmin} className="space-y-3">
                <div>
                  <label
                    htmlFor="elevate-admin-id"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    User ID Admin
                  </label>
                  <input
                    id="elevate-admin-id"
                    type="text"
                    required
                    value={elevateUserId}
                    onChange={(e) => setElevateUserId(e.target.value)}
                    placeholder="Contoh: admin.kebonagung"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                  />
                </div>
                <div>
                  <label
                    htmlFor="elevate-admin-pass"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    {adminClaimed ? 'Password Admin' : 'Buat Password Admin (minimal 6 karakter)'}
                  </label>
                  <input
                    id="elevate-admin-pass"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={elevatePassword}
                    onChange={(e) => setElevatePassword(e.target.value)}
                    placeholder="Masukkan password Admin"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                  />
                </div>
                {!adminClaimed && (
                  <div>
                    <label
                      htmlFor="elevate-admin-confirm"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Ulangi Password Admin
                    </label>
                    <input
                      id="elevate-admin-confirm"
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={elevateConfirmPassword}
                      onChange={(e) => setElevateConfirmPassword(e.target.value)}
                      placeholder="Ketik ulang password Admin"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void onSignOutAll()}
                    className="px-3.5 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Keluar Aplikasi
                  </button>
                  <div className="flex items-center gap-2">
                    {!firebaseUser && (
                      <button
                        type="button"
                        onClick={() => void onGoogleAdminSignIn()}
                        className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                      >
                        Google Admin
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      {saving
                        ? 'Memproses...'
                        : adminClaimed
                          ? 'Masuk Akun Admin'
                          : 'Aktifkan Akun Admin'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
