"use client";

import { useState, useTransition } from 'react';
import { apiError } from '@/lib/apiError';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Lock, Eye, EyeOff, AlertCircle, CheckCircle } from 'lucide-react';
import api from '@/lib/api';
import { COSMIC_CLASSES } from '@/lib/cosmicTheme';

interface ChangePasswordFormProps {
  onSuccess?: () => void;
}

const COSMIC_PASSWORD_INPUT_CLS =
  "w-full h-11 px-3.5 pr-11 bg-[#060B19]/90 border border-white/20 focus:border-[#FFBF10] text-white placeholder:text-slate-500 rounded-lg text-sm font-orbitron caret-[#FFBF10] selection:bg-[#FFBF10] selection:text-[#02040A] transition-all duration-200 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#FFBF10] focus:shadow-[0_0_15px_rgba(255,191,16,0.22)] disabled:opacity-50 disabled:cursor-not-allowed";

export default function ChangePasswordForm({ onSuccess }: ChangePasswordFormProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [showNotification, setShowNotification] = useState(false);
  const [notification, setNotification] = useState<{ type: 'success' | 'error', text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const showMessage = (type: 'success' | 'error', text: string) => {
    setNotification({ type, text });
    setShowNotification(true);
  };

  const closeNotification = () => {
    setShowNotification(false);
    if (notification?.type === 'success' && onSuccess) {
      setTimeout(onSuccess, 300);
    }
  };

  // Native HTML5 validation + lightweight client checks (0ms TBT impact)
  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    // Simple validation (runs in <1ms, negligible TBT)
    if (newPassword.length < 6) {
      showMessage('error', 'New password must be at least 6 characters');
      return;
    }

    if (newPassword !== confirmPassword) {
      showMessage('error', 'New passwords do not match');
      return;
    }

    if (currentPassword === newPassword) {
      showMessage('error', 'New password must be different from current password');
      return;
    }

    // Use transition for non-blocking update
    startTransition(async () => {
      try {
        // Call API directly using the existing api instance (uses fixed auth/CORS)
        const response = await api.post('/auth/change-password', {
          currentPassword,
          newPassword,
        });

        showMessage('success', response.data.message || 'Password changed successfully!');

        // Reset form
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      } catch (caught) {
        const error = apiError(caught);
        console.error('Password change error:', error);
        const errorMessage = error.response?.data?.message || error.message || 'Failed to change password';
        showMessage('error', errorMessage);
      }
    });
  };

  return (
    <>
      <Card className={`${COSMIC_CLASSES.card} py-0`}>
        <div className={COSMIC_CLASSES.cardSpecular} />
        <CardHeader className="border-b border-white/10 pt-5 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-[#FFBF10]/10 border border-[#FFBF10]/30 rounded-xl shrink-0">
              <Lock className="w-5 h-5 text-[#FFBF10]" />
            </div>
            <CardTitle className="font-orbitron font-extrabold tracking-[0.16em] text-white text-sm sm:text-base uppercase">
              CHANGE PASSWORD
            </CardTitle>
          </div>
        </CardHeader>

        <CardContent className="p-6">
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Current Password */}
            <div className="space-y-2">
              <label htmlFor="currentPassword" className="block text-[11px] font-orbitron font-bold tracking-[0.14em] text-slate-200 uppercase">
                Current Password
              </label>
              <div className="relative">
                <input
                  id="currentPassword"
                  type={showCurrent ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  minLength={6}
                  disabled={isPending}
                  className={COSMIC_PASSWORD_INPUT_CLS}
                  placeholder="Enter current password"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent(!showCurrent)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center justify-center w-8 h-8 text-slate-400 hover:text-[#FFBF10] focus-visible:text-[#FFBF10] focus-visible:outline-none transition-colors"
                  aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                  tabIndex={-1}
                >
                  {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* New Password */}
            <div className="space-y-2">
              <label htmlFor="newPassword" className="block text-[11px] font-orbitron font-bold tracking-[0.14em] text-slate-200 uppercase">
                New Password
              </label>
              <div className="relative">
                <input
                  id="newPassword"
                  type={showNew ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={6}
                  disabled={isPending}
                  className={COSMIC_PASSWORD_INPUT_CLS}
                  placeholder="Enter new password (min. 6 characters)"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowNew(!showNew)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center justify-center w-8 h-8 text-slate-400 hover:text-[#FFBF10] focus-visible:text-[#FFBF10] focus-visible:outline-none transition-colors"
                  aria-label={showNew ? 'Hide new password' : 'Show new password'}
                  tabIndex={-1}
                >
                  {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm Password */}
            <div className="space-y-2">
              <label htmlFor="confirmPassword" className="block text-[11px] font-orbitron font-bold tracking-[0.14em] text-slate-200 uppercase">
                Confirm New Password
              </label>
              <div className="relative">
                <input
                  id="confirmPassword"
                  type={showConfirm ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={6}
                  disabled={isPending}
                  className={COSMIC_PASSWORD_INPUT_CLS}
                  placeholder="Confirm new password"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm(!showConfirm)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center justify-center w-8 h-8 text-slate-400 hover:text-[#FFBF10] focus-visible:text-[#FFBF10] focus-visible:outline-none transition-colors"
                  aria-label={showConfirm ? 'Hide confirm new password' : 'Show confirm new password'}
                  tabIndex={-1}
                >
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isPending}
              className="w-full h-12 rounded-lg bg-[#FFBF10] hover:bg-[#FFD043] active:scale-[0.99] text-[#02040A] px-4 font-orbitron font-extrabold tracking-[0.16em] text-xs sm:text-sm uppercase transition-all duration-200 shadow-[0_0_24px_rgba(255,191,16,0.35)] hover:shadow-[0_0_32px_rgba(255,191,16,0.55)] disabled:opacity-50 disabled:cursor-not-allowed relative overflow-hidden focus-visible:ring-2 focus-visible:ring-[#FFBF10] focus-visible:outline-none"
            >
              {/* Button content */}
              <span className={isPending ? 'opacity-0' : 'opacity-100'}>
                UPDATE PASSWORD
              </span>

              {/* Loading state */}
              {isPending && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="flex items-center gap-2">
                    <div className="w-4 h-4 border-2 border-[#02040A]/40 border-t-[#02040A] rounded-full animate-spin" />
                    <span className="font-orbitron font-bold text-xs tracking-[0.14em] text-[#02040A]">
                      PROCESSING...
                    </span>
                  </div>
                </div>
              )}
            </button>
          </form>

          {/* Security Notice */}
          <div className="mt-5 pt-4 border-t border-white/10">
            <p className="text-[11px] text-slate-400 font-orbitron tracking-[0.06em] text-center">
              🔒 Your password is encrypted and stored securely
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Custom Notification Popup Overlay */}
      {showNotification && notification && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div className={`relative backdrop-blur-2xl bg-[#0B1638]/95 border rounded-2xl shadow-[0_0_55px_rgba(2,4,10,0.95)] max-w-md w-full overflow-hidden animate-in zoom-in-95 duration-200 ${
            notification.type === 'success' ? 'border-emerald-400/50' : 'border-red-500/50'
          }`}>
            <div className={`absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent ${
              notification.type === 'success' ? 'via-emerald-400/70' : 'via-red-400/70'
            } to-transparent pointer-events-none`} />

            {/* Header */}
            <div className={`p-4 border-b border-white/10 ${
              notification.type === 'success' ? 'bg-emerald-500/10' : 'bg-red-500/10'
            }`}>
              <h3 className="text-base sm:text-lg font-orbitron font-bold text-white tracking-[0.16em] uppercase">
                {notification.type === 'success' ? 'SUCCESS' : 'ERROR'}
              </h3>
            </div>

            {/* Body */}
            <div className="p-6">
              <div className="flex items-start gap-4">
                <div className={`p-3 rounded-full ${
                  notification.type === 'success' ? 'bg-emerald-500/20' : 'bg-red-500/20'
                }`}>
                  {notification.type === 'success' ? (
                    <CheckCircle className="w-7 h-7 text-emerald-400" />
                  ) : (
                    <AlertCircle className="w-7 h-7 text-red-400" />
                  )}
                </div>
                <div className="flex-1 pt-1.5">
                  <p className={`text-sm font-orbitron tracking-[0.06em] ${
                    notification.type === 'success' ? 'text-emerald-300' : 'text-red-300'
                  }`}>
                    {notification.text}
                  </p>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-white/10 flex justify-end">
              <button
                onClick={closeNotification}
                className="rounded-lg bg-[#FFBF10] hover:bg-[#FFD043] text-[#02040A] px-6 py-2 font-orbitron font-bold tracking-[0.14em] text-xs uppercase transition-all shadow-[0_0_18px_rgba(255,191,16,0.3)]"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
