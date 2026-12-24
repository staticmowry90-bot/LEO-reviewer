import React from 'react';
import { CheckCircle2, Download, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { getHighestVerificationTier } from '../data/seedOfficers';
import { getDomainFromUrl } from '../lib/storage';
import { OfficerDossier, VERIFICATION_TIERS } from '../types';

interface ReviewQueueViewProps {
  queuedOfficers: OfficerDossier[];
  localLedgerCount: number;
  onApproveToLedger: (officerId: string) => void;
  onRemoveQueued: (officerId: string) => void;
  onOpenSubmitBulk: () => void;
  onExportLocalJson: () => void;
}

export const ReviewQueueView: React.FC<ReviewQueueViewProps> = ({
  queuedOfficers,
  localLedgerCount,
  onApproveToLedger,
  onRemoveQueued,
  onOpenSubmitBulk,
  onExportLocalJson,
}) => {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white tracking-tight">
            Community Review Queue & Local Ledger
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Inspect locally queued submissions and bulk CSV/JSON imports before promoting them to
            your active searchable directory. All data is stored privately on this device.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onExportLocalJson}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Local Backup ({localLedgerCount})</span>
          </button>
          <button
            type="button"
            onClick={onOpenSubmitBulk}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md bg-slate-900 dark:bg-slate-100 px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Import CSV / JSON</span>
          </button>
        </div>
      </div>

      {queuedOfficers.length === 0 ? (
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192B] p-10 text-center space-y-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Review Queue is Currently Clear
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
            Records submitted or bulk-imported with the &ldquo;Community Review Queue&rdquo;
            destination will appear here so you can verify HTTPS source citations before adding them
            to the main directory.
          </p>
          <button
            type="button"
            onClick={onOpenSubmitBulk}
            className="mt-2 min-h-[42px] inline-flex items-center gap-2 rounded-md bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Submit or Import Records</span>
          </button>
        </section>
      ) : (
        <div className="space-y-4">
          {queuedOfficers.map((officer) => {
            const tier = VERIFICATION_TIERS[getHighestVerificationTier(officer)];
            const inc = officer.incidents[0];
            const firstSrc = inc?.sources[0];

            return (
              <article
                key={officer.id}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192B] p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4"
              >
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-slate-950 dark:text-white">
                      {officer.fullName}
                    </h3>
                    <span className="font-mono text-xs bg-slate-900 dark:bg-slate-800 text-white dark:text-slate-100 border border-transparent dark:border-slate-700 px-2 py-0.5 rounded-xs">
                      {officer.badgeNumber}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-xs font-semibold ${tier.badgeClasses}`}
                    >
                      {tier.shortLabel}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {officer.department} · {officer.city}, {officer.state}{' '}
                    <span className="font-mono tabular-nums">{officer.zip}</span> ·{' '}
                    {officer.employmentStatus}
                  </p>

                  {inc && (
                    <div className="pt-1 space-y-1">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {inc.title}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-3xl">
                        {inc.summary}
                      </p>
                    </div>
                  )}

                  {firstSrc && (
                    <a
                      href={firstSrc.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-900 dark:text-sky-400 hover:underline font-mono pt-1"
                    >
                      <span>Verify Citation: {getDomainFromUrl(firstSrc.url)}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onApproveToLedger(officer.id)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md bg-slate-900 dark:bg-slate-100 px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Promote to Local Ledger</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveQueued(officer.id)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-800 dark:hover:text-red-300 hover:border-red-300 dark:hover:border-red-800 transition-colors whitespace-nowrap cursor-pointer"
                    aria-label={`Remove ${officer.fullName} from queue`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
