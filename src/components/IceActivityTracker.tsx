import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  ExternalLink,
  FileSearch,
  Flag,
  Gavel,
  MapPin,
  Newspaper,
  Plus,
  Scale,
  Search,
  ShieldAlert,
  ThumbsUp,
  X,
} from 'lucide-react';
import { STATES_BY_CODE, STATES_METADATA } from '../data/statesMetadata';
import { projectUsCoordinates, resolveZipPlace } from '../lib/geo';
import { getDomainFromUrl, isValidHttpsUrl } from '../lib/storage';
import {
  CaseStatus,
  ICE_MISCONDUCT_CATEGORIES,
  IceActivityReport,
  IceDivision,
  IceMisconductCategory,
  IceMisconductRecord,
  IceReportType,
  LocationFilter,
  SOURCE_ORIGINS,
  SourceOrigin,
  VERIFICATION_TIERS,
  VerificationTier,
} from '../types';

interface IceActivityTrackerProps {
  reports: IceActivityReport[];
  misconductRecords: IceMisconductRecord[];
  votes: Record<string, 'corroborate' | 'dispute'>;
  location: LocationFilter;
  cooldownRemainingSec: number;
  onVote: (reportId: string, kind: 'corroborate' | 'dispute') => void;
  onSubmitReport: (
    report: Omit<IceActivityReport, 'id' | 'timestamp' | 'corroborations' | 'disputes' | 'isUserSubmitted'>
  ) => void;
  onSubmitMisconduct: (record: Omit<IceMisconductRecord, 'id' | 'isUserSubmitted' | 'submittedAt'>) => void;
}

type IceSubView = 'misconduct' | 'activity' | 'oversight';

const REPORT_TYPE_STYLE: Record<
  IceReportType,
  { fill: string; ring: string; badge: string; letter: string }
> = {
  Raid: {
    fill: '#B91C1C',
    ring: '#FCA5A5',
    badge:
      'bg-red-50 text-red-900 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900',
    letter: 'R',
  },
  Checkpoint: {
    fill: '#B45309',
    ring: '#FCD34D',
    badge:
      'bg-amber-50 text-amber-950 border-amber-300 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800',
    letter: 'C',
  },
  Sighting: {
    fill: '#1E3A8A',
    ring: '#93C5FD',
    badge:
      'bg-blue-50 text-blue-950 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800',
    letter: 'S',
  },
  Transport: {
    fill: '#0F766E',
    ring: '#5EEAD4',
    badge:
      'bg-teal-50 text-teal-950 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800',
    letter: 'T',
  },
};

const ICE_LOOKUP_PRESETS = [
  'ICE misconduct',
  'ICE detention abuse',
  'DHS OIG inspection',
  'ICE wrongful detention',
  'ICE excessive force',
  'ICE medical neglect',
] as const;

function formatTimestamps(iso: string): { relative: string; exact: string } {
  const date = new Date(iso);
  const diffMs = Math.max(0, Date.now() - date.getTime());
  const mins = Math.floor(diffMs / 60000);
  let relative = 'Just now';
  if (mins < 60) {
    relative = `${Math.max(1, mins)}m ago`;
  } else if (mins < 1440) {
    relative = `${Math.floor(mins / 60)}h ago`;
  } else {
    relative = `${Math.floor(mins / 1440)}d ago`;
  }

  const exact = date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  return { relative, exact };
}

function getCredibilityStatus(report: IceActivityReport): {
  label: 'Community Corroborated' | 'Community Reported' | 'Disputed — Verify Locally';
  isCorroborated: boolean;
  classes: string;
} {
  const net = report.corroborations - report.disputes;
  if (report.disputes >= 3 && report.disputes >= report.corroborations) {
    return {
      label: 'Disputed — Verify Locally',
      isCorroborated: false,
      classes:
        'bg-amber-50 text-amber-950 border-amber-300 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800',
    };
  }
  if (report.corroborations >= 3 && net >= 2) {
    return {
      label: 'Community Corroborated',
      isCorroborated: true,
      classes:
        'bg-emerald-50 text-emerald-950 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
    };
  }
  return {
    label: 'Community Reported',
    isCorroborated: false,
    classes:
      'bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
  };
}

export const IceActivityTracker: React.FC<IceActivityTrackerProps> = ({
  reports,
  misconductRecords,
  votes,
  location,
  cooldownRemainingSec,
  onVote,
  onSubmitReport,
  onSubmitMisconduct,
}) => {
  const [subView, setSubView] = useState<IceSubView>('misconduct');
  const [scope, setScope] = useState<'national' | 'local'>(
    location.state ? 'local' : 'national'
  );

  // Activity map filters & form
  const [typeFilter, setTypeFilter] = useState<'All' | IceReportType>('All');
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [showActivityForm, setShowActivityForm] = useState(false);
  const [formType, setFormType] = useState<IceReportType>('Sighting');
  const [formCity, setFormCity] = useState(location.city || '');
  const [formState, setFormState] = useState(location.state || 'ME');
  const [formZip, setFormZip] = useState(location.zip || '');
  const [formSummary, setFormSummary] = useState('');
  const [formSourceUrl, setFormSourceUrl] = useState('');
  const [activityFormError, setActivityFormError] = useState('');

  // Misconduct & News filters & form
  const [misSearch, setMisSearch] = useState('');
  const [misCategoryFilter, setMisCategoryFilter] = useState<'all' | IceMisconductCategory>('all');
  const [misDivisionFilter, setMisDivisionFilter] = useState<'all' | IceDivision>('all');
  const [misTierFilter, setMisTierFilter] = useState<'all' | VerificationTier>('all');
  const [showMisconductForm, setShowMisconductForm] = useState(false);

  const [mTitle, setMTitle] = useState('');
  const [mDivision, setMDivision] = useState<IceDivision>('ICE ERO');
  const [mFacility, setMFacility] = useState('');
  const [mCity, setMCity] = useState(location.city || '');
  const [mState, setMState] = useState(location.state || 'ME');
  const [mZip, setMZip] = useState(location.zip || '');
  const [mDate, setMDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [mCategory, setMCategory] = useState<IceMisconductCategory>('detention_abuse_medical');
  const [mTier, setMTier] = useState<VerificationTier>('verified_news_public');
  const [mCaseStatus, setMCaseStatus] = useState<CaseStatus>('Under Investigation');
  const [mDocket, setMDocket] = useState('');
  const [mSummary, setMSummary] = useState('');
  const [mSourceTitle, setMSourceTitle] = useState('');
  const [mSourceUrl, setMSourceUrl] = useState('');
  const [mSourceOrigin, setMSourceOrigin] = useState<SourceOrigin>('social_news_video');
  const [misFormError, setMisFormError] = useState('');

  // Shared anti-spam math state
  const [mathNums, setMathNums] = useState<[number, number]>(() => [
    Math.floor(Math.random() * 7) + 2,
    Math.floor(Math.random() * 7) + 2,
  ]);
  const [mathAnswer, setMathAnswer] = useState('');

  // Oversight lookup state
  const [lookupPreset, setLookupPreset] = useState<string>(ICE_LOOKUP_PRESETS[0]);
  const [lookupCustom, setLookupCustom] = useState('');

  const resetMath = () => {
    setMathAnswer('');
    setMathNums([Math.floor(Math.random() * 7) + 2, Math.floor(Math.random() * 7) + 2]);
  };

  const filteredReports = useMemo(() => {
    return [...reports]
      .filter((r) => {
        if (scope === 'local' && location.state && r.state !== location.state) {
          return false;
        }
        if (typeFilter !== 'All' && r.type !== typeFilter) {
          return false;
        }
        return true;
      })
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [reports, scope, location.state, typeFilter]);

  const selectedReport = useMemo(
    () => filteredReports.find((r) => r.id === selectedReportId) || null,
    [filteredReports, selectedReportId]
  );

  const filteredMisconduct = useMemo(() => {
    const q = misSearch.trim().toLowerCase();
    return [...misconductRecords]
      .filter((rec) => {
        if (scope === 'local' && location.state && rec.state !== location.state) {
          return false;
        }
        if (misCategoryFilter !== 'all' && rec.category !== misCategoryFilter) {
          return false;
        }
        if (misDivisionFilter !== 'all' && rec.division !== misDivisionFilter) {
          return false;
        }
        if (misTierFilter !== 'all' && rec.verificationTier !== misTierFilter) {
          return false;
        }
        if (q) {
          const hay = [
            rec.title,
            rec.division,
            rec.facilityOrUnit,
            rec.city,
            rec.state,
            STATES_BY_CODE[rec.state]?.name || '',
            rec.zip,
            rec.docketOrReportNumber || '',
            rec.summary,
            ...rec.sources.map((s) => `${s.title} ${s.publisher || ''}`),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [
    misconductRecords,
    scope,
    location.state,
    misCategoryFilter,
    misDivisionFilter,
    misTierFilter,
    misSearch,
  ]);

  const handleReportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setActivityFormError('');

    if (cooldownRemainingSec > 0) {
      setActivityFormError(`Rate-limit cooldown active. Please wait ${cooldownRemainingSec}s.`);
      return;
    }
    if (!formCity.trim() || !formState) {
      setActivityFormError('City and state are required.');
      return;
    }
    if (formZip.trim() && !/^\d{5}$/.test(formZip.trim())) {
      setActivityFormError('ZIP code must be 5 digits if provided.');
      return;
    }
    if (formSummary.trim().length < 15) {
      setActivityFormError('Provide a concise factual description (at least 15 characters).');
      return;
    }
    if (formSourceUrl.trim() && !isValidHttpsUrl(formSourceUrl)) {
      setActivityFormError('Optional reference link must be a valid https:// URL.');
      return;
    }
    if (parseInt(mathAnswer.trim(), 10) !== mathNums[0] + mathNums[1]) {
      setActivityFormError('Anti-spam math verification answer is incorrect.');
      return;
    }

    const stMeta = STATES_BY_CODE[formState];
    const resolvedZip = formZip.trim() ? resolveZipPlace(formZip.trim()) : null;
    const lat = resolvedZip?.lat ?? stMeta?.lat ?? 39.8283;
    const lng = resolvedZip?.lng ?? stMeta?.lng ?? -98.5795;

    onSubmitReport({
      type: formType,
      city: formCity.trim(),
      state: formState,
      zip: formZip.trim() || stMeta?.zipSample || '00000',
      lat,
      lng,
      summary: formSummary.trim(),
      sourceUrl: formSourceUrl.trim() || undefined,
    });

    setFormSummary('');
    setFormSourceUrl('');
    resetMath();
    setShowActivityForm(false);
    setScope('national');
  };

  const handleMisconductSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setMisFormError('');

    if (cooldownRemainingSec > 0) {
      setMisFormError(`Rate-limit cooldown active. Please wait ${cooldownRemainingSec}s.`);
      return;
    }
    if (mTitle.trim().length < 5) {
      setMisFormError('Provide a factual headline or incident title (at least 5 characters).');
      return;
    }
    if (mFacility.trim().length < 2) {
      setMisFormError('Specify the ICE field office, detention center, or task force unit.');
      return;
    }
    if (!mCity.trim() || !mState) {
      setMisFormError('City and state are required.');
      return;
    }
    if (mZip.trim() && !/^\d{5}$/.test(mZip.trim())) {
      setMisFormError('ZIP code must be 5 digits if provided.');
      return;
    }
    if (mSummary.trim().length < 20) {
      setMisFormError('Provide an objective factual summary (at least 20 characters).');
      return;
    }
    if (!mSourceTitle.trim() || !isValidHttpsUrl(mSourceUrl)) {
      setMisFormError('A source title and valid https:// citation URL are required.');
      return;
    }
    if (parseInt(mathAnswer.trim(), 10) !== mathNums[0] + mathNums[1]) {
      setMisFormError('Anti-spam math verification answer is incorrect.');
      return;
    }

    const stMeta = STATES_BY_CODE[mState];
    const resolvedZip = mZip.trim() ? resolveZipPlace(mZip.trim()) : null;
    const lat = resolvedZip?.lat ?? stMeta?.lat ?? 39.8283;
    const lng = resolvedZip?.lng ?? stMeta?.lng ?? -98.5795;
    const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(mDate)
      ? mDate
      : new Date().toISOString().slice(0, 10);

    onSubmitMisconduct({
      title: mTitle.trim(),
      division: mDivision,
      facilityOrUnit: mFacility.trim(),
      city: mCity.trim(),
      state: mState,
      zip: mZip.trim() || stMeta?.zipSample || '04101',
      lat,
      lng,
      date: cleanDate,
      year: parseInt(cleanDate.slice(0, 4), 10) || new Date().getFullYear(),
      category: mCategory,
      verificationTier: mTier,
      caseStatus: mCaseStatus,
      docketOrReportNumber: mDocket.trim() || undefined,
      summary: mSummary.trim(),
      sources: [
        {
          id: `ice-src-${Date.now()}`,
          title: mSourceTitle.trim(),
          url: mSourceUrl.trim(),
          origin: mSourceOrigin,
          publisher: getDomainFromUrl(mSourceUrl.trim()),
          datePublished: cleanDate,
          isUserSubmitted: true,
        },
      ],
    });

    setMTitle('');
    setMFacility('');
    setMDocket('');
    setMSummary('');
    setMSourceTitle('');
    setMSourceUrl('');
    resetMath();
    setShowMisconductForm(false);
    setScope('national');
  };

  // Live Federal Oversight & Investigative News Lookup links
  const lookupStateMeta = location.state ? STATES_BY_CODE[location.state] : undefined;
  const activeLookupQuery = (lookupCustom.trim() || lookupPreset).trim();
  const lookupGeoScope = lookupStateMeta ? lookupStateMeta.name : 'United States';
  const encodedIceFull = encodeURIComponent(`${lookupGeoScope} ${activeLookupQuery}`);
  const encodedIceQuery = encodeURIComponent(activeLookupQuery);

  const oversightGroups = [
    {
      title: 'Official DHS & ICE Federal Oversight',
      icon: Scale,
      links: [
        {
          label: 'DHS Office of Inspector General (OIG) — Audits & Detention Inspections',
          desc: 'Official federal inspector general findings on ICE facilities, medical care, and agent misconduct',
          url: 'https://www.oig.dhs.gov/reports/audits-inspections-and-evaluations',
        },
        {
          label: 'DHS Office for Civil Rights & Civil Liberties (CRCL)',
          desc: 'Civil rights oversight memos, detention condition complaints, and systemic recommendations',
          url: 'https://www.dhs.gov/office-civil-rights-and-civil-liberties',
        },
        {
          label: 'ICE FOIA Electronic Reading Room & Detainee Death Reporting',
          desc: 'Publicly released detention inspection reports, use-of-force logs, and custodial death reviews',
          url: 'https://www.ice.gov/foia/library',
        },
      ],
    },
    {
      title: 'Federal Court Dockets & Accountability Databases',
      icon: Gavel,
      links: [
        {
          label: `CourtListener RECAP Federal Dockets (${lookupGeoScope})`,
          desc: `Search federal civil rights, FTCA, and criminal filings for "${activeLookupQuery}"`,
          url: `https://www.courtlistener.com/?q=${encodedIceFull}`,
        },
        {
          label: 'TRAC Immigration (Syracuse University)',
          desc: 'Independent FOIA-driven detention counts, ICE ERO arrests, and facility inspection metrics',
          url: 'https://trac.syr.edu/immigration/',
        },
        {
          label: 'MuckRock — DHS & ICE Open Records Requests',
          desc: `Browse active FOIA releases and agency correspondence for "${activeLookupQuery}"`,
          url: `https://www.muckrock.com/foi/list/?q=${encodedIceFull}`,
        },
      ],
    },
    {
      title: 'Investigative News Reports & Journalism Archives',
      icon: Newspaper,
      links: [
        {
          label: `Google News Investigative Feed (${lookupGeoScope})`,
          desc: `Live news aggregation matching "${lookupGeoScope} ${activeLookupQuery}"`,
          url: `https://news.google.com/search?q=${encodedIceFull}`,
        },
        {
          label: 'ProPublica — ICE & Immigration Detention Investigations',
          desc: `Search ProPublica investigative series for "${activeLookupQuery}"`,
          url: `https://www.propublica.org/search?qss=${encodedIceQuery}`,
        },
        {
          label: 'Associated Press & Reuters ICE Reporting',
          desc: `Wire investigations, federal indictments, and detention oversight coverage`,
          url: `https://apnews.com/search?q=${encodedIceFull}`,
        },
      ],
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white tracking-tight">
            ICE Misconduct, News & Activity Tracker
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
            Track DHS OIG detention inspections, federal indictments, wrongful detention findings,
            investigative news reports, and community-corroborated ICE field activity nationwide.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {subView === 'misconduct' ? (
            <button
              type="button"
              onClick={() => {
                setShowMisconductForm((v) => !v);
                setShowActivityForm(false);
              }}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-md bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showMisconductForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>{showMisconductForm ? 'Close Form' : 'Log ICE Misconduct / News'}</span>
            </button>
          ) : subView === 'activity' ? (
            <button
              type="button"
              onClick={() => {
                setShowActivityForm((v) => !v);
                setShowMisconductForm(false);
              }}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-md bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showActivityForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>{showActivityForm ? 'Close Report Form' : 'Submit Activity Sighting'}</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Sub-Navigation Bar & National/Local Scope Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-1 border-b border-slate-200 dark:border-slate-800">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 p-1">
          <button
            type="button"
            onClick={() => setSubView('misconduct')}
            className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              subView === 'misconduct'
                ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-950 dark:text-white'
                : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Misconduct & News ({misconductRecords.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('activity')}
            className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              subView === 'activity'
                ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-950 dark:text-white'
                : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>Live Activity Map ({reports.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('oversight')}
            className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              subView === 'oversight'
                ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-950 dark:text-white'
                : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <FileSearch className="w-3.5 h-3.5" />
            <span>DHS OIG & News Lookup</span>
          </button>
        </div>

        <div className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 p-1">
          <button
            type="button"
            onClick={() => setScope('national')}
            className={`min-h-[34px] rounded-sm px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              scope === 'national'
                ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-950 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            National
          </button>
          <button
            type="button"
            disabled={!location.state}
            onClick={() => setScope('local')}
            className={`min-h-[34px] rounded-sm px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-40 cursor-pointer ${
              scope === 'local'
                ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-950 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            {location.state ? `Local (${location.state})` : 'Select State'}
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* SUB-VIEW 1: ICE MISCONDUCT DOSSIERS & INVESTIGATIVE NEWS REPORTS      */}
      {/* ===================================================================== */}
      {subView === 'misconduct' && (
        <div className="space-y-5">
          {/* Submission Form Drawer for ICE Misconduct / News Report */}
          {showMisconductForm && (
            <section className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#11192B] p-5 sm:p-6">
              <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-base font-semibold text-slate-950 dark:text-white">
                  Log ICE Misconduct Dossier or Investigative News Report
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  Requires an objective factual summary and a verifiable <code className="font-mono">https://</code> source link (DHS OIG report, federal court docket, FOIA release, or investigative news article). Syncs automatically across linked devices.
                </p>
              </div>

              <form onSubmit={handleMisconductSubmit} className="mt-4 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
                  <div className="md:col-span-6">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Report / Incident Headline *
                    </label>
                    <input
                      type="text"
                      required
                      value={mTitle}
                      onChange={(e) => setMTitle(e.target.value)}
                      placeholder="e.g. DHS OIG Inspection: Medical Neglect at Contract Detention Center"
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>

                  <div className="md:col-span-3">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      ICE / DHS Division *
                    </label>
                    <select
                      value={mDivision}
                      onChange={(e) => setMDivision(e.target.value as IceDivision)}
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="ICE ERO">ICE ERO</option>
                      <option value="ICE HSI">ICE HSI</option>
                      <option value="DHS / Detention Contractor">DHS / Detention Contractor</option>
                      <option value="ICE OPLA / Joint Task Force">ICE OPLA / Joint Task Force</option>
                    </select>
                  </div>

                  <div className="md:col-span-3">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Date *
                    </label>
                    <input
                      type="date"
                      required
                      value={mDate}
                      onChange={(e) => setMDate(e.target.value)}
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm font-mono text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="sm:col-span-2 lg:col-span-1">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Facility / Field Office *
                    </label>
                    <input
                      type="text"
                      required
                      value={mFacility}
                      onChange={(e) => setMFacility(e.target.value)}
                      placeholder="e.g. Boston ERO / Krome Center"
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      City *
                    </label>
                    <input
                      type="text"
                      required
                      value={mCity}
                      onChange={(e) => setMCity(e.target.value)}
                      placeholder="e.g. Portland"
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      State *
                    </label>
                    <select
                      value={mState}
                      onChange={(e) => setMState(e.target.value)}
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm text-slate-900 dark:text-slate-100"
                    >
                      {STATES_METADATA.slice()
                        .sort((a, b) => a.name.localeCompare(b.name))
                        .map((s) => (
                          <option key={s.code} value={s.code}>
                            {s.name} ({s.code})
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      5-Digit ZIP
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={5}
                      value={mZip}
                      onChange={(e) => setMZip(e.target.value.replace(/\D/g, ''))}
                      placeholder="04101"
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Misconduct / Report Category
                    </label>
                    <select
                      value={mCategory}
                      onChange={(e) => setMCategory(e.target.value as IceMisconductCategory)}
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-2.5 text-xs font-medium text-slate-900 dark:text-slate-100"
                    >
                      {Object.entries(ICE_MISCONDUCT_CATEGORIES).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Evidentiary Verification Tier
                    </label>
                    <select
                      value={mTier}
                      onChange={(e) => setMTier(e.target.value as VerificationTier)}
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-2.5 text-xs font-medium text-slate-900 dark:text-slate-100"
                    >
                      {Object.values(VERIFICATION_TIERS).map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.shortLabel}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Case / Review Status
                    </label>
                    <select
                      value={mCaseStatus}
                      onChange={(e) => setMCaseStatus(e.target.value as CaseStatus)}
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-2.5 text-xs font-medium text-slate-900 dark:text-slate-100"
                    >
                      <option value="Closed / Adjudicated">Closed / Adjudicated</option>
                      <option value="Civil Settlement">Civil Settlement</option>
                      <option value="Pending Trial">Pending Trial</option>
                      <option value="Under Investigation">Under Investigation</option>
                      <option value="Decertified / Revoked">Decertified / Revoked</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      DHS OIG / Court Docket # (Optional)
                    </label>
                    <input
                      type="text"
                      value={mDocket}
                      onChange={(e) => setMDocket(e.target.value)}
                      placeholder="e.g. DHS OIG-24-42"
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Objective Factual Summary *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={mSummary}
                    onChange={(e) => setMSummary(e.target.value)}
                    placeholder="Summarize documented findings, court allegations, inspection results, or verified news reporting…"
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 p-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Primary Citation Title *
                    </label>
                    <input
                      type="text"
                      required
                      value={mSourceTitle}
                      onChange={(e) => setMSourceTitle(e.target.value)}
                      placeholder="e.g. DHS OIG Audit Report / AP News"
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Source URL (HTTPS only) *
                    </label>
                    <input
                      type="url"
                      required
                      value={mSourceUrl}
                      onChange={(e) => setMSourceUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Source Classification
                    </label>
                    <select
                      value={mSourceOrigin}
                      onChange={(e) => setMSourceOrigin(e.target.value as SourceOrigin)}
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-2.5 text-xs font-medium text-slate-900 dark:text-slate-100"
                    >
                      {Object.entries(SOURCE_ORIGINS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
                  <div className="w-56">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Anti-Spam Check: {mathNums[0]} + {mathNums[1]} = ?
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      value={mathAnswer}
                      onChange={(e) => setMathAnswer(e.target.value)}
                      placeholder="Enter sum"
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={cooldownRemainingSec > 0}
                    className="min-h-[40px] rounded-md bg-slate-900 dark:bg-slate-100 px-5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    {cooldownRemainingSec > 0
                      ? `Wait ${cooldownRemainingSec}s`
                      : 'Save to ICE Misconduct Ledger'}
                  </button>
                </div>

                {misFormError && (
                  <p className="text-xs font-medium text-red-700 dark:text-red-400 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{misFormError}</span>
                  </p>
                )}
              </form>
            </section>
          )}

          {/* Filter Toolbar */}
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192B] p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5 relative">
                <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={misSearch}
                  onChange={(e) => setMisSearch(e.target.value)}
                  placeholder="Search facility, city, DHS OIG docket, news outlet, keyword…"
                  aria-label="Search ICE misconduct and news reports"
                  className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-950"
                />
              </div>

              <div className="md:col-span-3">
                <select
                  value={misCategoryFilter}
                  onChange={(e) =>
                    setMisCategoryFilter(e.target.value as 'all' | IceMisconductCategory)
                  }
                  aria-label="Filter ICE misconduct by category"
                  className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-2.5 text-xs font-medium text-slate-800 dark:text-slate-200"
                >
                  <option value="all">All Misconduct & News Categories</option>
                  {Object.entries(ICE_MISCONDUCT_CATEGORIES).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <select
                  value={misDivisionFilter}
                  onChange={(e) => setMisDivisionFilter(e.target.value as 'all' | IceDivision)}
                  aria-label="Filter by ICE division"
                  className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-2.5 text-xs font-medium text-slate-800 dark:text-slate-200"
                >
                  <option value="all">All Divisions</option>
                  <option value="ICE ERO">ICE ERO</option>
                  <option value="ICE HSI">ICE HSI</option>
                  <option value="DHS / Detention Contractor">Detention Contractor</option>
                  <option value="ICE OPLA / Joint Task Force">OPLA / Task Force</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <select
                  value={misTierFilter}
                  onChange={(e) => setMisTierFilter(e.target.value as 'all' | VerificationTier)}
                  aria-label="Filter by evidentiary tier"
                  className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-2.5 text-xs font-medium text-slate-800 dark:text-slate-200"
                >
                  <option value="all">All Tiers</option>
                  {Object.values(VERIFICATION_TIERS).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800">
              <span>
                Showing{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                  {filteredMisconduct.length}
                </strong>{' '}
                documented ICE misconduct & investigative news records
              </span>
              {(misSearch ||
                misCategoryFilter !== 'all' ||
                misDivisionFilter !== 'all' ||
                misTierFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setMisSearch('');
                    setMisCategoryFilter('all');
                    setMisDivisionFilter('all');
                    setMisTierFilter('all');
                  }}
                  className="font-semibold text-slate-800 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white underline underline-offset-4 cursor-pointer"
                >
                  Reset filters
                </button>
              )}
            </div>
          </section>

          {/* Misconduct & News Docket List */}
          {filteredMisconduct.length === 0 ? (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192B] p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                No ICE misconduct or news dossiers match your active filters.
              </p>
              <div className="flex items-center justify-center gap-4 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setScope('national');
                    setMisSearch('');
                    setMisCategoryFilter('all');
                    setMisDivisionFilter('all');
                    setMisTierFilter('all');
                  }}
                  className="font-semibold text-slate-900 dark:text-white underline underline-offset-4 cursor-pointer"
                >
                  Show all national records
                </button>
                <button
                  type="button"
                  onClick={() => setSubView('oversight')}
                  className="font-semibold text-blue-900 dark:text-sky-400 underline underline-offset-4 cursor-pointer"
                >
                  Run live DHS OIG & News lookup
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredMisconduct.map((rec) => {
                const tierMeta = VERIFICATION_TIERS[rec.verificationTier];
                const catMeta = ICE_MISCONDUCT_CATEGORIES[rec.category];
                return (
                  <article
                    key={rec.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192B] p-5 space-y-3"
                  >
                    {/* Quiet Metadata Kicker Line */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {rec.division}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {rec.facilityOrUnit}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {rec.city}, {rec.state}{' '}
                          <span className="font-mono tabular-nums">{rec.zip}</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{rec.date}</span>
                        {rec.docketOrReportNumber && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-slate-700 dark:text-slate-300">
                              Ref: {rec.docketOrReportNumber}
                            </span>
                          </>
                        )}
                      </div>
                      <span
                        className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-[11px] font-semibold ${tierMeta.badgeClasses}`}
                      >
                        {tierMeta.shortLabel}
                      </span>
                    </div>

                    {/* Title & Mandatory Presumed Innocent Legal Notice */}
                    <div className="space-y-1.5">
                      <h2 className="text-base sm:text-lg font-semibold text-slate-950 dark:text-white leading-snug">
                        {rec.title}
                      </h2>

                      {tierMeta.requiresPresumedInnocentNotice && (
                        <div className="inline-flex items-center gap-1.5 rounded-sm border border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 px-2.5 py-1 text-[11px] font-bold tracking-wide text-amber-950 dark:text-amber-200">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>LEGAL NOTICE: PRESUMED INNOCENT PENDING TRIAL</span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {catMeta.label}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Status: {rec.caseStatus}</span>
                        {rec.isUserSubmitted && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-slate-500 dark:text-slate-400">
                              User Logged
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <p className="text-sm text-slate-800 dark:text-slate-300 leading-relaxed max-w-4xl">
                      {rec.summary}
                    </p>

                    {/* Attached Reference Links Grouped by Origin */}
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Cited Public Records, Oversight Audits & News Reports ({rec.sources.length})
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {rec.sources.map((src) => (
                          <a
                            key={src.id}
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group flex items-start justify-between gap-2 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3 py-2 hover:border-slate-400 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 group-hover:text-blue-900 dark:group-hover:text-sky-400 group-hover:underline leading-snug">
                                {src.title}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5">
                                <span>{SOURCE_ORIGINS[src.origin].label}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">
                                  {src.publisher || getDomainFromUrl(src.url)}
                                </span>
                              </div>
                            </div>
                            <ExternalLink className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 group-hover:text-blue-900 dark:group-hover:text-sky-400 shrink-0 mt-0.5" />
                          </a>
                        ))}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-VIEW 2: LIVE ICE ACTIVITY MAP & COMMUNITY CORROBORATION FEED      */}
      {/* ===================================================================== */}
      {subView === 'activity' && (
        <div className="space-y-6">
          {/* Anonymous Report Submission Drawer */}
          {showActivityForm && (
            <section className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#11192B] p-5 sm:p-6">
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h2 className="text-base font-semibold text-slate-950 dark:text-white">
                    Log Anonymous ICE Activity Report (No Login Required)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    Saved directly to your offline IndexedDB ledger. Reports start as &ldquo;Community
                    Reported&rdquo; and upgrade to &ldquo;Community Corroborated&rdquo; upon verification.
                  </p>
                </div>
              </div>

              <form onSubmit={handleReportSubmit} className="mt-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Activity Type
                    </label>
                    <select
                      value={formType}
                      onChange={(e) => setFormType(e.target.value as IceReportType)}
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="Raid">Raid</option>
                      <option value="Checkpoint">Checkpoint</option>
                      <option value="Sighting">Sighting</option>
                      <option value="Transport">Transport</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      City / Town *
                    </label>
                    <input
                      type="text"
                      required
                      value={formCity}
                      onChange={(e) => setFormCity(e.target.value)}
                      placeholder="e.g. Portland"
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      State *
                    </label>
                    <select
                      value={formState}
                      onChange={(e) => setFormState(e.target.value)}
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm text-slate-900 dark:text-slate-100"
                    >
                      {STATES_METADATA.slice()
                        .sort((a, b) => a.name.localeCompare(b.name))
                        .map((s) => (
                          <option key={s.code} value={s.code}>
                            {s.name} ({s.code})
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      5-Digit ZIP
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={5}
                      value={formZip}
                      onChange={(e) => setFormZip(e.target.value.replace(/\D/g, ''))}
                      placeholder="04101"
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Factual Observation Details *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={formSummary}
                    onChange={(e) => setFormSummary(e.target.value)}
                    placeholder="Describe vehicle types, agency markings, exact intersection/corridor, and time observed…"
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 p-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-end">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Optional Corroborating Link (HTTPS only)
                    </label>
                    <input
                      type="url"
                      value={formSourceUrl}
                      onChange={(e) => setFormSourceUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>

                  <div className="flex flex-wrap items-end gap-3">
                    <div className="flex-1 min-w-[160px]">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Anti-Spam Check: {mathNums[0]} + {mathNums[1]} = ?
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        value={mathAnswer}
                        onChange={(e) => setMathAnswer(e.target.value)}
                        placeholder="Enter sum"
                        className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={cooldownRemainingSec > 0}
                      className="min-h-[40px] rounded-md bg-slate-900 dark:bg-slate-100 px-5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      {cooldownRemainingSec > 0
                        ? `Wait ${cooldownRemainingSec}s`
                        : 'Publish Anonymous Report'}
                    </button>
                  </div>
                </div>

                {activityFormError && (
                  <p className="text-xs font-medium text-red-700 dark:text-red-400 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{activityFormError}</span>
                  </p>
                )}
              </form>
            </section>
          )}

          {/* Type Filter Buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(['All', 'Raid', 'Checkpoint', 'Sighting', 'Transport'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`min-h-[38px] rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  typeFilter === t
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-950'
                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {/* Interactive U.S. Map (with Alaska & Hawaii Insets) */}
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192B] p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Interactive U.S. Incident Map (Click any pin to inspect report)
              </span>
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                {(['Raid', 'Checkpoint', 'Sighting', 'Transport'] as const).map((t) => (
                  <span key={t} className="inline-flex items-center gap-1.5">
                    <span
                      className="w-3 h-3 rounded-full inline-flex items-center justify-center text-[8px] font-bold text-white"
                      style={{ backgroundColor: REPORT_TYPE_STYLE[t].fill }}
                    >
                      {REPORT_TYPE_STYLE[t].letter}
                    </span>
                    <span>{t}</span>
                  </span>
                ))}
              </div>
            </div>

            <div className="relative rounded-md border border-slate-200 dark:border-slate-800 bg-[#EEF2F6] dark:bg-[#0B1222] overflow-hidden">
              <svg
                viewBox="0 0 960 580"
                className="w-full h-auto block"
                role="img"
                aria-label="United States map with Alaska and Hawaii insets showing clickable ICE activity pins"
              >
                <g
                  className="stroke-slate-300 dark:stroke-slate-800"
                  strokeWidth="0.7"
                  strokeDasharray="3 4"
                  opacity="0.7"
                >
                  <line x1="60" y1="145" x2="905" y2="145" />
                  <line x1="60" y1="265" x2="905" y2="265" />
                  <line x1="60" y1="385" x2="905" y2="385" />
                  <line x1="250" y1="40" x2="250" y2="445" />
                  <line x1="480" y1="40" x2="480" y2="445" />
                  <line x1="710" y1="40" x2="710" y2="445" />
                </g>

                <path
                  d="M 88 92 L 175 68 L 285 68 L 415 70 L 525 78 L 585 112 L 665 118 L 745 104 L 805 118 L 855 82 L 892 72 L 904 114 L 874 152 L 844 176 L 826 218 L 804 252 L 772 292 L 758 342 L 764 416 L 732 428 L 704 366 L 652 356 L 598 378 L 548 374 L 502 418 L 456 440 L 424 398 L 368 386 L 308 362 L 240 344 L 175 338 L 122 296 L 84 222 L 74 148 Z"
                  className="fill-white stroke-slate-400 dark:fill-slate-900 dark:stroke-slate-600"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />

                <g
                  className="fill-slate-400 dark:fill-slate-500"
                  fontSize="11"
                  fontFamily="IBM Plex Mono, monospace"
                  fontWeight="500"
                >
                  <text x="115" y="130">WA</text>
                  <text x="125" y="255">CA</text>
                  <text x="260" y="310">AZ</text>
                  <text x="360" y="210">CO</text>
                  <text x="455" y="365">TX</text>
                  <text x="580" y="180">IL</text>
                  <text x="680" y="310">GA</text>
                  <text x="730" y="388">FL</text>
                  <text x="795" y="170">NY</text>
                  <text x="862" y="106">ME</text>
                </g>

                {/* Alaska Inset Box */}
                <rect
                  x="24"
                  y="424"
                  width="178"
                  height="136"
                  rx="6"
                  className="fill-slate-50 stroke-slate-400 dark:fill-[#0E1525] dark:stroke-slate-700"
                  strokeWidth="1.2"
                />
                <text
                  x="34"
                  y="442"
                  className="fill-slate-600 dark:fill-slate-400"
                  fontSize="11"
                  fontFamily="IBM Plex Mono, monospace"
                  fontWeight="600"
                >
                  ALASKA (AK)
                </text>
                <path
                  d="M 54 494 L 84 460 L 146 462 L 166 492 L 174 522 L 148 518 L 126 534 L 94 528 L 62 540 L 46 522 Z"
                  className="fill-white stroke-slate-400 dark:fill-slate-900 dark:stroke-slate-600"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />

                {/* Hawaii Inset Box */}
                <rect
                  x="214"
                  y="448"
                  width="126"
                  height="112"
                  rx="6"
                  className="fill-slate-50 stroke-slate-400 dark:fill-[#0E1525] dark:stroke-slate-700"
                  strokeWidth="1.2"
                />
                <text
                  x="224"
                  y="466"
                  className="fill-slate-600 dark:fill-slate-400"
                  fontSize="11"
                  fontFamily="IBM Plex Mono, monospace"
                  fontWeight="600"
                >
                  HAWAII (HI)
                </text>
                <g
                  className="fill-white stroke-slate-400 dark:fill-slate-900 dark:stroke-slate-600"
                  strokeWidth="1.2"
                >
                  <circle cx="242" cy="492" r="5" />
                  <circle cx="262" cy="500" r="6" />
                  <circle cx="284" cy="512" r="7" />
                  <circle cx="308" cy="530" r="10" />
                </g>

                {/* Clickable Color-Coded Report Pins */}
                {filteredReports.map((report) => {
                  const { x, y } = projectUsCoordinates(report.lat, report.lng, report.state);
                  const st = REPORT_TYPE_STYLE[report.type];
                  const isSelected = report.id === selectedReportId;
                  return (
                    <g
                      key={report.id}
                      transform={`translate(${x}, ${y})`}
                      onClick={() => setSelectedReportId(isSelected ? null : report.id)}
                      className="cursor-pointer"
                      role="button"
                      tabIndex={0}
                      aria-label={`${report.type} in ${report.city}, ${report.state}`}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedReportId(isSelected ? null : report.id);
                        }
                      }}
                    >
                      {isSelected && <circle r="17" fill={st.ring} opacity="0.55" />}
                      <circle
                        r={isSelected ? '11' : '9'}
                        fill={st.fill}
                        className="stroke-white dark:stroke-slate-950"
                        strokeWidth="2"
                      />
                      <text
                        textAnchor="middle"
                        dy="3.5"
                        fill="#FFFFFF"
                        fontSize="9"
                        fontWeight="700"
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        {st.letter}
                      </text>
                      <title>
                        {`${report.type} — ${report.city}, ${report.state} (${report.zip})`}
                      </title>
                    </g>
                  );
                })}
              </svg>
            </div>

            {selectedReport && (
              <div className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`inline-flex items-center rounded-sm border px-2 py-0.5 font-semibold ${
                        REPORT_TYPE_STYLE[selectedReport.type].badge
                      }`}
                    >
                      {selectedReport.type}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {selectedReport.city}, {selectedReport.state}{' '}
                      <span className="font-mono tabular-nums">{selectedReport.zip}</span>
                    </span>
                    <span aria-hidden="true" className="text-slate-400">·</span>
                    <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                      {formatTimestamps(selectedReport.timestamp).relative} (
                      {formatTimestamps(selectedReport.timestamp).exact})
                    </span>
                  </div>
                  <p className="text-sm text-slate-800 dark:text-slate-300 leading-relaxed">
                    {selectedReport.summary}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedReportId(null)}
                  className="self-start text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white underline underline-offset-4 whitespace-nowrap cursor-pointer"
                >
                  Clear selection
                </button>
              </div>
            )}
          </section>

          {/* Chronological Activity Feed */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-slate-950 dark:text-white">
                Chronological Activity Reports ({filteredReports.length})
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                3+ net corroborations upgrade status to Community Corroborated
              </span>
            </div>

            {filteredReports.length === 0 ? (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192B] p-8 text-center">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  No ICE activity reports match the current filter in this area.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setScope('national');
                    setTypeFilter('All');
                  }}
                  className="mt-3 text-xs font-semibold text-slate-900 dark:text-white underline underline-offset-4 cursor-pointer"
                >
                  View national feed
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredReports.map((report) => {
                  const { relative, exact } = formatTimestamps(report.timestamp);
                  const cred = getCredibilityStatus(report);
                  const userVote = votes[report.id];
                  const isSelected = report.id === selectedReportId;

                  return (
                    <article
                      key={report.id}
                      className={`rounded-lg border bg-white dark:bg-[#11192B] p-5 transition-colors ${
                        isSelected
                          ? 'border-slate-900 dark:border-sky-400'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                        <div className="space-y-2 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span
                              className={`inline-flex items-center rounded-sm border px-2 py-0.5 font-semibold ${
                                REPORT_TYPE_STYLE[report.type].badge
                              }`}
                            >
                              {report.type}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 font-semibold ${cred.classes}`}
                            >
                              {cred.isCorroborated && (
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                              )}
                              <span>{cred.label}</span>
                            </span>
                            <span className="inline-flex items-center gap-1 font-medium text-slate-900 dark:text-slate-100">
                              <MapPin className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                              {report.city}, {report.state}{' '}
                              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                                {report.zip}
                              </span>
                            </span>
                          </div>

                          <p className="text-sm text-slate-800 dark:text-slate-300 leading-relaxed max-w-4xl">
                            {report.summary}
                          </p>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 font-medium">
                              <Clock className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                              {relative}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{exact}</span>
                            {report.sourceUrl && (
                              <>
                                <span aria-hidden="true">·</span>
                                <a
                                  href={report.sourceUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-slate-800 dark:text-sky-400 hover:text-blue-900 dark:hover:text-sky-300 underline underline-offset-4 font-sans font-medium"
                                >
                                  <span>Reference Link</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onVote(report.id, 'corroborate')}
                            className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                              userVote === 'corroborate'
                                ? 'border-emerald-700 bg-emerald-50 text-emerald-950 dark:border-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-200'
                                : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                            }`}
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                            <span>Corroborate</span>
                            <span className="font-mono tabular-nums font-semibold">
                              ({report.corroborations})
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onVote(report.id, 'dispute')}
                            className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                              userVote === 'dispute'
                                ? 'border-amber-700 bg-amber-50 text-amber-950 dark:border-amber-600 dark:bg-amber-950/60 dark:text-amber-200'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                            }`}
                          >
                            <Flag className="w-3.5 h-3.5" />
                            <span>Dispute</span>
                            <span className="font-mono tabular-nums font-semibold">
                              ({report.disputes})
                            </span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-VIEW 3: LIVE DHS OIG, FOIA & INVESTIGATIVE NEWS LOOKUP            */}
      {/* ===================================================================== */}
      {subView === 'oversight' && (
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192B] p-5 sm:p-6 space-y-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-slate-800 dark:text-slate-200" />
              <h2 className="text-base font-semibold text-slate-950 dark:text-white">
                Live Federal Oversight, FOIA & Investigative News Lookup · {lookupGeoScope}
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Select a preset or enter a detention facility, ICE field office, or officer keyword to
              update direct outbound HTTPS links across DHS OIG, CRCL, CourtListener, TRAC, and
              investigative journalism archives.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {ICE_LOOKUP_PRESETS.map((preset) => {
              const active = !lookupCustom.trim() && lookupPreset === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setLookupPreset(preset);
                    setLookupCustom('');
                  }}
                  className={`min-h-[36px] rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-950'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  {preset}
                </button>
              );
            })}
            <input
              type="text"
              value={lookupCustom}
              onChange={(e) => setLookupCustom(e.target.value)}
              placeholder="Or type facility / ICE field office…"
              aria-label="Custom ICE oversight lookup query"
              className="min-h-[36px] flex-1 min-w-[200px] rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {oversightGroups.map((group) => {
              const Icon = group.icon;
              return (
                <div
                  key={group.title}
                  className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-950 dark:text-white">
                    <Icon className="w-4 h-4 text-slate-700 dark:text-slate-300 shrink-0" />
                    <span>{group.title}</span>
                  </div>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {group.links.map((item) => (
                      <a
                        key={item.label}
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group/link block py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 group-hover/link:text-blue-900 dark:group-hover/link:text-sky-400 group-hover/link:underline leading-snug">
                            {item.label}
                          </span>
                          <ExternalLink className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 group-hover/link:text-blue-900 dark:group-hover/link:text-sky-400 shrink-0 mt-0.5" />
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                          {item.desc}
                        </p>
                      </a>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
