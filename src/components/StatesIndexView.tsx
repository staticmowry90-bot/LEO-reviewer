import React, { useMemo, useState } from 'react';
import { ArrowRight, ExternalLink, Grid, List, Search } from 'lucide-react';
import { STATES_BY_CODE, STATES_METADATA } from '../data/statesMetadata';
import { OfficerDossier } from '../types';
import { OfficerCard } from './OfficerCard';
import { PublicRecordLookupPanel } from './PublicRecordLookupPanel';

interface StatesIndexViewProps {
  officers: OfficerDossier[];
  selectedState: string;
  onSelectState: (stateCode: string) => void;
  onSelectOfficer: (officer: OfficerDossier) => void;
  onOpenInDirectory: (stateCode: string, expandNeighbors: boolean) => void;
}

export const StatesIndexView: React.FC<StatesIndexViewProps> = ({
  officers,
  selectedState,
  onSelectState,
  onSelectOfficer,
  onOpenInDirectory,
}) => {
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [listQuery, setListQuery] = useState('');
  const [expandNeighbors, setExpandNeighbors] = useState(false);

  const countByState = useMemo(() => {
    const map: Record<string, number> = {};
    for (const st of STATES_METADATA) {
      map[st.code] = 0;
    }
    for (const o of officers) {
      map[o.state] = (map[o.state] || 0) + 1;
    }
    return map;
  }, [officers]);

  const activeStateMeta = STATES_BY_CODE[selectedState] || STATES_BY_CODE['ME'];
  const activeNeighborCodes = activeStateMeta.neighbors;

  const stateOfficers = useMemo(() => {
    const allowed = new Set<string>([activeStateMeta.code]);
    if (expandNeighbors) {
      for (const n of activeNeighborCodes) allowed.add(n);
    }
    return officers
      .filter((o) => allowed.has(o.state))
      .sort((a, b) => {
        if (a.state === activeStateMeta.code && b.state !== activeStateMeta.code) return -1;
        if (b.state === activeStateMeta.code && a.state !== activeStateMeta.code) return 1;
        return a.fullName.localeCompare(b.fullName);
      });
  }, [officers, activeStateMeta.code, activeNeighborCodes, expandNeighbors]);

  const exactStateCount = countByState[activeStateMeta.code] || 0;

  const filteredListStates = useMemo(() => {
    const q = listQuery.trim().toLowerCase();
    const sorted = [...STATES_METADATA].sort((a, b) => a.name.localeCompare(b.name));
    if (!q) return sorted;
    return sorted.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.postAgencyName.toLowerCase().includes(q) ||
        s.majorCity.toLowerCase().includes(q)
    );
  }, [listQuery]);

  // Build 8x12 tile cartogram cells
  const gridCells = useMemo(() => {
    const lookup = new Map<string, (typeof STATES_METADATA)[number]>();
    for (const st of STATES_METADATA) {
      lookup.set(`${st.gridRow}-${st.gridCol}`, st);
    }
    const rows: Array<Array<(typeof STATES_METADATA)[number] | null>> = [];
    for (let r = 0; r < 8; r++) {
      const row: Array<(typeof STATES_METADATA)[number] | null> = [];
      for (let c = 0; c < 12; c++) {
        row.push(lookup.get(`${r}-${c}`) ?? null);
      }
      rows.push(row);
    }
    return rows;
  }, []);

  const getTileTone = (count: number, isSelected: boolean, isNeighbor: boolean) => {
    if (isSelected) {
      return 'bg-slate-900 text-white border-slate-950 ring-2 ring-slate-900 ring-offset-1 dark:bg-sky-500 dark:text-slate-950 dark:border-sky-400 dark:ring-sky-400 dark:ring-offset-[#11192B]';
    }
    if (isNeighbor && expandNeighbors) {
      return 'bg-blue-100 text-slate-950 border-blue-400 dark:bg-sky-950/70 dark:text-sky-100 dark:border-sky-600';
    }
    if (count >= 5) {
      return 'bg-slate-700 text-white border-slate-800 hover:bg-slate-800 dark:bg-slate-200 dark:text-slate-950 dark:border-slate-300 dark:hover:bg-white';
    }
    if (count >= 2) {
      return 'bg-slate-200 text-slate-950 border-slate-300 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-700 dark:hover:bg-slate-700';
    }
    return 'bg-white text-slate-900 border-slate-300 hover:bg-slate-100 dark:bg-slate-950/80 dark:text-slate-200 dark:border-slate-800 dark:hover:bg-slate-800/80';
  };

  return (
    <div className="space-y-6">
      {/* Section Header + Map/List Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white tracking-tight">
            50-State & D.C. Public Records Index
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            All 51 U.S. jurisdictions pre-populated with official POST portals, court references,
            and verifiable dossiers. Select any state tile to inspect local records.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('map')}
            className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'map'
                ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-950 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
            <span>Tile Cartogram</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'list'
                ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-950 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            <span>51-State List</span>
          </button>
        </div>
      </div>

      {/* Cartogram or Searchable List */}
      {viewMode === 'map' ? (
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192B] p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-medium text-slate-900 dark:text-slate-100">
              Interactive U.S. State Tile Map (50 States + D.C.)
            </span>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs border border-slate-300 bg-white dark:border-slate-800 dark:bg-slate-950 inline-block" />
                1 Dossier
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs border border-slate-300 bg-slate-200 dark:border-slate-700 dark:bg-slate-800 inline-block" />
                2–4 Dossiers
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs border border-slate-800 bg-slate-700 dark:border-slate-300 dark:bg-slate-200 inline-block" />
                5+ Dossiers
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs border border-slate-950 bg-slate-900 dark:border-sky-400 dark:bg-sky-500 inline-block" />
                Selected
              </span>
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="min-w-[640px] grid grid-cols-12 gap-1.5">
              {gridCells.flatMap((row, rIdx) =>
                row.map((st, cIdx) => {
                  if (!st) {
                    return <div key={`empty-${rIdx}-${cIdx}`} className="aspect-square" />;
                  }
                  const count = countByState[st.code] || 0;
                  const isSelected = st.code === activeStateMeta.code;
                  const isNeighbor = activeNeighborCodes.includes(st.code);
                  return (
                    <button
                      key={st.code}
                      type="button"
                      onClick={() => onSelectState(st.code)}
                      title={`${st.name}: ${count} indexed ${count === 1 ? 'dossier' : 'dossiers'}`}
                      className={`aspect-square rounded-md border flex flex-col items-center justify-center p-1 transition-colors cursor-pointer ${getTileTone(
                        count,
                        isSelected,
                        isNeighbor
                      )}`}
                    >
                      <span className="font-mono text-xs sm:text-sm font-bold leading-none">
                        {st.code}
                      </span>
                      <span
                        className={`mt-1 font-mono tabular-nums text-[10px] leading-none ${
                          isSelected
                            ? 'text-slate-200 dark:text-slate-900'
                            : count >= 5
                            ? 'text-slate-200 dark:text-slate-700'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </section>
      ) : (
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192B] overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={listQuery}
                onChange={(e) => setListQuery(e.target.value)}
                placeholder="Filter by state, postal code, or POST agency…"
                className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-950"
              />
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Showing {filteredListStates.length} of 51 jurisdictions
            </span>
          </div>

          <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
            {filteredListStates.map((st) => {
              const count = countByState[st.code] || 0;
              const isSelected = st.code === activeStateMeta.code;
              return (
                <button
                  key={st.code}
                  type="button"
                  onClick={() => onSelectState(st.code)}
                  className={`w-full px-4 py-3 text-left flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer ${
                    isSelected ? 'bg-slate-100 dark:bg-slate-800/90' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 bg-slate-200 dark:bg-slate-800 px-1.5 py-0.5 rounded-xs">
                        {st.code}
                      </span>
                      <span className="text-sm font-semibold text-slate-950 dark:text-white truncate">
                        {st.name}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 truncate">
                      {st.postAgencyName}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono tabular-nums text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {count} {count === 1 ? 'dossier' : 'dossiers'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Selected State Focus Panel */}
      <section className="space-y-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192B] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono">
              <span>JURISDICTION FOCUS</span>
              <span aria-hidden="true">·</span>
              <span>{activeStateMeta.code}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{exactStateCount} local dossiers</span>
            </div>
            <h2 className="text-xl font-bold text-slate-950 dark:text-white">{activeStateMeta.name}</h2>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
              <span>Oversight: {activeStateMeta.postAgencyName}</span>
              <a
                href={activeStateMeta.postPortalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-slate-900 dark:text-sky-400 underline underline-offset-4 hover:text-blue-900 dark:hover:text-sky-300"
              >
                <span>Official POST Portal</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {activeNeighborCodes.length > 0 && (
              <label className="min-h-[40px] inline-flex items-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={expandNeighbors}
                  onChange={(e) => setExpandNeighbors(e.target.checked)}
                  className="rounded-xs border-slate-400 dark:border-slate-600 text-slate-900 dark:text-sky-400 focus:ring-slate-900 dark:focus:ring-sky-400"
                />
                <span>
                  Expand to Neighboring States ({activeNeighborCodes.join(', ')})
                </span>
              </label>
            )}

            <button
              type="button"
              onClick={() => onOpenInDirectory(activeStateMeta.code, expandNeighbors)}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md bg-slate-900 dark:bg-slate-100 px-3.5 py-2 text-xs font-medium text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>Filter in Full Directory</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Public Record Discovery & Live Lookup (auto-expands if <= 2 local dossiers) */}
        <PublicRecordLookupPanel
          stateCode={activeStateMeta.code}
          localCount={exactStateCount}
        />

        {/* Dossiers for Selected State (+ Neighbors if enabled) */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {stateOfficers.map((officer) => (
            <OfficerCard
              key={officer.id}
              officer={officer}
              onSelect={onSelectOfficer}
              proximityLabel={
                officer.state !== activeStateMeta.code
                  ? `Neighboring jurisdiction (${officer.state})`
                  : undefined
              }
            />
          ))}
        </div>
      </section>
    </div>
  );
};
