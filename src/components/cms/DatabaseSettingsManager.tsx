import React, { useState, useEffect, useRef } from 'react';
import {
  Database,
  Download,
  Upload,
  KeyRound,
  ShieldCheck,
  HardDrive,
  RefreshCw,
  LogOut,
  Check,
  AlertTriangle,
  Loader2,
  Mail
} from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';

export const DatabaseSettingsManager: React.FC = () => {
  const {
    adminEmail,
    requestAdminPasswordReset,
    changeAdminEmail,
    logoutAdmin,
    exportBackup,
    importBackup,
    getStats,
    showToast
  } = usePortfolio();

  const [isSendingReset, setIsSendingReset] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [isChangingEmail, setIsChangingEmail] = useState(false);

  const handleChangeEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim()) return;
    setIsChangingEmail(true);
    try {
      await changeAdminEmail(newEmail);
      showToast(`Confirmation link sent to ${newEmail.trim()}. Open it to finish the change.`, 'info');
      setNewEmail('');
    } catch (err: any) {
      showToast(err.message || 'Could not change sign-in email', 'error');
    } finally {
      setIsChangingEmail(false);
    }
  };

  // Stats
  const [stats, setStats] = useState<{
    projectsCount: number;
    categoriesCount: number;
    servicesCount: number;
    brandsCount: number;
    mediaCount: number;
    inquiriesCount: number;
    totalSizeApprox: string;
  } | null>(null);

  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const importFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getStats().then(setStats);
  }, []);

  const handleSendReset = async () => {
    if (!adminEmail) return;
    setIsSendingReset(true);
    try {
      await requestAdminPasswordReset(adminEmail);
      showToast(`Password reset link sent to ${adminEmail}`, 'info');
    } catch (err: any) {
      showToast(err.message || 'Could not send reset link', 'error');
    } finally {
      setIsSendingReset(false);
    }
  };

  const handleDownloadBackup = async () => {
    setIsExporting(true);
    try {
      const json = await exportBackup();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `talmeez-studio-cms-backup-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Database backup downloaded successfully');
    } catch (err) {
      console.error(err);
      showToast('Error generating database backup', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!window.confirm('Importing a database backup will overwrite existing content. Continue?')) {
      return;
    }

    setIsImporting(true);
    try {
      const text = await file.text();
      await importBackup(text);
      showToast('Database successfully restored from backup file');
    } catch (err: any) {
      console.error(err);
      alert(`Failed to import backup: ${err.message || 'Invalid backup structure'}`);
    } finally {
      setIsImporting(false);
      if (importFileRef.current) importFileRef.current.value = '';
    }
  };

  return (
    <div className="space-y-8">
      {/* Top Header */}
      <div className="bg-white rounded-3xl p-6 border border-zinc-200/80 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-[#EA580C]">
            System Administration
          </span>
          <h2 className="text-2xl font-extrabold text-zinc-950">Database &amp; Security Settings</h2>
          <p className="text-sm text-zinc-500 mt-0.5">
            Review your admin account, download complete database JSON backups, and monitor storage utilization.
          </p>
        </div>

        <button
          onClick={logoutAdmin}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Log Out of Admin</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left Column: Admin Credentials & Passwords (cols 1-7) */}
        <div className="lg:col-span-7 bg-white rounded-3xl p-6 sm:p-8 border border-zinc-200/80 shadow-xs space-y-6">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-orange-100 text-[#EA580C] flex items-center justify-center">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-zinc-950">Admin Account</h3>
              <p className="text-xs text-zinc-500">
                Your sign-in is secured by Netlify Identity.
              </p>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200 space-y-2 text-xs">
            <div className="flex justify-between gap-4">
              <span className="text-zinc-500">Signed in as</span>
              <span className="font-bold text-zinc-900 truncate">{adminEmail || '—'}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-zinc-500">Access level</span>
              <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                <ShieldCheck className="w-3.5 h-3.5" /> Admin role
              </span>
            </div>
          </div>

          <p className="text-xs text-zinc-500 leading-relaxed">
            Studio admin accounts are managed with Netlify Identity. Invite additional editors and assign the{' '}
            <code className="font-mono text-zinc-800">admin</code> role from the Identity tab of your Netlify project
            dashboard. Only accounts with that role can save changes, upload media, or read client inquiries.
          </p>

          <button
            type="button"
            disabled={isSendingReset || !adminEmail}
            onClick={handleSendReset}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#D94F04] text-white text-xs font-bold shadow-md transition-all disabled:opacity-50"
          >
            {isSendingReset ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            <span>Email Me a Password Reset Link</span>
          </button>

          <form onSubmit={handleChangeEmail} className="pt-5 border-t border-zinc-100 space-y-3">
            <label htmlFor="new-admin-email" className="block text-xs font-bold text-zinc-900">
              Change Sign-in Email
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="new-admin-email"
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="new@example.com"
                className="flex-1 px-4 py-2.5 rounded-xl border border-zinc-200 bg-white text-xs text-zinc-900 focus:outline-none focus:border-[#EA580C]"
              />
              <button
                type="submit"
                disabled={isChangingEmail || !newEmail.trim()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-bold transition-all disabled:opacity-50"
              >
                {isChangingEmail ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
                <span>Send Confirmation</span>
              </button>
            </div>
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              We email a confirmation link to the new address. Your sign-in email changes once you open it.
            </p>
          </form>
        </div>

        {/* Right Column: Database Backup & Storage Stats (cols 8-12) */}
        <div className="lg:col-span-5 space-y-6">
          
          {/* Database Usage Monitor */}
          <div className="bg-white rounded-3xl p-6 sm:p-7 border border-zinc-200/80 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-zinc-950 flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[#EA580C]" />
                <span>Database Storage Monitor</span>
              </h3>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                Online &amp; Persistent
              </span>
            </div>

            {stats && (
              <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200 text-xs font-mono space-y-2">
                <div className="flex justify-between">
                  <span className="text-zinc-500 font-sans">Projects Stored:</span>
                  <span className="font-bold text-zinc-900">{stats.projectsCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500 font-sans">Categories:</span>
                  <span className="font-bold text-zinc-900">{stats.categoriesCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500 font-sans">Services:</span>
                  <span className="font-bold text-zinc-900">{stats.servicesCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500 font-sans">Brands / Clients:</span>
                  <span className="font-bold text-zinc-900">{stats.brandsCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500 font-sans">Media Assets:</span>
                  <span className="font-bold text-zinc-900">{stats.mediaCount} files</span>
                </div>
                <div className="flex justify-between border-t border-zinc-200 pt-1.5">
                  <span className="text-zinc-600 font-bold font-sans">Approx Binary Storage:</span>
                  <span className="font-bold text-[#EA580C]">{stats.totalSizeApprox}</span>
                </div>
              </div>
            )}
          </div>

          {/* Backup & Restore Controls */}
          <div className="bg-white rounded-3xl p-6 sm:p-7 border border-zinc-200/80 shadow-xs space-y-4">
            <h3 className="text-base font-bold text-zinc-950 flex items-center gap-2">
              <Database className="w-4 h-4 text-[#EA580C]" />
              <span>Backup &amp; Restore</span>
            </h3>

            <p className="text-xs text-zinc-500 leading-relaxed">
              Export an itemized JSON snapshot of all projects, hero slides, services, clients, media, and site settings.
            </p>

            <div className="flex flex-col gap-2.5 pt-1">
              <button
                disabled={isExporting}
                onClick={handleDownloadBackup}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-black text-white text-xs font-bold shadow-xs transition-colors disabled:opacity-50"
              >
                {isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                <span>Download Full Database Backup (.json)</span>
              </button>

              <input
                ref={importFileRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportFile}
                className="hidden"
              />

              <button
                disabled={isImporting}
                onClick={() => importFileRef.current?.click()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-zinc-300 hover:bg-zinc-50 text-zinc-700 text-xs font-bold transition-colors disabled:opacity-50"
              >
                {isImporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                <span>Restore Database from Backup</span>
              </button>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
};
