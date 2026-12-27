import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Calendar, CreditCard, HardDrive, LogOut, ShieldAlert, Trash2 } from 'lucide-react';
import { ACADHUB_CONFIG } from '@acadhub/shared';
import { ExamTimetableModal } from '../../components/ExamTimetableModal';
import { SettingsProfileSkeleton } from '../../components/Skeletons';
import { useSession } from '../../context/SessionContext';
import { describeSignOutOutcome } from '../../lib/authLifecycle';
import { offlineDb } from '../../lib/offlineDb';

export function SettingsPage() {
  const navigate = useNavigate();
  const {
    profile,
    profileLoading,
    liveExams,
    examsLoaded,
    examsLoading,
    syncLiveExams,
    signOut,
    deleteAccount,
    clearSavedFiles,
    updateProfilePreferences,
    showToast
  } = useSession();
  const [autoRenew, setAutoRenew] = useState(true);
  const [quietStart, setQuietStart] = useState(profile.quietHoursStart || '22:00');
  const [quietEnd, setQuietEnd] = useState(profile.quietHoursEnd || '06:00');
  const [analyticsConsent, setAnalyticsConsent] = useState(profile.ndpaAnalyticsConsent);

  useEffect(() => {
    setQuietStart(profile.quietHoursStart || '22:00');
    setQuietEnd(profile.quietHoursEnd || '06:00');
    setAnalyticsConsent(profile.ndpaAnalyticsConsent);
  }, [profile.quietHoursStart, profile.quietHoursEnd, profile.ndpaAnalyticsConsent]);
  const [timetableOpen, setTimetableOpen] = useState(false);
  const [signOutModalOpen, setSignOutModalOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState('');

  const handleClearOffline = async () => {
    try {
      await offlineDb.offlineMaterials.clear();
    } catch {
      // Ignore IndexedDB unavailability in restricted browser contexts
    }
    clearSavedFiles();
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (confirmEmail.trim().toLowerCase() !== profile.email.toLowerCase()) {
      showToast('Email does not match your account email');
      return;
    }
    const res = await deleteAccount();
    if (!res.ok) {
      showToast(res.error ?? 'Unable to delete account');
      return;
    }
    setDeleteModalOpen(false);
    setConfirmEmail('');
    navigate('/', { replace: true });
  };

  return (
    <div className="max-w-4xl space-y-8">
      <div>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-ink tracking-tight">
          Account &amp; Settings
        </h1>
        <p className="text-sm text-slateWarm mt-1">
          Manage your profile, flexible Student Plus billing, exam timetable, offline storage, and NDPA privacy preferences.
        </p>
      </div>

      {/* Profile Summary */}
      {profileLoading && !profile.backendHydrated ? (
        <SettingsProfileSkeleton />
      ) : (
        <section className="card-float p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-full bg-wine text-white font-bold text-lg flex items-center justify-center">
              {profile.initials}
            </div>
            <div>
              <h2 className="font-serif text-xl font-semibold text-ink">{profile.fullName}</h2>
              <p className="text-xs text-slateWarm">
                {profile.email} · {profile.programmeLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setSignOutError(null);
              setSignOutModalOpen(true);
            }}
            className="px-4 py-2 rounded-full bg-oat hover:bg-wineSoft text-ink text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut size={14} />
            Sign out
          </button>
        </section>
      )}

      {/* Billing & Subscription */}
      <section className="card-float p-6 sm:p-7 space-y-5">
        <div className="flex items-center gap-2 text-wine">
          <CreditCard size={18} />
          <h2 className="font-serif text-xl font-semibold text-ink">Billing &amp; Plan</h2>
        </div>

        <div className="p-4 rounded-2xl bg-wineSoft/70 flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="px-2.5 py-0.5 rounded-full bg-white text-wine text-[11px] font-bold">
              Active Now
            </span>
            <p className="font-semibold text-sm text-ink mt-1.5">
              Student Free Access · ₦0 / month
            </p>
            <p className="text-xs text-slateWarm mt-0.5 leading-relaxed">
              Student Plus will be ₦{ACADHUB_CONFIG.studentPlusPriceNgnMonthly} / month via Paystack when paid plans launch. Core study tools and 3 courses stay free forever.
            </p>
          </div>
          <button
            type="button"
            onClick={() => showToast('All core study tools are currently free. No payment is required.')}
            className="min-h-[40px] px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
          >
            Manage Plan
          </button>
        </div>

        <label className="flex items-start justify-between gap-4 cursor-pointer">
          <div>
            <p className="text-sm font-semibold text-ink">Flexible monthly auto-renew</p>
            <p className="text-xs text-slateWarm mt-0.5 leading-relaxed">
              Turn on to renew ₦{ACADHUB_CONFIG.studentPlusPriceNgnMonthly}/month automatically when Student Plus opens, or leave off to pay one month at a time.
            </p>
          </div>
          <input
            id="settings-auto-renew"
            name="autoRenew"
            type="checkbox"
            checked={autoRenew}
            onChange={(e) => {
              setAutoRenew(e.target.checked);
              showToast(
                e.target.checked
                  ? 'Auto-renew preference saved for Student Plus'
                  : 'Switched to pay-one-month-at-a-time preference'
              );
            }}
            className="mt-1 h-4 w-4 accent-wine"
          />
        </label>
      </section>

      {/* Exam Timetable & Quiet Hours */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="card-float p-6 space-y-4">
          <div className="flex items-center gap-2 text-wine">
            <Calendar size={18} />
            <h2 className="font-serif text-xl font-semibold text-ink">Exam Timetable</h2>
          </div>
          <p className="text-xs text-slateWarm leading-relaxed">
            {examsLoading && !examsLoaded
              ? 'Loading your saved exam schedule...'
              : `${liveExams.length} exam ${liveExams.length === 1 ? 'date' : 'dates'} saved. AcadHub uses your timetable to sort revision priority and activate Exam Week reminders automatically.`}
          </p>
          <button
            type="button"
            onClick={() => setTimetableOpen(true)}
            className="px-4 py-2 rounded-full bg-wineSoft hover:bg-wineSoft/80 text-wineSoftInk text-xs font-semibold cursor-pointer"
          >
            Edit Exam Timetable
          </button>
        </div>

        <div className="card-float p-6 space-y-4">
          <h2 className="font-serif text-xl font-semibold text-ink">Quiet Hours (Africa/Lagos)</h2>
          <p className="text-xs text-slateWarm">
            Pause study reminders and pod pings during late-night rest windows.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slateWarm mb-1">Start</label>
              <input
                type="time"
                value={quietStart}
                onChange={(e) => {
                  const next = e.target.value;
                  setQuietStart(next);
                  void updateProfilePreferences({ quietHoursStart: next }).then((res) => {
                    if (!res.ok) showToast(res.error ?? 'Unable to update quiet hours');
                  });
                }}
                className="w-full px-3 py-2 rounded-xl bg-body border border-divider text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slateWarm mb-1">End</label>
              <input
                type="time"
                value={quietEnd}
                onChange={(e) => {
                  const next = e.target.value;
                  setQuietEnd(next);
                  void updateProfilePreferences({ quietHoursEnd: next }).then((res) => {
                    if (!res.ok) showToast(res.error ?? 'Unable to update quiet hours');
                  });
                }}
                className="w-full px-3 py-2 rounded-xl bg-body border border-divider text-xs"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Offline Storage & NDPA Privacy */}
      <section className="card-float p-6 sm:p-7 space-y-5">
        <div className="flex items-center gap-2 text-wine">
          <HardDrive size={18} />
          <h2 className="font-serif text-xl font-semibold text-ink">Offline Shelf &amp; NDPA Privacy</h2>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-divider/60">
          <div>
            <p className="text-sm font-semibold text-ink">Saved offline materials on this device</p>
            <p className="text-xs text-slateWarm mt-0.5">
              Past papers saved for offline reading automatically expire after {ACADHUB_CONFIG.offlineTtlDays} days.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClearOffline}
            className="px-4 py-2 rounded-full bg-oat hover:bg-wineSoft text-ink text-xs font-semibold cursor-pointer"
          >
            Clear offline files
          </button>
        </div>

        <label className="flex items-start justify-between gap-4 cursor-pointer">
          <div>
            <p className="text-sm font-semibold text-ink">NDPA product analytics consent</p>
            <p className="text-xs text-slateWarm mt-0.5">
              Allow anonymous feature usage metrics so we can improve offline reading and quiz speed.
            </p>
          </div>
          <input
            type="checkbox"
            checked={analyticsConsent}
            onChange={(e) => {
              const next = e.target.checked;
              setAnalyticsConsent(next);
              void updateProfilePreferences({ ndpaAnalyticsConsent: next }).then((res) => {
                if (res.ok) {
                  showToast('Privacy preference updated');
                } else {
                  setAnalyticsConsent(!next);
                  showToast(res.error ?? 'Unable to update privacy preference');
                }
              });
            }}
            className="mt-1 h-4 w-4 accent-wine"
          />
        </label>
      </section>

      {/* Account Deletion */}
      <section className="card-float p-6 sm:p-7 space-y-5">
        <div className="flex items-center gap-2 text-wine">
          <ShieldAlert size={18} />
          <h2 className="font-serif text-xl font-semibold text-ink">Delete Account</h2>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-ink">Permanently delete your account</p>
            <p className="text-xs text-slateWarm mt-0.5">
              Permanently remove your profile, study logs, and private messages under NDPA self-serve rights.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDeleteModalOpen(true)}
            className="px-4 py-2 rounded-full bg-oxblood hover:bg-wine text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Trash2 size={14} />
            Delete Account
          </button>
        </div>
      </section>

      <ExamTimetableModal
        open={timetableOpen}
        onClose={() => setTimetableOpen(false)}
        onChanged={syncLiveExams}
      />

      {signOutModalOpen ? (
        <div className="fixed inset-0 z-50 bg-ink/45 flex items-center justify-center p-4">
          <div className="card-float max-w-sm w-full p-6 sm:p-7 space-y-4 step-enter">
            <div>
              <h3 className="font-serif text-xl font-semibold text-ink">Sign out of acadhub?</h3>
              <p className="text-xs text-slateWarm mt-1.5 leading-relaxed">
                Your courses, pods, and study progress stay safely linked to your account.
              </p>
              {signOutError ? (
                <p className="text-xs font-semibold text-wine mt-3 leading-relaxed">{signOutError}</p>
              ) : null}
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={signingOut}
                onClick={() => {
                  setSignOutError(null);
                  setSignOutModalOpen(false);
                }}
                className="px-4 py-2 rounded-full bg-oat disabled:opacity-50 text-ink text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={signingOut}
                onClick={async () => {
                  if (signingOut) return;
                  setSignOutError(null);
                  setSigningOut(true);
                  try {
                    const result = await signOut({ silent: true });
                    const outcomeMessage = describeSignOutOutcome(result, 'standard');
                    if (result.status === 'failed') {
                      setSignOutError(outcomeMessage);
                      showToast(outcomeMessage);
                      return;
                    }
                    setSignOutModalOpen(false);
                    showToast(outcomeMessage);
                    navigate('/', { replace: true });
                  } finally {
                    setSigningOut(false);
                  }
                }}
                className="px-5 py-2 rounded-full bg-wine hover:bg-wineHover disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                {signingOut ? 'Signing out...' : 'Sign out'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {deleteModalOpen ? (
        <div className="fixed inset-0 z-50 bg-ink/45 flex items-center justify-center p-4">
          <form onSubmit={handleDeleteAccount} className="card-float max-w-md w-full p-6 space-y-4">
            <h3 className="font-serif text-xl font-semibold text-ink">Confirm account deletion</h3>
            <p className="text-xs text-slateWarm leading-relaxed">
              Type <strong className="text-ink">{profile.email}</strong> to permanently delete your AcadHub account, your pod uploads, and saved offline files. Any Course Pod you created is deleted for all its members, including its files and messages.
            </p>
            <input
              type="email"
              required
              value={confirmEmail}
              onChange={(e) => setConfirmEmail(e.target.value)}
              placeholder={profile.email}
              className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm focus:outline-none focus:border-wine"
            />
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                className="px-4 py-2 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-full bg-oxblood text-white text-xs font-semibold cursor-pointer"
              >
                Permanently Delete
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
