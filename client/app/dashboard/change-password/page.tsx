"use client";

import { useRouter } from 'next/navigation';
import { Card, CardContent } from "@/components/ui/card";
import { ArrowLeft } from 'lucide-react';
import ChangePasswordForm from '@/components/ChangePasswordForm';
import { COSMIC_CLASSES } from '@/lib/cosmicTheme';

// Force dynamic rendering
export const dynamic = 'force-dynamic';

export default function ChangePasswordPage() {
  const router = useRouter();

  const handleSuccess = () => {
    // Redirect back to profile after successful password change
    setTimeout(() => {
      router.push('/dashboard/profile');
    }, 2000);
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6 p-2 sm:p-4 md:p-6">
      {/* Back Button */}
      <button
        onClick={() => router.back()}
        className="inline-flex items-center gap-2 text-slate-300 hover:text-[#FFBF10] transition-colors font-orbitron font-semibold tracking-[0.14em] text-xs sm:text-sm uppercase group rounded-md px-1 py-0.5 focus-visible:ring-1 focus-visible:ring-[#FFBF10] focus-visible:outline-none"
      >
        <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
        BACK TO PROFILE
      </button>

      {/* Page Title */}
      <div className="flex items-center gap-3.5 border-b border-[#FFBF10]/20 pb-5">
        <div className="p-2.5 bg-[#FFBF10]/10 border border-[#FFBF10]/30 rounded-xl shrink-0 shadow-[0_0_16px_rgba(255,191,16,0.15)]">
          <svg
            className="w-5 h-5 sm:w-6 sm:h-6 text-[#FFBF10]"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
          </svg>
        </div>
        <div className="min-w-0">
          <h1 className="font-orbitron text-xl sm:text-2xl font-extrabold tracking-[0.16em] text-white uppercase drop-shadow-[0_0_18px_rgba(255,255,255,0.28)]">
            SECURITY SETTINGS
          </h1>
          <p className="font-orbitron text-[10px] sm:text-xs tracking-[0.18em] text-slate-300/75 uppercase mt-1">
            UPDATE YOUR ACCESS CREDENTIALS
          </p>
        </div>
      </div>

      {/* Security Notice Banner */}
      <Card className="relative backdrop-blur-2xl bg-[#0B1638]/75 border border-[#FFBF10]/35 shadow-[0_0_30px_rgba(255,191,16,0.1)] rounded-2xl overflow-hidden py-0">
        <div className={COSMIC_CLASSES.cardSpecular} />
        <CardContent className="p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <div className="text-[#FFBF10] mt-0.5 shrink-0">⚠️</div>
            <div className="space-y-1">
              <p className="text-xs sm:text-sm font-orbitron font-bold tracking-[0.14em] text-[#FFBF10] uppercase">
                SECURITY NOTICE
              </p>
              <p className="text-xs text-slate-300 leading-relaxed">
                Choose a strong password with at least 6 characters. Use your new password the next time you sign in.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Change Password Form */}
      <ChangePasswordForm onSuccess={handleSuccess} />
    </div>
  );
}
