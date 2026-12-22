import React, { useState } from 'react';
import {
  Phone,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  ArrowLeft,
  Loader2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { Account } from '../types';
import { loginWithPhonePin } from '../services/dataService';
import { normalizeDigits } from '../utils/format';
import { BrandMark } from './BrandMark';
import { PWAInstallButton } from './PWAInstallButton';

interface LoginScreenProps {
  onLoginSuccess: (account: Account) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess }) => {
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanPhone = normalizeDigits(phone).replace(/\D/g, '');
    const rawSecret = pin.trim();

    if (!cleanPhone) {
      setError('يرجى إدخال رقم الهاتف أولاً.');
      return;
    }
    if (!rawSecret) {
      setError('يرجى إدخال كلمة المرور أو رمز PIN.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await loginWithPhonePin(cleanPhone, rawSecret);
      if (res.ok) {
        onLoginSuccess(res.account);
      } else if ('error' in res) {
        setError(res.error);
      }
    } catch {
      setError('حدث خطأ أثناء التحقق من البيانات، يرجى المحاولة مرة أخرى.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="min-h-screen app-dvh bg-[#F8FAFC] flex flex-col justify-between pt-safe"
    >
      <div className="flex-1 flex items-center justify-center px-safe py-8 sm:py-12">
        <div className="w-full max-w-[1040px] grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-stretch">
          {/* Desktop Brand Panel */}
          <div className="hidden lg:flex lg:col-span-5 flex-col justify-between rounded-3xl bg-[#0F172A] text-white p-9 shadow-sm">
            <div>
              <BrandMark size="lg" inverted />
              <h2 className="text-3xl font-extrabold leading-snug mt-8 text-white">
                نظام إدارة الجباية والمتابعة الميدانية
              </h2>
              <p className="text-slate-300 text-base mt-4 leading-relaxed">
                تسجيل فوري لحسابات المنازل اليومية، متابعة تسليمات النقد، وكشف
                الفروقات وسجل التعديلات بدقة تامة ومزامنة سحابية لحظية.
              </p>
            </div>

            <div className="space-y-4 pt-8 border-t border-white/10">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-[#10B981] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-white">
                    دخول محمي للحسابات المعتمدة فقط
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    تتم إدارة جميع الحسابات والصلاحيات حصراً من لوحة الإدارة
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Users className="w-5 h-5 text-[#10B981] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-white">
                    دعم الجولات الفردية والثنائية
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    احتساب دقيق بسعر 7,000 د.ع للمنزل مع سجل مراجعة محمي
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Clean Login Form Card (Phone + PIN + Submit ONLY) */}
          <div className="lg:col-span-7 flex flex-col justify-center">
            <div className="bg-white rounded-3xl p-6 sm:p-10 shadow-sm border border-slate-200/80">
              {/* Mobile Logo */}
              <div className="flex lg:hidden items-center justify-center mb-6">
                <BrandMark size="lg" />
              </div>

              <div className="text-center lg:text-right mb-8">
                <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A]">
                  تسجيل الدخول
                </h1>
                <p className="text-base sm:text-lg font-bold text-slate-600 mt-2">
                  سجّل الدخول برقم هاتفك وكلمة المرور أو رمز PIN
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-3 rounded-2xl bg-red-50 border border-red-200 px-4 py-3.5 text-[#B91C1C]"
                  >
                    <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-[#EF4444]" />
                    <p className="text-sm font-bold leading-relaxed">{error}</p>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="login-phone"
                    className="block text-sm font-bold text-[#0F172A] mb-2"
                  >
                    رقم الهاتف
                  </label>
                  <div className="relative">
                    <Phone className="w-5 h-5 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      dir="ltr"
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder="0770 XXX XXXX"
                      className="w-full min-h-[54px] rounded-2xl border border-slate-300 bg-slate-50/60 pr-12 pl-4 text-right text-lg font-bold text-[#0F172A] tabular-nums placeholder:text-slate-400 focus:border-[#0F172A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F172A]/10 transition"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="login-pin"
                    className="block text-sm font-bold text-[#0F172A] mb-2"
                  >
                    كلمة المرور أو رمز PIN
                  </label>
                  <div className="relative">
                    <Lock className="w-5 h-5 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-pin"
                      type={showPin ? 'text' : 'password'}
                      autoComplete="current-password"
                      dir="ltr"
                      value={pin}
                      onChange={(e) => {
                        setPin(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder="••••••••"
                      className="w-full min-h-[54px] rounded-2xl border border-slate-300 bg-slate-50/60 pr-12 pl-14 text-right text-lg font-bold text-[#0F172A] placeholder:text-slate-400 focus:border-[#0F172A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F172A]/10 transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPin((v) => !v)}
                      className="w-11 h-11 absolute left-2 top-1/2 -translate-y-1/2 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-200/60 transition-colors"
                      aria-label={showPin ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    >
                      {showPin ? (
                        <EyeOff className="w-5 h-5" />
                      ) : (
                        <Eye className="w-5 h-5" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[56px] rounded-2xl bg-[#10B981] hover:bg-[#059669] active:scale-[0.99] text-white text-lg font-extrabold flex items-center justify-center gap-2 shadow-sm transition disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span>جاري التحقق...</span>
                    </>
                  ) : (
                    <>
                      <span>تسجيل الدخول</span>
                      <ArrowLeft className="w-5 h-5" />
                    </>
                  )}
                </button>
              </form>
            </div>

            <div className="mt-4 flex items-center justify-center lg:justify-start">
              <PWAInstallButton variant="subtle" />
            </div>
          </div>
        </div>
      </div>

      <footer className="py-4 pb-safe px-safe text-center text-xs font-semibold text-slate-500">
        مُنجز لإدارة الجباية الميدانية · جميع الحسابات مُدارة من قِبل الإدارة فقط
      </footer>
    </div>
  );
};
