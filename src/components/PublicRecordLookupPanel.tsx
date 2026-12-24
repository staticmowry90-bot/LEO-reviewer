import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Database,
  ExternalLink,
  FileSearch,
  Gavel,
  Newspaper,
  Scale,
  Video,
} from 'lucide-react';
import { STATES_BY_CODE } from '../data/statesMetadata';

interface PublicRecordLookupPanelProps {
  stateCode?: string;
  city?: string;
  localCount: number;
  defaultOpen?: boolean;
}

const KEYWORD_PRESETS = [
  'police excessive force',
  'officer domestic violence',
  'officer OUI',
  '42 U.S.C. § 1983',
  'police misconduct',
  'ICE misconduct DHS OIG',
] as const;

export const PublicRecordLookupPanel: React.FC<PublicRecordLookupPanelProps> = ({
  stateCode,
  city,
  localCount,
  defaultOpen,
}) => {
  const shouldAutoExpand = defaultOpen ?? localCount <= 2;
  const [expanded, setExpanded] = useState<boolean>(shouldAutoExpand);
  const [keyword, setKeyword] = useState<string>(KEYWORD_PRESETS[0]);
  const [customKeyword, setCustomKeyword] = useState<string>('');

  useEffect(() => {
    if (defaultOpen !== undefined) {
      setExpanded(defaultOpen);
    } else if (localCount <= 2) {
      setExpanded(true);
    }
  }, [stateCode, localCount, defaultOpen]);

  const stateMeta = stateCode ? STATES_BY_CODE[stateCode] : undefined;
  const activeQuery = (customKeyword.trim() || keyword).trim();
  const geoScope = city
    ? `${city} ${stateMeta ? stateMeta.name : stateCode || ''}`.trim()
    : stateMeta
    ? stateMeta.name
    : 'United States';

  const encodedFull = encodeURIComponent(`${geoScope} ${activeQuery}`);
  const encodedQueryOnly = encodeURIComponent(activeQuery);
  const encodedState = encodeURIComponent(stateMeta ? stateMeta.name : 'United States');
  const isMaine = stateCode === 'ME';

  const lookupLinks = [
    {
      group: 'Official State POST & National Decertification',
      icon: Scale,
      links: [
        {
          title: stateMeta
            ? `${stateMeta.postAgencyName} Portal`
            : 'State POST & Officer Decertification Directory',
          subtitle: stateMeta
            ? `Direct official revocation & standards portal for ${stateMeta.name}`
            : 'Search official state certification revocations nationwide',
          url: stateMeta
            ? stateMeta.postPortalUrl
            : 'https://www.iadlest.org/our-services/ndi/about-ndi',
        },
        {
          title: 'USA TODAY National Decertification Archive',
          subtitle: `Search decertified officers and POST revocations (${geoScope})`,
          url: `https://www.usatoday.com/search/?q=${encodeURIComponent(
            `police decertification ${geoScope} ${activeQuery}`
          )}`,
        },
      ],
    },
    {
      group: 'Federal & State Court Dockets',
      icon: Gavel,
      links: [
        {
          title: 'CourtListener RECAP Federal Dockets',
          subtitle: `PACER / RECAP filings matching "${activeQuery}" in ${geoScope}`,
          url: `https://www.courtlistener.com/?q=${encodedFull}`,
        },
        {
          title: stateMeta ? `${stateMeta.name} State Judicial Portal` : 'U.S. Courts Public Access',
          subtitle: stateMeta
            ? `Official state court docket search for ${stateMeta.name}`
            : 'Search federal and state court electronic records',
          url: stateMeta ? stateMeta.judicialPortalUrl : 'https://www.uscourts.gov/',
        },
      ],
    },
    {
      group: 'FOIA / FOAA Open Records & Brady Lists',
      icon: Database,
      links: [
        {
          title: 'MuckRock FOIA / FOAA Open Records Archive',
          subtitle: `Public records requests & disciplinary releases for ${geoScope}`,
          url: `https://www.muckrock.com/foi/list/?q=${encodedFull}`,
        },
        {
          title: 'Brady / Giglio List Officer Credibility Lookup',
          subtitle: `Prosecutorial impeachment disclosures (${geoScope})`,
          url: `https://giglio-bradylist.com/search?q=${encodedState}`,
        },
      ],
    },
    {
      group: isMaine
        ? 'Maine Investigative News Archives (FOAA)'
        : 'Investigative News Archives',
      icon: Newspaper,
      links: isMaine
        ? [
            {
              title: 'Bangor Daily News — "Misconduct Concealed" & Police FOAA Archive',
              subtitle: `Search Bangor Daily News for "${activeQuery}" in Maine`,
              url: `https://www.bangordailynews.com/?s=${encodedQueryOnly}`,
            },
            {
              title: 'Portland Press Herald — "Misconduct Concealed" FOAA Series',
              subtitle: `Search Portland Press Herald for "${activeQuery}" in Maine`,
              url: `https://www.pressherald.com/?s=${encodedQueryOnly}`,
            },
          ]
        : [
            {
              title: `Investigative News Search (${geoScope})`,
              subtitle: `Regional journalism & FOIA reporting for "${activeQuery}"`,
              url: `https://news.google.com/search?q=${encodedFull}`,
            },
            {
              title: 'ProPublica Investigative Police Records Archive',
              subtitle: `Search ProPublica investigations matching "${activeQuery}"`,
              url: `https://www.propublica.org/search?qss=${encodedFull}`,
            },
          ],
    },
    {
      group: 'Community & Video Evidence Sources',
      icon: Video,
      links: [
        {
          title: stateMeta
            ? `Reddit r/${stateMeta.subreddit} Accountability Threads`
            : 'Reddit Local Police Accountability Threads',
          subtitle: `Search community discussions for "${activeQuery}"`,
          url: stateMeta
            ? `https://www.reddit.com/r/${stateMeta.subreddit}/search/?q=${encodedQueryOnly}&restrict_sr=1`
            : `https://www.reddit.com/search/?q=${encodedFull}`,
        },
        {
          title: `YouTube ${geoScope} Bodycam & Public Audit Channels`,
          subtitle: `Search public bodycam FOIA releases & audit video for "${activeQuery}"`,
          url: `https://www.youtube.com/results?search_query=${encodeURIComponent(
            `${geoScope} bodycam ${activeQuery}`
          )}`,
        },
      ],
    },
  ];

  return (
    <section className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#11192B]">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors rounded-lg cursor-pointer"
      >
        <div className="flex items-start gap-3 min-w-0">
          <FileSearch className="w-5 h-5 text-slate-800 dark:text-slate-200 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h2 className="text-base font-semibold text-slate-950 dark:text-white">
                Public Record Discovery & Live Lookup
              </h2>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                · {geoScope}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              {localCount <= 2
                ? `Auto-expanded for low local coverage (${localCount} indexed ${
                    localCount === 1 ? 'dossier' : 'dossiers'
                  }). Query official POST portals, court dockets, FOIA archives, and news directly.`
                : `Pre-formatted live HTTPS research queries across POST registries, CourtListener RECAP, MuckRock, Brady Lists, news, Reddit, and YouTube.`}
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0">
          <span>{expanded ? 'Collapse' : 'Expand Lookup'}</span>
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {expanded && (
        <div className="border-t border-slate-200 dark:border-slate-800 p-5 space-y-5">
          {/* Interactive Keyword Presets + Custom Query */}
          <div className="space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Select Research Keyword Preset (updates all outbound links live):
              </span>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                Active Query: &ldquo;{geoScope} {activeQuery}&rdquo;
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {KEYWORD_PRESETS.map((preset) => {
                const isActive = !customKeyword.trim() && keyword === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setKeyword(preset);
                      setCustomKeyword('');
                    }}
                    className={`min-h-[36px] rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      isActive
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
                value={customKeyword}
                onChange={(e) => setCustomKeyword(e.target.value)}
                placeholder="Or type custom officer / agency term…"
                aria-label="Custom public record lookup keyword"
                className="min-h-[36px] flex-1 min-w-[200px] rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-950"
              />
            </div>
          </div>

          {/* Structured Live Outbound Lookup Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {lookupLinks.map((section) => {
              const Icon = section.icon;
              return (
                <div
                  key={section.group}
                  className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-4 space-y-3"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <Icon className="w-4 h-4 text-slate-700 dark:text-slate-300 shrink-0" />
                    <span>{section.group}</span>
                  </div>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {section.links.map((item) => (
                      <a
                        key={item.title}
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group/l block py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 group-hover/l:text-blue-900 dark:group-hover/l:text-sky-400 group-hover/l:underline leading-snug">
                            {item.title}
                          </span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0 text-slate-400 dark:text-slate-500 group-hover/l:text-blue-900 dark:group-hover/l:text-sky-400 mt-0.5" />
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                          {item.subtitle}
                        </p>
                      </a>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
