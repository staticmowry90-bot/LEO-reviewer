import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Crosshair, Globe, MapPin, Search, X } from 'lucide-react';
import { STATES_BY_CODE, STATES_METADATA } from '../data/statesMetadata';
import { KNOWN_ZIP_PLACES, resolveZipPlace } from '../lib/geo';
import { LocationFilter, OfficerDossier } from '../types';

interface LocationPickerProps {
  location: LocationFilter;
  onChange: (next: LocationFilter) => void;
  onRequestGeolocation: () => void;
  geoStatus: 'idle' | 'locating' | 'granted' | 'denied';
  geoMessage?: string;
  officers: OfficerDossier[];
  fullWidth?: boolean;
}

export const LocationPicker: React.FC<LocationPickerProps> = ({
  location,
  onChange,
  onRequestGeolocation,
  geoStatus,
  geoMessage,
  officers,
  fullWidth = false,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const trimmed = query.trim();
  const isFiveDigitZip = /^\d{5}$/.test(trimmed);

  const zipResolution = useMemo(() => {
    if (!isFiveDigitZip) return null;
    return resolveZipPlace(trimmed, officers);
  }, [isFiveDigitZip, trimmed, officers]);

  const matchingStates = useMemo(() => {
    if (!trimmed) return STATES_METADATA;
    const lower = trimmed.toLowerCase();
    return STATES_METADATA.filter(
      (s) =>
        s.name.toLowerCase().includes(lower) ||
        s.code.toLowerCase() === lower ||
        s.majorCity.toLowerCase().includes(lower) ||
        s.capital.toLowerCase().includes(lower)
    ).slice(0, 12);
  }, [trimmed]);

  const matchingCities = useMemo(() => {
    if (!trimmed || trimmed.length < 2) return [];
    const lower = trimmed.toLowerCase();
    const seen = new Set<string>();
    const results: Array<{ city: string; state: string; zip: string; lat: number; lng: number }> = [];
    for (const p of KNOWN_ZIP_PLACES) {
      const key = `${p.city}-${p.state}`;
      if (
        !seen.has(key) &&
        (p.city.toLowerCase().includes(lower) || p.zip.startsWith(lower))
      ) {
        seen.add(key);
        results.push(p);
      }
      if (results.length >= 6) break;
    }
    return results;
  }, [trimmed]);

  const selectNational = () => {
    onChange({
      mode: 'national',
      label: 'All 50 States + DC',
      expandNeighbors: false,
    });
    setQuery('');
    setOpen(false);
  };

  const selectState = (code: string) => {
    const st = STATES_BY_CODE[code];
    if (!st) return;
    onChange({
      mode: 'state',
      state: st.code,
      lat: st.lat,
      lng: st.lng,
      label: `${st.name} (${st.code})`,
      expandNeighbors: false,
    });
    setQuery('');
    setOpen(false);
  };

  const selectZip = (zip: string) => {
    const resolved = resolveZipPlace(zip, officers);
    onChange({
      mode: 'zip',
      zip,
      state: resolved?.state,
      city: resolved?.city,
      lat: resolved?.lat,
      lng: resolved?.lng,
      label: resolved ? `ZIP ${zip} · ${resolved.city}, ${resolved.state}` : `ZIP ${zip}`,
      expandNeighbors: false,
    });
    setQuery('');
    setOpen(false);
  };

  const selectCity = (city: string, state: string, zip: string, lat: number, lng: number) => {
    onChange({
      mode: 'city',
      city,
      state,
      zip,
      lat,
      lng,
      label: `${city}, ${state}`,
      expandNeighbors: false,
    });
    setQuery('');
    setOpen(false);
  };

  const handleSubmitQuery = (e: React.FormEvent) => {
    e.preventDefault();
    if (isFiveDigitZip) {
      selectZip(trimmed);
      return;
    }
    if (matchingStates.length === 1) {
      selectState(matchingStates[0].code);
      return;
    }
    if (matchingCities.length > 0) {
      const c = matchingCities[0];
      selectCity(c.city, c.state, c.zip, c.lat, c.lng);
    }
  };

  return (
    <div ref={containerRef} className={`relative flex items-center gap-2 ${fullWidth ? 'w-full' : 'min-w-0'}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`min-h-[40px] inline-flex items-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer ${
          fullWidth ? 'flex-1 justify-between min-w-0' : 'max-w-[240px] md:max-w-[300px]'
        }`}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <span className="flex items-center gap-2 min-w-0">
          {location.mode === 'national' ? (
            <Globe className="w-4 h-4 shrink-0 text-slate-600 dark:text-slate-400" />
          ) : (
            <MapPin className="w-4 h-4 shrink-0 text-slate-800 dark:text-sky-400" />
          )}
          <span className="truncate">{location.label}</span>
        </span>
        <ChevronDown className="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
      </button>

      {location.mode !== 'national' && (
        <button
          type="button"
          onClick={selectNational}
          className={`${
            fullWidth ? 'inline-flex' : 'hidden sm:inline-flex'
          } min-h-[40px] items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer`}
        >
          All 50 States
        </button>
      )}

      {open && (
        <div
          className={`absolute top-full mt-1.5 z-50 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#11192B] shadow-xl ${
            fullWidth ? 'left-0 right-0' : 'left-0 w-[340px] sm:w-[380px]'
          }`}
        >
          <div className="p-3 border-b border-slate-200 dark:border-slate-800">
            <form onSubmit={handleSubmitQuery} className="relative">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Enter 5-digit ZIP, city, or state (e.g. 04101, ME)"
                autoFocus
                className="w-full min-h-[42px] rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/80 pl-9 pr-8 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-950"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </form>

            <div className="mt-2.5 flex items-center gap-2">
              <button
                type="button"
                onClick={selectNational}
                className={`flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  location.mode === 'national'
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-950'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>All 50 States</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onRequestGeolocation();
                  setOpen(false);
                }}
                disabled={geoStatus === 'locating'}
                className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>{geoStatus === 'locating' ? 'Locating…' : 'Detect Location'}</span>
              </button>
            </div>

            {geoMessage && (
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-snug">
                {geoMessage}
              </p>
            )}
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {isFiveDigitZip && (
              <button
                type="button"
                onClick={() => selectZip(trimmed)}
                className="w-full px-3.5 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center justify-between gap-2 cursor-pointer"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white font-mono tabular-nums">
                    Search ZIP {trimmed}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    {zipResolution
                      ? `${zipResolution.city}, ${zipResolution.state} (exact + closest nearby fallback)`
                      : 'Check exact match & closest nearby jurisdictions'}
                  </div>
                </div>
                <span className="text-xs font-medium text-slate-700 dark:text-sky-400">Apply →</span>
              </button>
            )}

            {matchingCities.length > 0 && (
              <div className="py-1.5">
                <div className="px-3.5 py-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                  Cities & ZIP Codes
                </div>
                {matchingCities.map((c) => (
                  <button
                    key={`${c.zip}-${c.city}`}
                    type="button"
                    onClick={() => selectCity(c.city, c.state, c.zip, c.lat, c.lng)}
                    className="w-full px-3.5 py-2 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center justify-between cursor-pointer"
                  >
                    <span className="text-slate-900 dark:text-slate-100 font-medium">
                      {c.city}, {c.state}
                    </span>
                    <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {c.zip}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="py-1.5">
              <div className="px-3.5 py-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                Jurisdictions (50 States + D.C.)
              </div>
              {matchingStates.map((st) => (
                <button
                  key={st.code}
                  type="button"
                  onClick={() => selectState(st.code)}
                  className={`w-full px-3.5 py-2 text-left text-sm flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer ${
                    location.state === st.code && location.mode === 'state'
                      ? 'bg-slate-100 dark:bg-slate-800 font-semibold text-slate-950 dark:text-white'
                      : 'text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <span>{st.name}</span>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                    {st.code}
                  </span>
                </button>
              ))}
              {matchingStates.length === 0 && !isFiveDigitZip && (
                <p className="px-3.5 py-4 text-xs text-slate-500 dark:text-slate-400">
                  No matching state or city. Enter a 5-digit U.S. ZIP code for exact & nearby lookup.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
