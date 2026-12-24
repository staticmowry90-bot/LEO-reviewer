import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Database,
  ExternalLink,
  FileText,
  Link2,
  Newspaper,
  Plus,
  Scale,
} from 'lucide-react';
import { getHighestVerificationTier, getSourceOriginCounts } from '../data/seedOfficers';
import { STATES_BY_CODE } from '../data/statesMetadata';
import { getDomainFromUrl } from '../lib/storage';
import {
  INCIDENT_CATEGORIES,
  IncidentCategory,
  OfficerDossier,
  SOURCE_ORIGINS,
  SourceOrigin,
  VERIFICATION_TIERS,
} from '../types';

interface OfficerDossierViewProps {
  officer: OfficerDossier;
  onBack: () => void;
  onAddIncident: (officer: OfficerDossier) => void;
  onAttachLink: (officer: OfficerDossier, incidentId?: string) => void;
}

const ORIGIN_ORDER: SourceOrigin[] = [
  'official_public_records',
  'accountability_databases',
  'social_news_video',
];

const CATEGORY_ORDER: IncidentCategory[] = [
  'violent_excessive_force',
  'court_cases_legal',
  'oui_dui_arrests',
  'domestic_violence',
  'other_policy_violations',
];

export const OfficerDossierView: React.FC<OfficerDossierViewProps> = ({
  officer,
  onBack,
  onAddIncident,
  onAttachLink,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'all' | IncidentCategory>('all');
  const highestTier = getHighestVerificationTier(officer);
  const highestMeta = VERIFICATION_TIERS[highestTier];
  const counts = getSourceOriginCounts(officer);
  const stateMeta = STATES_BY_CODE[officer.state];

  const categoryCounts = useMemo(() => {
    const map: Record<IncidentCategory, number> = {
      violent_excessive_force: 0,
      court_cases_legal: 0,
      oui_dui_arrests: 0,
      domestic_violence: 0,
      other_policy_violations: 0,
    };
    for (const inc of officer.incidents) {
      map[inc.category] = (map[inc.category] || 0) + 1;
    }
    return map;
  }, [officer.incidents]);

  const filteredIncidents = useMemo(() => {
    const sorted = [...officer.incidents].sort((a, b) => b.date.localeCompare(a.date));
    if (selectedCategory === 'all') return sorted;
    return sorted.filter((i) => i.category === selectedCategory);
  }, [officer.incidents, selectedCategory]);

  const originIcon = (origin: SourceOrigin) => {
    if (origin === 'official_public_records')
      return <FileText className="w-4 h-4 text-slate-800 dark:text-slate-200 shrink-0" />;
    if (origin === 'accountability_databases')
      return <Database className="w-4 h-4 text-slate-800 dark:text-slate-200 shrink-0" />;
    return <Newspaper className="w-4 h-4 text-slate-800 dark:text-slate-200 shrink-0" />;
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[40px] inline-flex items-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#11192B] px-3.5 py-2 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Directory</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onAttachLink(officer)}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#11192B] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Attach Source Link</span>
          </button>
          <button
            type="button"
            onClick={() => onAddIncident(officer)}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md bg-slate-900 dark:bg-slate-100 px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Log Incident</span>
          </button>
        </div>
      </div>

      {/* Dossier Header Sheet */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192B] p-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono">
              <span>DOSSIER ID: {officer.id.toUpperCase()}</span>
              <span aria-hidden="true">·</span>
              <span>{stateMeta ? stateMeta.name : officer.state}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white tracking-tight">
              {officer.fullName}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-700 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                <Building2 className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                {officer.department}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {officer.city}, {officer.state}{' '}
                <span className="font-mono tabular-nums">{officer.zip}</span>
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:items-end gap-2 shrink-0">
            <div className="font-mono tabular-nums text-sm font-semibold bg-slate-900 dark:bg-slate-800 text-white dark:text-slate-100 border border-transparent dark:border-slate-700 px-3.5 py-1.5 rounded-sm">
              BADGE #{officer.badgeNumber}
            </div>
            <div
              className={`inline-flex items-center rounded-sm border px-2.5 py-1 text-xs font-semibold ${highestMeta.badgeClasses}`}
            >
              {highestMeta.label}
            </div>
          </div>
        </div>

        {/* Structured Key Facts Row */}
        <dl className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border-t border-slate-200 dark:border-slate-800 pt-5 text-sm">
          <div>
            <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Employment Status
            </dt>
            <dd className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
              {officer.employmentStatus}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
              POST / Oversight Body
            </dt>
            <dd className="mt-1 font-medium text-slate-900 dark:text-slate-100">
              {officer.postAgency || stateMeta?.postAgencyName || 'State POST Authority'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Logged Incidents
            </dt>
            <dd className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {officer.incidents.length} documented{' '}
              {officer.incidents.length === 1 ? 'entry' : 'entries'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Source Provenance
            </dt>
            <dd className="mt-1 font-mono tabular-nums text-xs font-medium text-slate-800 dark:text-slate-200">
              {counts.official_public_records} Official · {counts.accountability_databases}{' '}
              Databases · {counts.social_news_video} News/Video
            </dd>
          </div>
        </dl>
      </section>

      {/* Incident Category Filter Strip */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-950 dark:text-white">
            Categorized Incident Log
          </h2>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                selectedCategory === 'all'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                  : 'bg-white dark:bg-[#11192B] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              All ({officer.incidents.length})
            </button>
            {CATEGORY_ORDER.map((cat) => {
              const count = categoryCounts[cat];
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                      : 'bg-white dark:bg-[#11192B] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {INCIDENT_CATEGORIES[cat].shortLabel} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {filteredIncidents.length === 0 ? (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192B] p-8 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No documented incidents in the{' '}
              <strong className="text-slate-900 dark:text-slate-200">
                {selectedCategory !== 'all' ? INCIDENT_CATEGORIES[selectedCategory].label : ''}
              </strong>{' '}
              category for this officer.
            </p>
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className="mt-3 text-xs font-semibold text-slate-900 dark:text-sky-400 underline underline-offset-4 cursor-pointer"
            >
              Show all categories
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {filteredIncidents.map((incident) => {
              const tier = VERIFICATION_TIERS[incident.verificationTier];
              return (
                <article
                  key={incident.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192B] p-6 space-y-5"
                >
                  {/* Incident Header */}
                  <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {INCIDENT_CATEGORIES[incident.category].label}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{incident.date}</span>
                        {incident.docketNumber && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-slate-800 dark:text-slate-200">
                              Docket {incident.docketNumber}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>Status: {incident.caseStatus}</span>
                      </div>
                      <h3 className="text-lg font-semibold text-slate-950 dark:text-white">
                        {incident.title}
                      </h3>
                    </div>

                    <div className="flex flex-col md:items-end gap-1.5 shrink-0">
                      <span
                        className={`inline-flex items-center rounded-sm border px-2.5 py-1 text-xs font-semibold ${tier.badgeClasses}`}
                      >
                        {tier.shortLabel}
                      </span>
                    </div>
                  </div>

                  {/* Mandatory Legal Notice for Pending Charges / Indicted */}
                  {tier.requiresPresumedInnocentNotice && (
                    <div
                      role="note"
                      className="flex items-start gap-2.5 rounded-md border border-amber-400 dark:border-amber-600/80 bg-amber-50 dark:bg-amber-950/50 p-3.5 text-amber-950 dark:text-amber-200"
                    >
                      <Scale className="w-4 h-4 shrink-0 mt-0.5 text-amber-800 dark:text-amber-300" />
                      <div className="space-y-0.5">
                        <div className="font-mono text-xs font-bold tracking-wide">
                          LEGAL NOTICE: PRESUMED INNOCENT PENDING TRIAL
                        </div>
                        <p className="text-xs text-amber-900 dark:text-amber-200/90 leading-relaxed">
                          This entry reflects an active indictment, arrest, or pending court docket.
                          Criminal charges are allegations only; the named individual is presumed
                          innocent unless and until proven guilty in a court of law.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Domestic Violence Charge / Protective Order & Lautenberg Detail */}
                  {incident.category === 'domestic_violence' &&
                    (incident.dvChargeDetail || incident.lautenbergFlag) && (
                      <div className="rounded-md border border-rose-200 dark:border-rose-800/80 bg-rose-50/70 dark:bg-rose-950/45 p-3.5 text-xs text-rose-950 dark:text-rose-200 space-y-1">
                        <div className="font-semibold flex flex-wrap items-center justify-between gap-2">
                          <span>Domestic Violence Charge / Report Record</span>
                          {incident.lautenbergFlag && (
                            <span className="font-mono font-bold text-rose-900 dark:text-rose-300">
                              18 U.S.C. § 922(g)(9) Federal Firearm Prohibition Applies
                            </span>
                          )}
                        </div>
                        {incident.dvChargeDetail && (
                          <p className="text-rose-900 dark:text-rose-200/90 leading-snug">
                            <strong>Charge / Order Specification:</strong> {incident.dvChargeDetail}
                          </p>
                        )}
                      </div>
                    )}

                  {/* Incident Summary */}
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-4xl">
                    {incident.summary}
                  </p>

                  {/* Evidentiary Standard Note */}
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    <strong className="text-slate-700 dark:text-slate-200">
                      Verification Standard:
                    </strong>{' '}
                    {tier.description}
                  </p>

                  {/* Attached Reference Links Separated by 3 Provenance Origins */}
                  <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Attached Reference Links by Provenance Origin
                      </h4>
                      <button
                        type="button"
                        onClick={() => onAttachLink(officer, incident.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-sky-400 hover:text-slate-950 dark:hover:text-sky-300 underline underline-offset-4 cursor-pointer"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>Add Link to Incident</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                      {ORIGIN_ORDER.map((origin) => {
                        const originLinks = incident.sources.filter((s) => s.origin === origin);
                        const originMeta = SOURCE_ORIGINS[origin];
                        return (
                          <div
                            key={origin}
                            className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 flex flex-col gap-3"
                          >
                            <div className="flex items-start gap-2">
                              {originIcon(origin)}
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                                  {originMeta.label}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                                  {originMeta.subtitle}
                                </div>
                              </div>
                            </div>

                            {originLinks.length === 0 ? (
                              <p className="text-xs text-slate-500 dark:text-slate-500 italic pt-1">
                                No links logged from this origin yet.
                              </p>
                            ) : (
                              <ul className="divide-y divide-slate-200/80 dark:divide-slate-800">
                                {originLinks.map((src) => (
                                  <li key={src.id} className="py-2 first:pt-0 last:pb-0">
                                    <a
                                      href={src.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="group/link flex items-start justify-between gap-2 text-xs font-medium text-slate-900 dark:text-slate-100 hover:text-blue-900 dark:hover:text-sky-400"
                                    >
                                      <span className="leading-snug group-hover/link:underline">
                                        {src.title}
                                      </span>
                                      <ExternalLink className="w-3.5 h-3.5 shrink-0 text-slate-400 dark:text-slate-500 group-hover/link:text-blue-900 dark:group-hover/link:text-sky-400 mt-0.5" />
                                    </a>
                                    <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                                      <span className="truncate">{getDomainFromUrl(src.url)}</span>
                                      {src.datePublished && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="tabular-nums shrink-0">
                                            {src.datePublished}
                                          </span>
                                        </>
                                      )}
                                    </div>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
