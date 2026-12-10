import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { BrandLogo } from '../../components/BrandLogo';
import { useSession } from '../../context/SessionContext';
import { COURSE_CATALOG } from '../../lib/seedData';

export function OnboardingPage() {
  const { profile, saveOnboarding, showToast } = useSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextUrl = searchParams.get('next') || '/app';

  const [step, setStep] = useState<1 | 2 | 3 | 'personalizing'>(1);
  const [programme, setProgramme] = useState<'full_time' | 'part_time'>(profile.programme);
  const [level, setLevel] = useState(profile.level);
  const [semester, setSemester] = useState('First Semester');

  const availableCourses = useMemo(
    () => COURSE_CATALOG.filter((c) => c.programme === programme),
    [programme]
  );

  const [selectedCodes, setSelectedCodes] = useState<string[]>(profile.enrolledCourseCodes);
  const [optInMatch, setOptInMatch] = useState(profile.matchingOptIn);
  const [style, setStyle] = useState<'quiet' | 'discussion' | 'mixed'>(profile.studyStyle);
  const [loadPhase, setLoadPhase] = useState(1);

  const toggleCourse = (code: string) => {
    setSelectedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const finishSetup = (skippedPreferences: boolean) => {
    const validForTrack = selectedCodes.filter((code) =>
      availableCourses.some((c) => c.code === code)
    );
    saveOnboarding({
      level,
      programme,
      enrolledCourseCodes: validForTrack,
      matchingOptIn: skippedPreferences ? false : optInMatch,
      studyStyle: style,
      skippedPreferences
    });
    setStep('personalizing');
  };

  useEffect(() => {
    if (step !== 'personalizing') return;
    const t1 = window.setTimeout(() => setLoadPhase(2), 650);
    const t2 = window.setTimeout(() => setLoadPhase(3), 1300);
    const t3 = window.setTimeout(() => {
      showToast('Your semester setup is ready.');
      navigate(nextUrl, { replace: true });
    }, 2000);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [step, navigate, nextUrl, showToast]);

  const progressPct = step === 'personalizing' ? 100 : Math.round((step / 3) * 100);
  const programmeLabel = programme === 'full_time' ? 'Full-Time' : 'Part-Time';

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slateWarm">Quick Semester Setup</span>
        <span className="px-3 py-1 rounded-full bg-wineSoft text-wineSoftInk text-xs font-bold">
          {step === 'personalizing' ? 'Personalizing' : `Step ${step} of 3`}
        </span>
      </div>

      <div className="h-1.5 w-full rounded-full bg-oat overflow-hidden">
        <div className="h-full bg-wine rounded-full transition-all duration-300" style={{ width: `${progressPct}%` }} />
      </div>

      <div className="card-float p-8 sm:p-11">
        {step === 1 ? (
          <div className="space-y-6">
            <div>
              <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink">Set up your academic track</h1>
              <p className="mt-1.5 text-sm text-slateWarm">
                Tailors your course shelf, past papers, and study matches.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">Institution</label>
                <select className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm">
                  <option>Lagos State University (LASU)</option>
                  <option>Request another university</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">Department</label>
                <select className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm">
                  <option>Computer Science</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-2">Programme Type</label>
              <div className="grid grid-cols-2 gap-3">
                {(
                  [
                    ['full_time', 'Full-Time'],
                    ['part_time', 'Part-Time']
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setProgramme(val)}
                    className={`py-3 rounded-xl text-sm font-semibold cursor-pointer ${
                      programme === val ? 'bg-wine text-white' : 'bg-body text-slateWarm'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-ink mb-2">Level</label>
                <div className="grid grid-cols-4 gap-2">
                  {['100L', '200L', '300L', '400L'].map((l) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => setLevel(l)}
                      className={`py-2 rounded-xl text-xs font-bold cursor-pointer ${
                        level === l ? 'bg-wine text-white' : 'bg-body text-slateWarm'
                      }`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-2">Semester</label>
                <div className="grid grid-cols-2 gap-2">
                  {['First Semester', 'Second Semester'].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSemester(s)}
                      className={`py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        semester === s ? 'bg-wine text-white' : 'bg-body text-slateWarm'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="pt-3 flex justify-end">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-7 py-3 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold cursor-pointer"
              >
                Continue to courses →
              </button>
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-6">
            <div>
              <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink">Pick your week-one courses</h1>
              <p className="mt-1.5 text-sm text-slateWarm">
                Select the {level} {programmeLabel} courses you are taking this semester. You can edit anytime.
              </p>
            </div>
            <div className="space-y-2.5">
              {availableCourses.map((c) => {
                const picked = selectedCodes.includes(c.code);
                return (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => toggleCourse(c.code)}
                    className={`w-full text-left p-4 rounded-2xl flex items-center justify-between gap-3 cursor-pointer ${
                      picked ? 'bg-wineSoft/70' : 'bg-body hover:bg-oatSoft'
                    }`}
                  >
                    <div>
                      <span className="font-mono text-xs font-bold text-wine">{c.code}</span>
                      <p className="text-sm font-bold text-ink">{c.title}</p>
                      <p className="text-xs text-slateWarm">
                        {c.pastPapersCount} past papers · {c.units} Units
                      </p>
                    </div>
                    <span
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold ${
                        picked ? 'bg-wine text-white' : 'bg-white text-ink shadow-sm'
                      }`}
                    >
                      {picked ? 'Added ✓' : '+ Add'}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="pt-3 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-5 py-2.5 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer"
              >
                ← Back
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="px-7 py-3 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold cursor-pointer"
              >
                Continue →
              </button>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-6">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-wine">Optional · Skippable</span>
              <h1 className="mt-1 font-serif text-2xl sm:text-3xl font-semibold text-ink">
                Study preferences &amp; matching
              </h1>
              <p className="mt-1.5 text-sm text-slateWarm">
                Helps match you with study partners who share your schedule and grit.
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-body flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-bold text-ink">Opt into 1-to-1 Partner Matching</p>
                <p className="text-xs text-slateWarm">Contact details stay private until accepted.</p>
              </div>
              <button
                type="button"
                onClick={() => setOptInMatch((v) => !v)}
                className={`px-4 py-2 rounded-full text-xs font-bold cursor-pointer ${
                  optInMatch ? 'bg-wine text-white' : 'bg-oat text-slateWarm'
                }`}
              >
                {optInMatch ? 'Opted In' : 'Off'}
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {(
                [
                  ['quiet', 'Quiet'],
                  ['discussion', 'Discussion'],
                  ['mixed', 'Mixed']
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setStyle(val)}
                  className={`py-2.5 rounded-xl text-xs font-semibold cursor-pointer ${
                    style === val ? 'bg-wine text-white' : 'bg-body text-slateWarm'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="pt-3 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-5 py-2.5 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer"
              >
                ← Back
              </button>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => finishSetup(true)}
                  className="text-xs font-semibold text-slateWarm hover:text-ink underline cursor-pointer"
                >
                  Skip for now
                </button>
                <button
                  type="button"
                  onClick={() => finishSetup(false)}
                  className="px-7 py-3 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold cursor-pointer"
                >
                  Personalize dashboard
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {step === 'personalizing' ? (
          <div className="py-8 text-center space-y-6">
            <div className="flex justify-center">
              <BrandLogo />
            </div>
            <div>
              <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink">
                Personalizing your dashboard...
              </h1>
              <p className="mt-1.5 text-sm text-slateWarm">
                Setting up your {level} {programmeLabel} courses and study shelf.
              </p>
            </div>
            <div className="max-w-sm mx-auto space-y-2.5 text-left text-xs">
              <div className="p-3 rounded-xl bg-wineSoft text-wineSoftInk font-semibold">
                ✓ Organizing your selected courses ({selectedCodes.length} added)
              </div>
              <div
                className={`p-3 rounded-xl ${
                  loadPhase >= 2 ? 'bg-wineSoft text-wineSoftInk font-semibold' : 'bg-body text-slateWarm'
                }`}
              >
                {loadPhase >= 2 ? '✓ Study preferences & Course Pod access ready' : 'Configuring study preferences...'}
              </div>
              <div
                className={`p-3 rounded-xl ${
                  loadPhase >= 3 ? 'bg-wineSoft text-wineSoftInk font-semibold' : 'bg-body text-slateWarm'
                }`}
              >
                {loadPhase >= 3 ? '✓ Offline shelf & Flip timers ready' : 'Preparing your offline shelf...'}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
