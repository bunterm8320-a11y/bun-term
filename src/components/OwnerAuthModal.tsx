import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Lock, Check, AlertCircle, Loader2, KeyRound } from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';

export const OwnerAuthModal: React.FC = () => {
  const {
    isPinModalOpen,
    setIsPinModalOpen,
    loginAdmin,
    logoutAdmin,
    isOwnerMode,
    adminEmail,
    setCurrentView,
    authCallback,
    completeAuthCallback,
    requestAdminPasswordReset
  } = usePortfolio();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showReset, setShowReset] = useState(false);

  if (!isPinModalOpen) return null;

  const run = async (action: () => Promise<void>) => {
    setErrorMsg('');
    setInfoMsg('');
    setIsSubmitting(true);
    try {
      await action();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openDashboard = () => {
    setPassword('');
    setConfirmPassword('');
    setIsPinModalOpen(false);
    setCurrentView('dashboard');
  };

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await loginAdmin(email, password);
      openDashboard();
    });
  };

  const handleReset = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await requestAdminPasswordReset(email);
      setInfoMsg('If that email belongs to an account, a password reset link is on its way.');
    });
  };

  const handleSetPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setErrorMsg('Use at least 8 characters for your password.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    run(async () => {
      await completeAuthCallback(password);
      openDashboard();
    });
  };

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl border border-zinc-300 text-xs outline-none focus:border-[#EA580C]';
  const labelClass = 'block text-[11px] font-bold text-zinc-700 uppercase tracking-wider mb-1';
  const submitClass =
    'w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#EA580C] hover:bg-[#D94F04] text-white text-xs font-bold shadow-md hover:shadow-lg transition-all disabled:opacity-60';

  const messages = (
    <>
      {errorMsg && (
        <div className="flex items-center gap-1.5 text-xs text-rose-600 bg-rose-50 p-2.5 rounded-xl border border-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {infoMsg && (
        <div className="flex items-center gap-1.5 text-xs text-emerald-700 bg-emerald-50 p-2.5 rounded-xl border border-emerald-200">
          <Check className="w-4 h-4 shrink-0" />
          <span>{infoMsg}</span>
        </div>
      )}
    </>
  );

  const title = authCallback
    ? authCallback.type === 'invite'
      ? 'Set Up Your Admin Account'
      : 'Choose a New Password'
    : isOwnerMode
      ? 'Studio Admin Active'
      : showReset
        ? 'Reset Your Password'
        : 'Admin Sign In';

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md">
        <div className="fixed inset-0" onClick={() => !authCallback && setIsPinModalOpen(false)} />

        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          className="relative z-10 bg-white text-zinc-900 rounded-[28px] max-w-md w-full shadow-2xl border border-zinc-200 overflow-hidden p-6 sm:p-8"
        >
          <div className="flex items-center justify-between pb-4 border-b border-zinc-100">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-orange-100 text-[#EA580C] flex items-center justify-center">
                {authCallback ? <KeyRound className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              </div>
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#EA580C]">
                  Studio Security
                </span>
                <h3 className="text-lg font-bold text-zinc-950">{title}</h3>
              </div>
            </div>
            <button
              onClick={() => setIsPinModalOpen(false)}
              className="p-1.5 rounded-full hover:bg-zinc-100 text-zinc-500"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="py-5 space-y-4">
            {authCallback ? (
              <form onSubmit={handleSetPassword} className="space-y-4">
                <p className="text-xs text-zinc-600 leading-relaxed">
                  {authCallback.type === 'invite'
                    ? 'Welcome! Choose a password to finish setting up your studio admin account.'
                    : 'Enter a new password for your studio admin account.'}
                </p>
                <div className="space-y-3">
                  <div>
                    <label className={labelClass}>New Password</label>
                    <input
                      type="password"
                      required
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Confirm Password</label>
                    <input
                      type="password"
                      required
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repeat your password"
                      className={inputClass}
                    />
                  </div>
                </div>
                {messages}
                <button type="submit" disabled={isSubmitting} className={submitClass}>
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Save Password &amp; Enter CMS</span>
                </button>
              </form>
            ) : isOwnerMode ? (
              <div className="space-y-4">
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 space-y-1">
                  <p className="font-semibold flex items-center gap-1.5">
                    <Check className="w-4 h-4 text-emerald-600" /> Admin Studio Access Unlocked
                  </p>
                  <p className="text-zinc-600">
                    Signed in{adminEmail ? ` as ${adminEmail}` : ''}. You can edit all website content, media library,
                    hero slideshows, and projects.
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    onClick={openDashboard}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#EA580C] hover:bg-[#D94F04] text-white text-xs font-bold shadow-md transition-all text-center"
                  >
                    Open Studio CMS Dashboard &rarr;
                  </button>

                  <button
                    onClick={() => {
                      logoutAdmin();
                      setIsPinModalOpen(false);
                    }}
                    className="w-full py-2.5 px-4 rounded-xl border border-zinc-300 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
                  >
                    Lock Studio Mode (Log Out)
                  </button>
                </div>
              </div>
            ) : showReset ? (
              <form onSubmit={handleReset} className="space-y-4">
                <p className="text-xs text-zinc-600 leading-relaxed">
                  Enter your admin email and we&apos;ll send you a link to choose a new password.
                </p>
                <div>
                  <label className={labelClass}>Admin Email</label>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@studio.design"
                    className={inputClass}
                  />
                </div>
                {messages}
                <button type="submit" disabled={isSubmitting} className={submitClass}>
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Send Reset Link</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowReset(false);
                    setErrorMsg('');
                    setInfoMsg('');
                  }}
                  className="w-full text-xs font-semibold text-zinc-500 hover:text-zinc-800"
                >
                  &larr; Back to sign in
                </button>
              </form>
            ) : (
              <form onSubmit={handleUnlock} className="space-y-4">
                <p className="text-xs text-zinc-600 leading-relaxed">
                  Sign in with your studio admin account to manage the website content.
                </p>

                <div className="space-y-3">
                  <div>
                    <label className={labelClass}>Admin Email</label>
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@studio.design"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className={labelClass.replace(' mb-1', '')}>Password</label>
                      <button
                        type="button"
                        onClick={() => {
                          setShowReset(true);
                          setErrorMsg('');
                        }}
                        className="text-[11px] font-semibold text-[#EA580C] hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <input
                      type="password"
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Your password"
                      className={inputClass}
                    />
                  </div>
                </div>

                {messages}

                <button type="submit" disabled={isSubmitting} className={submitClass}>
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Sign In &amp; Enter CMS Dashboard</span>
                </button>
              </form>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
