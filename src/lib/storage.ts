import {
  IceActivityReport,
  IceMisconductRecord,
  IncidentRecord,
  OfficerDossier,
  SourceLink,
} from '../types';

const DB_NAME = 'leo_reviewer_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'kv_store';
const LS_PREFIX = 'leo_reviewer_v1_';

export interface PersistedState {
  userOfficers: OfficerDossier[];
  appendedIncidents: Record<string, IncidentRecord[]>; // officerId -> incidents
  appendedLinks: Record<string, SourceLink[]>; // `${officerId}:${incidentId}` -> links
  userIceReports: IceActivityReport[];
  userIceMisconduct: IceMisconductRecord[];
  iceVotes: Record<string, 'corroborate' | 'dispute'>;
  iceScoreDeltas: Record<string, { corroborate: number; dispute: number }>;
  lastSubmitAt: number;
}

export const DEFAULT_PERSISTED_STATE: PersistedState = {
  userOfficers: [],
  appendedIncidents: {},
  appendedLinks: {},
  userIceReports: [],
  userIceMisconduct: [],
  iceVotes: {},
  iceScoreDeltas: {},
  lastSubmitAt: 0,
};

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbSet<T>(key: string, value: T): Promise<boolean> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(value, key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return false;
  }
}

export async function loadPersistedState(): Promise<PersistedState> {
  const fromIdb = await idbGet<PersistedState>('ledger_state');
  if (fromIdb) {
    return { ...DEFAULT_PERSISTED_STATE, ...fromIdb };
  }
  try {
    const raw = localStorage.getItem(`${LS_PREFIX}ledger_state`);
    if (raw) {
      return { ...DEFAULT_PERSISTED_STATE, ...JSON.parse(raw) };
    }
  } catch {
    // Ignore storage read errors in restricted frames
  }
  return { ...DEFAULT_PERSISTED_STATE };
}

export async function savePersistedState(state: PersistedState): Promise<void> {
  const ok = await idbSet('ledger_state', state);
  try {
    localStorage.setItem(`${LS_PREFIX}ledger_state`, JSON.stringify(state));
  } catch {
    // Fallback already handled via IndexedDB when ok === true
    if (!ok) {
      // Both storage layers blocked; keep in memory
    }
  }
}

export function isValidHttpsUrl(raw: string): boolean {
  try {
    const trimmed = raw.trim();
    if (!trimmed) return false;
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && parsed.hostname.includes('.');
  } catch {
    return false;
  }
}

export function getDomainFromUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return raw;
  }
}
