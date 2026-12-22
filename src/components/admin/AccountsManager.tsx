import React, { useMemo, useState } from 'react';
import {
  UserPlus,
  Eye,
  EyeOff,
  Pencil,
  Trash2,
  Power,
  Loader2,
  ShieldAlert,
  CheckCircle2,
  X,
} from 'lucide-react';
import type { Account, CollectionEntry, Handover, UserRole } from '../../types';
import { canManageAccounts, getRoleLabel, isAdminRole } from '../../types';
import {
  moveAccountToTrashWithAudit,
  saveAccount,
  toggleAccountActive,
} from '../../services/dataService';
import { normalizeDigits } from '../../utils/format';
import {
  DeleteConfirmModal,
  type DeleteModalTarget,
} from './DeleteConfirmModal';

interface AccountsManagerProps {
  currentUser: Account;
  accounts: Account[];
  collections?: CollectionEntry[];
  handovers?: Handover[];
  onSyncPulse: (state: 'sending' | 'synced') => void;
  onNotify: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
}

export const AccountsManager: React.FC<AccountsManagerProps> = ({
  currentUser,
  accounts,
  collections = [],
  handovers = [],
  onSyncPulse,
  onNotify,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('collector');
  const [showFormPin, setShowFormPin] = useState(false);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<{
    account: Account;
    modalTarget: DeleteModalTarget;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const activeAdminCount = useMemo(
    () => accounts.filter((a) => isAdminRole(a.role) && a.active !== false).length,
    [accounts]
  );

  if (!canManageAccounts(currentUser)) {
    return null;
  }

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setPhone('');
    setPin('');
    setPassword('');
    setRole('collector');
    setShowFormPin(false);
    setFormError('');
  };

  const handleEdit = (acc: Account) => {
    setEditingId(acc.id);
    setName(acc.name);
    setPhone(acc.phone);
    setPin('');
    setPassword('');
    setRole(acc.role);
    setShowFormPin(false);
    setFormError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanName = name.trim();
    const cleanPhone = normalizeDigits(phone).replace(/\D/g, '');
    const cleanPin = normalizeDigits(pin).replace(/\D/g, '');
    const rawPassword = password.trim();

    if (!cleanName) {
      setFormError('يرجى إدخال الاسم الكامل.');
      return;
    }
    if (cleanPhone.length < 10 || cleanPhone.length > 20) {
      setFormError('يرجى إدخال رقم هاتف صحيح (10 أرقام على الأقل، مثال: 07701234567).');
      return;
    }
    if (role === 'admin') {
      if (!editingId && rawPassword.length < 6) {
        setFormError('يرجى إدخال كلمة مرور قوية مكوّنة من 6 أحرف على الأقل لحساب admin.');
        return;
      }
      if (editingId && rawPassword && rawPassword.length < 6) {
        setFormError('كلمة المرور الجديدة يجب أن لا تقل عن 6 أحرف.');
        return;
      }
    } else {
      if (!editingId && cleanPin.length < 4) {
        setFormError('يرجى إدخال رمز PIN مكوّن من 4 أرقام على الأقل.');
        return;
      }
      if (editingId && cleanPin && cleanPin.length < 4) {
        setFormError('رمز PIN الجديد يجب أن لا يقل عن 4 أرقام.');
        return;
      }
    }

    const normalizePhoneCompare = (p: string) => {
      const digits = normalizeDigits(p).replace(/\D/g, '');
      if (digits.startsWith('964')) return `0${digits.slice(3)}`;
      return digits;
    };

    const duplicatePhone = accounts.find(
      (a) =>
        a.id !== editingId &&
        normalizePhoneCompare(a.phone) === normalizePhoneCompare(cleanPhone)
    );
    if (duplicatePhone) {
      const msg = `رقم الهاتف مسجل بالفعل لحساب "${duplicatePhone.name}".`;
      console.error('[Munjiz Accounts] Duplicate phone rejected:', cleanPhone);
      setFormError(msg);
      onNotify(msg, 'error');
      return;
    }

    // Prevent demoting the very last active admin account
    if (editingId) {
      const target = accounts.find((a) => a.id === editingId);
      if (
        target &&
        isAdminRole(target.role) &&
        target.active !== false &&
        !isAdminRole(role) &&
        activeAdminCount <= 1
      ) {
        setFormError('لا يمكن تغيير صلاحية آخر حساب إدارة فعّال.');
        return;
      }
    }

    setSaving(true);
    onSyncPulse('sending');
    try {
      const existing = editingId
        ? accounts.find((a) => a.id === editingId)
        : undefined;
      await saveAccount({
        id: editingId || undefined,
        name: cleanName,
        phone: cleanPhone,
        pin: role === 'admin' ? '' : cleanPin,
        password: role === 'admin' ? rawPassword : '',
        role,
        active: existing ? existing.active !== false : true,
      });
      onSyncPulse('synced');
      onNotify(
        editingId
          ? 'تم تحديث بيانات الحساب بنجاح.'
          : 'تمت إضافة الحساب الجديد وتعيين صلاحياته بنجاح.',
        'success'
      );
      resetForm();
    } catch (err) {
      console.error('[Munjiz Accounts] Save failed:', err);
      let detail = '';
      const raw = err instanceof Error ? err.message : String(err || '');
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.error === 'string') {
          detail = parsed.error;
        }
      } catch {
        detail = raw;
      }
      const lower = detail.toLowerCase();
      let friendly = detail || 'خطأ غير معروف أثناء حفظ الحساب.';
      if (lower.includes('permission-denied') || lower.includes('insufficient permissions')) {
        friendly = `تم رفض الحفظ من Firestore (permission-denied): تحقق من تطابق الحقول وقواعد firestore.rules. (${detail})`;
      } else if (lower.includes('already-exists')) {
        friendly = 'هذا الحساب موجود بالفعل في قاعدة البيانات (already-exists).';
      } else if (lower.includes('unavailable') || lower.includes('offline')) {
        friendly = 'تعذّر الاتصال بقاعدة البيانات السحابية، تحقق من الإنترنت.';
      }
      setFormError(friendly);
      onNotify(friendly, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (acc: Account) => {
    const next = acc.active === false;
    if (!next && isAdminRole(acc.role) && activeAdminCount <= 1) {
      onNotify('لا يمكن تعطيل آخر حساب إدارة فعّال في النظام.', 'error');
      return;
    }
    if (!next && acc.id === currentUser.id) {
      onNotify('لا يمكنك تعطيل حسابك الحالي أثناء تسجيل الدخول.', 'warning');
      return;
    }

    setBusyId(acc.id);
    onSyncPulse('sending');
    try {
      await toggleAccountActive(acc.id, next);
      onSyncPulse('synced');
      onNotify(
        next ? `تم تفعيل حساب ${acc.name}.` : `تم تعطيل حساب ${acc.name}.`,
        'success'
      );
    } catch {
      onNotify('تعذّر تغيير حالة الحساب.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const openDeletePersonModal = (acc: Account) => {
    if (isAdminRole(acc.role) && activeAdminCount <= 1) {
      onNotify('لا يمكن حذف آخر حساب إدارة فعّال في النظام.', 'error');
      return;
    }
    if (acc.id === currentUser.id) {
      onNotify('لا يمكنك حذف الحساب الذي تستخدمه حالياً.', 'warning');
      return;
    }
    const linkedCols = collections.filter((c) => c.collectorId === acc.id);
    const linkedHnds = handovers.filter((h) => h.collectorId === acc.id);
    setDeleteTarget({
      account: acc,
      modalTarget: {
        kind: 'person',
        id: acc.id,
        name: acc.name,
        phone: acc.phone,
        roleLabel: getRoleLabel(acc.role),
        linkedCollectionsCount: linkedCols.length,
        linkedCollectionsAmount: linkedCols.reduce(
          (s, c) => s + (c.actualAmount || 0),
          0
        ),
        linkedHandoversCount: linkedHnds.length,
        linkedHandoversAmount: linkedHnds.reduce(
          (s, h) => s + (h.amount || 0),
          0
        ),
      },
    });
  };

  const handleConfirmDeletePerson = async (reason: string) => {
    if (!deleteTarget) return;
    const acc = deleteTarget.account;
    setBusyId(acc.id);
    onSyncPulse('sending');
    try {
      await moveAccountToTrashWithAudit({
        targetAccount: acc,
        actor: currentUser,
        reason,
      });
      onSyncPulse('synced');
      if (editingId === acc.id) resetForm();
      setDeleteTarget(null);
      onNotify(`تم نقل حساب ${acc.name} إلى سلة الحذف وتوثيق العملية في سجل المراجعة.`, 'success');
    } catch (err) {
      onSyncPulse('synced');
      throw err;
    } finally {
      setBusyId(null);
    }
  };

  const mgmtAccounts = accounts.filter((a) => isAdminRole(a.role));
  const collectorAccounts = accounts.filter((a) => !isAdminRole(a.role));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
          <p className="text-xs font-bold text-slate-500">إجمالي الحسابات</p>
          <p className="text-2xl font-extrabold text-[#0F172A] tabular-nums mt-1">
            {accounts.length}
          </p>
        </div>
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
          <p className="text-xs font-bold text-slate-500">حسابات الجباة</p>
          <p className="text-2xl font-extrabold text-[#10B981] tabular-nums mt-1">
            {collectorAccounts.length}
          </p>
        </div>
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
          <p className="text-xs font-bold text-slate-500">حسابات الإدارة</p>
          <p className="text-2xl font-extrabold text-[#0F172A] tabular-nums mt-1">
            {mgmtAccounts.length}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Add / Edit Account Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/70 space-y-4"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-[#10B981]" />
              <h2 className="text-base font-extrabold text-[#0F172A]">
                {editingId ? 'تعديل بيانات الحساب' : 'إضافة حساب جديد'}
              </h2>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-bold text-slate-500 hover:text-[#0F172A] flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>إلغاء</span>
              </button>
            )}
          </div>

          {formError && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-bold text-[#B91C1C]">
              {formError}
            </div>
          )}

          <div>
            <label
              htmlFor="acc-name"
              className="block text-xs font-bold text-[#0F172A] mb-1.5"
            >
              الاسم الكامل
            </label>
            <input
              id="acc-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: سجاد محمد"
              className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm font-bold text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="acc-phone"
              className="block text-xs font-bold text-[#0F172A] mb-1.5"
            >
              رقم الهاتف
            </label>
            <input
              id="acc-phone"
              type="tel"
              inputMode="tel"
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="07701234567"
              className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-right text-sm font-bold tabular-nums text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="acc-role"
              className="block text-xs font-bold text-[#0F172A] mb-1.5"
            >
              الصفة / الصلاحية
            </label>
            <select
              id="acc-role"
              value={role}
              onChange={(e) => {
                setRole(e.target.value as UserRole);
                setShowFormPin(false);
                setFormError('');
              }}
              className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm font-bold text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
            >
              <option value="collector">جابي (collector)</option>
              <option value="manager">الإدارة (manager)</option>
              <option value="owner">المؤسس (owner)</option>
              <option value="admin">مدير النظام (admin)</option>
            </select>
          </div>

          {role === 'admin' ? (
            <div>
              <label
                htmlFor="acc-password"
                className="block text-xs font-bold text-[#0F172A] mb-1.5"
              >
                كلمة المرور (حروف كبيرة وصغيرة وأرقام ورموز)
                {editingId && (
                  <span className="text-slate-400 font-semibold mr-1">
                    — اتركها فارغة للإبقاء على الحالية
                  </span>
                )}
              </label>
              <div className="relative">
                <input
                  id="acc-password"
                  type={showFormPin ? 'text' : 'password'}
                  autoComplete="new-password"
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-slate-50 pl-12 pr-3.5 text-right text-sm font-bold text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowFormPin((v) => !v)}
                  className="w-10 h-10 absolute left-1.5 top-1/2 -translate-y-1/2 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-200/70"
                  aria-label={showFormPin ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                >
                  {showFormPin ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div>
              <label
                htmlFor="acc-pin"
                className="block text-xs font-bold text-[#0F172A] mb-1.5"
              >
                رمز PIN (4 أرقام)
                {editingId && (
                  <span className="text-slate-400 font-semibold mr-1">
                    — اتركه فارغاً للإبقاء على الحالي
                  </span>
                )}
              </label>
              <div className="relative">
                <input
                  id="acc-pin"
                  type={showFormPin ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={4}
                  dir="ltr"
                  value={pin}
                  onChange={(e) =>
                    setPin(
                      normalizeDigits(e.target.value)
                        .replace(/\D/g, '')
                        .slice(0, 4)
                    )
                  }
                  placeholder="••••"
                  className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-slate-50 pl-12 pr-3.5 text-right text-lg font-extrabold tracking-[0.35em] tabular-nums text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowFormPin((v) => !v)}
                  className="w-10 h-10 absolute left-1.5 top-1/2 -translate-y-1/2 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-200/70"
                  aria-label={showFormPin ? 'إخفاء PIN' : 'إظهار PIN'}
                >
                  {showFormPin ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[52px] rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-extrabold flex items-center justify-center gap-2 transition disabled:opacity-60"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري الحفظ...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>{editingId ? 'حفظ التعديلات' : 'إضافة الحساب'}</span>
              </>
            )}
          </button>
        </form>

        {/* Accounts List */}
        <div className="lg:col-span-7 bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/70">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
            <div>
              <h2 className="text-base font-extrabold text-[#0F172A]">
                قائمة الحسابات المعتمدة ({accounts.length})
              </h2>
              <p className="text-xs font-semibold text-slate-500 mt-0.5">
                سرية ومخفية عن شاشة الدخول وواجهة الجباة
              </p>
            </div>
          </div>

          <div className="table-scroll">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs">
                <tr>
                  <th className="text-right font-bold px-3 py-3 whitespace-nowrap">
                    اسم الشخص
                  </th>
                  <th className="text-right font-bold px-3 py-3 whitespace-nowrap">
                    الصلاحية
                  </th>
                  <th className="text-right font-bold px-3 py-3 whitespace-nowrap">
                    الهاتف
                  </th>
                  <th className="text-right font-bold px-3 py-3 whitespace-nowrap">
                    بيانات الدخول
                  </th>
                  <th className="text-right font-bold px-3 py-3 whitespace-nowrap">
                    الحالة
                  </th>
                  <th className="text-right font-bold px-3 py-3 whitespace-nowrap">
                    إجراءات
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {accounts.map((acc) => {
                  const isSelf = acc.id === currentUser.id;
                  const isLastAdmin =
                    isAdminRole(acc.role) &&
                    acc.active !== false &&
                    activeAdminCount <= 1;
                  return (
                    <tr
                      key={acc.id}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="px-3 py-3.5 font-extrabold text-[#0F172A] whitespace-nowrap">
                        {acc.name}
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <span
                          dir="ltr"
                          className={`inline-block text-xs font-extrabold px-2 py-0.5 rounded-md ${
                            isAdminRole(acc.role)
                              ? 'bg-slate-100 text-[#0F172A]'
                              : 'bg-emerald-50 text-[#059669]'
                          }`}
                        >
                          {acc.role}
                        </span>
                      </td>
                      <td
                        dir="ltr"
                        className="px-3 py-3.5 text-right text-xs font-semibold text-slate-600 tabular-nums whitespace-nowrap"
                      >
                        {acc.phone}
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap text-xs font-bold text-slate-500">
                        {acc.role === 'admin' ? 'كلمة مرور (••••••••)' : 'PIN (••••)'}
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <span
                          className={`text-xs font-bold ${
                            acc.active === false
                              ? 'text-[#EF4444]'
                              : 'text-[#059669]'
                          }`}
                        >
                          {acc.active === false ? 'معطّل' : 'فعّال'}
                        </span>
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleEdit(acc)}
                            className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[#0F172A] text-xs font-bold flex items-center gap-1"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>تعديل</span>
                          </button>

                          <button
                            type="button"
                            disabled={busyId === acc.id || isLastAdmin || isSelf}
                            onClick={() => handleToggleActive(acc)}
                            className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1 disabled:opacity-40"
                          >
                            <Power className="w-3.5 h-3.5" />
                            <span>{acc.active === false ? 'تفعيل' : 'تعطيل'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={isLastAdmin || isSelf || busyId === acc.id}
                            onClick={() => openDeletePersonModal(acc)}
                            className="min-h-[34px] px-2.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-[#DC2626] text-xs font-bold flex items-center gap-1 disabled:opacity-40 whitespace-nowrap"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>حذف شخص</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-[11px] font-semibold text-slate-600">
            <ShieldAlert className="w-4 h-4 text-[#0F172A] shrink-0 mt-0.5" />
            <span>
              حماية تلقائية: يمنع النظام تعطيل أو حذف آخر حساب إدارة فعّال، كما
              يوجّه كل حساب جديد تلقائياً للواجهة المناسبة لصلاحيته فور تسجيل
              الدخول.
            </span>
          </div>
        </div>
      </div>

      {deleteTarget && (
        <DeleteConfirmModal
          target={deleteTarget.modalTarget}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDeletePerson}
        />
      )}
    </div>
  );
};
