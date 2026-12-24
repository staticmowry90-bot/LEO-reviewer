import React from 'react';
import { ArrowRight, MapPin, Scale } from 'lucide-react';
import {
  getHighestVerificationTier,
  getSourceOriginCounts,
  hasDomesticViolenceIncident,
  hasPendingIndictedIncident,
} from '../data/seedOfficers';
import { INCIDENT_CATEGORIES, OfficerDossier, VERIFICATION_TIERS } from '../types';

interface OfficerCardProps {
  officer: OfficerDossier;
  onSelect: (officer: OfficerDossier) => void;
  proximityLabel?: string;
}

export const OfficerCard: React.FC<OfficerCardProps> = ({
  officer,
  onSelect,
  proximityLabel,
}) => {
  const highestTier = getHighestVerificationTier(officer);
  const tierMeta = VERIFICATION_TIERS[highestTier];
  const hasPending = hasPendingIndictedIncident(officer);
  const hasDv = hasDomesticViolenceIncident(officer);
  const dvIncident = officer.incidents.find((i) => i.category === 'domestic_violence');
  const counts = getSourceOriginCounts(officer);
  const latestIncident = officer.incidents[0];

  return (
    <article
      onClick={() => onSelect(officer)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(officer);
        }
      }}
      role="button"
      tabIndex={0}
      className="group rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192B] p-5 transition-colors hover:border-slate-400 dark:hover:border-slate-600 focus-visible:border-slate-900 dark:focus-visible:border-sky-400 cursor-pointer flex flex-col justify-between gap-4"
    >
      <div className="space-y-3">
        {/* Top Row: Officer Full Name + Monospace Badge Number Plate */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-semibold text-slate-950 dark:text-white leading-snug group-hover:underline decoration-slate-400 dark:decoration-slate-500 underline-offset-4">
              {officer.fullName}
            </h3>
            <p className="mt-1 text-sm text-slate-700 dark:text-slate-300 font-medium truncate">
              {officer.department}
            </p>
          </div>
          <span className="font-mono tabular-nums text-xs font-semibold tracking-tight bg-slate-900 dark:bg-slate-800 text-white dark:text-slate-100 border border-transparent dark:border-slate-700 px-2.5 py-1 rounded-sm whitespace-nowrap shrink-0">
            {officer.badgeNumber}
          </span>
        </div>

        {/* Clean Unboxed Metadata Line */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
          <span className="font-medium text-slate-800 dark:text-slate-200">
            {officer.city}, {officer.state}{' '}
            <span className="font-mono tabular-nums">{officer.zip}</span>
          </span>
          <span aria-hidden="true">·</span>
          <span>{officer.employmentStatus}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {officer.incidents.length}{' '}
            {officer.incidents.length === 1 ? 'Incident' : 'Incidents'}
          </span>
          {officer.isUserSubmitted && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-slate-800 dark:text-sky-300">Local Submission</span>
            </>
          )}
        </div>

        {/* Proximity Line (Closest Nearby ZIP Fallback) */}
        {proximityLabel && (
          <div className="flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 font-mono tabular-nums">
            <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-600 dark:text-sky-400" />
            <span>{proximityLabel}</span>
          </div>
        )}

        {/* Highest Evidentiary Verification Status */}
        <div className="space-y-2">
          <div
            className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-xs font-semibold ${tierMeta.badgeClasses}`}
          >
            <span>{tierMeta.shortLabel}</span>
          </div>

          {hasPending && (
            <div className="flex items-center gap-2 rounded-sm border border-amber-400 dark:border-amber-600/80 bg-amber-50 dark:bg-amber-950/50 px-2.5 py-1.5 text-[11px] font-bold tracking-wide text-amber-950 dark:text-amber-200 font-mono">
              <Scale className="w-3.5 h-3.5 shrink-0 text-amber-800 dark:text-amber-300" />
              <span>LEGAL NOTICE: PRESUMED INNOCENT PENDING TRIAL</span>
            </div>
          )}

          {hasDv && dvIncident && (
            <div className="rounded-sm border border-rose-200 dark:border-rose-800/80 bg-rose-50/70 dark:bg-rose-950/45 px-2.5 py-1.5 text-[11px] text-rose-950 dark:text-rose-200 space-y-0.5">
              <div className="font-semibold">
                Domestic Violence Charge / Report
                {dvIncident.lautenbergFlag ? ' · 18 U.S.C. § 922(g)(9) Firearm Ban' : ''}
              </div>
              {dvIncident.dvChargeDetail && (
                <div className="text-rose-900/90 dark:text-rose-300/90 line-clamp-1">
                  {dvIncident.dvChargeDetail}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Latest Incident Excerpt */}
        {latestIncident && (
          <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                {INCIDENT_CATEGORIES[latestIncident.category].shortLabel}
              </span>
              <span className="font-mono tabular-nums shrink-0">{latestIncident.date}</span>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
              {latestIncident.title}
            </p>
          </div>
        )}
      </div>

      {/* Footer: Source-Provenance Counts + Dossier Affordance */}
      <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400 font-mono tabular-nums">
          <span title="Official Public Records & Court Dockets">
            {counts.official_public_records} Official
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
            /
          </span>
          <span title="Existing Accountability Databases">
            {counts.accountability_databases} DB
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
            /
          </span>
          <span title="Social Media, News & Video Evidence">
            {counts.social_news_video} News
          </span>
        </div>
        <span className="inline-flex items-center gap-1 font-medium text-slate-900 dark:text-sky-400 group-hover:translate-x-0.5 transition-transform whitespace-nowrap">
          <span>View Dossier</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </span>
      </div>
    </article>
  );
};
