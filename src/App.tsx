import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  ClipboardList,
  Compass,
  FileSearch,
  Globe,
  Inbox,
  Map as MapIcon,
  MapPin,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Sun,
} from 'lucide-react';
import { AppSyncHub } from './components/AppSyncHub';
import { IceActivityTracker } from './components/IceActivityTracker';
import { LocationPicker } from './components/LocationPicker';
import { OfficerCard } from './components/OfficerCard';
import { OfficerDossierView } from './components/OfficerDossierView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { PublicRecordLookupPanel } from './components/PublicRecordLookupPanel';
import { ReviewQueueView } from './components/ReviewQueueView';
import { StatesIndexView } from './components/StatesIndexView';
import { SubmitModalInitialMode, SubmitRecordModal } from './components/SubmitRecordModal';
import { useTheme } from './hooks/useTheme';
import { SEED_ICE_MISCONDUCT } from './data/seedIceMisconduct';
import { SEED_ICE_REPORTS } from './data/seedIceReports';
import {
  getHighestVerificationTier,
  hasDomesticViolenceIncident,
  SEED_OFFICERS,
} from './data/seedOfficers';
import { STATES_BY_CODE, STATES_METADATA } from './data/statesMetadata';
import { auth, googleProvider } from './firebase';
import {
  deleteDossierFromCloud,
  promoteDossierInCloud,
  pushLocalLedgerToCloud,
  registerOrHeartbeatDevice,
  subscribeToUserSyncWorkspace,
  syncDossierToCloud,
  syncIceMisconductToCloud,
  syncIceReportToCloud,
  syncIceVoteToCloud,
  syncIncidentToCloud,
  syncSourceLinkToCloud,
  unlinkDeviceFromCloud,
} from './lib/cloudSync';
import { findClosestOfficersForZip, reverseGeocodeOffline } from './lib/geo';
import {
  DEFAULT_PERSISTED_STATE,
  loadPersistedState,
  PersistedState,
  savePersistedState,
} from './lib/storage';
import {
  CaseStatus,
  IceActivityReport,
  IceMisconductRecord,
  INCIDENT_CATEGORIES,
  IncidentCategory,
  IncidentRecord,
  LinkedDevice,
  LocationFilter,
  OfficerDossier,
  RecordDestination,
  SourceLink,
  VERIFICATION_TIERS,
  VerificationTier,
} from './types';

type ActiveTab = 'directory' | 'states' | 'ice' | 'lookup' | 'queue' | 'sync';

const COOLDOWN_SECONDS = 15;

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('tab') === 'sync') return 'sync';
    }
    return 'directory';
  });
  const [persisted, setPersisted] = useState<PersistedState>(DEFAULT_PERSISTED_STATE);
  const [hydrated, setHydrated] = useState(false);

  // Firebase Auth & Live Cloud Sync State
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [linkedDevices, setLinkedDevices] = useState<LinkedDevice[]>([]);
  const [cloudDossiers, setCloudDossiers] = useState<OfficerDossier[]>([]);
  const [cloudIncidents, setCloudIncidents] = useState<Record<string, IncidentRecord[]>>({});
  const [cloudLinks, setCloudLinks] = useState<Record<string, SourceLink[]>>({});
  const [cloudIceReports, setCloudIceReports] = useState<IceActivityReport[]>([]);
  const [cloudIceMisconduct, setCloudIceMisconduct] = useState<IceMisconductRecord[]>([]);
  const [cloudIceVotes, setCloudIceVotes] = useState<Record<string, 'corroborate' | 'dispute'>>(
    {}
  );

  // Location & Geolocation state
  const [location, setLocation] = useState<LocationFilter>({
    mode: 'national',
    label: 'All 50 States + DC',
    expandNeighbors: false,
  });
  const [geoStatus, setGeoStatus] = useState<'idle' | 'locating' | 'granted' | 'denied'>('idle');
  const [geoMessage, setGeoMessage] = useState<string | undefined>(undefined);

  // Selected state for 50-State Index & Lookup tabs
  const [focusedStateCode, setFocusedStateCode] = useState<string>('ME');

  // Directory multi-facet filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | IncidentCategory>('all');
  const [tierFilter, setTierFilter] = useState<'all' | VerificationTier>('all');
  const [caseStatusFilter, setCaseStatusFilter] = useState<'all' | CaseStatus>('all');
  const [yearFilter, setYearFilter] = useState<'all' | '2025' | '2024' | '2023' | '2022_earlier'>(
    'all'
  );

  // Active officer dossier detail
  const [selectedOfficerId, setSelectedOfficerId] = useState<string | null>(null);

  // Submission modal
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submitModalMode, setSubmitModalMode] = useState<SubmitModalInitialMode>({
    tab: 'single',
    singleMode: 'new_officer',
  });

  // Rate-limit countdown tick
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setLinkedDevices([]);
        setCloudDossiers([]);
        setCloudIncidents({});
        setCloudLinks({});
        setCloudIceReports([]);
        setCloudIceMisconduct([]);
        setCloudIceVotes({});
      }
    });
    return unsub;
  }, []);

  // Live Firestore cross-device sync subscription (strictly gated on authReady && uid)
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    registerOrHeartbeatDevice(uid).catch((err) => {
      setSyncError(err instanceof Error ? err.message : 'Unable to register synced device.');
    });
    const unsubscribe = subscribeToUserSyncWorkspace(uid, {
      onDevices: setLinkedDevices,
      onDossiers: setCloudDossiers,
      onIncidents: setCloudIncidents,
      onLinks: setCloudLinks,
      onIceReports: setCloudIceReports,
      onIceMisconduct: setCloudIceMisconduct,
      onIceVotes: setCloudIceVotes,
    });
    return unsubscribe;
  }, [authReady, uid]);

  // Hydrate offline IndexedDB / localStorage state
  useEffect(() => {
    let mounted = true;
    loadPersistedState().then((loaded) => {
      if (mounted) {
        setPersisted(loaded);
        setHydrated(true);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Persist changes to IndexedDB + localStorage after hydration
  useEffect(() => {
    if (!hydrated) return;
    savePersistedState(persisted);
  }, [persisted, hydrated]);

  // Cooldown timer
  const cooldownRemainingSec = useMemo(() => {
    if (!persisted.lastSubmitAt) return 0;
    const elapsed = Math.floor((nowTick - persisted.lastSubmitAt) / 1000);
    return Math.max(0, COOLDOWN_SECONDS - elapsed);
  }, [persisted.lastSubmitAt, nowTick]);

  useEffect(() => {
    if (cooldownRemainingSec <= 0) return;
    const id = window.setInterval(() => {
      setNowTick(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownRemainingSec]);

  // Browser geolocation request (called on load and via Location Picker)
  const requestGeolocation = useCallback((silentOnFail = false) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      if (!silentOnFail) {
        setGeoStatus('denied');
        setGeoMessage('Browser geolocation is unavailable. Use manual ZIP or State search.');
      }
      return;
    }

    setGeoStatus('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const place = reverseGeocodeOffline(pos.coords.latitude, pos.coords.longitude);
        setGeoStatus('granted');
        setGeoMessage(`Detected near ${place.city}, ${place.state} ${place.zip}`);
        setLocation({
          mode: 'zip',
          zip: place.zip,
          city: place.city,
          state: place.state,
          lat: place.lat,
          lng: place.lng,
          label: `ZIP ${place.zip} · ${place.city}, ${place.state}`,
          expandNeighbors: false,
        });
        setFocusedStateCode(place.state);
      },
      () => {
        setGeoStatus('denied');
        if (!silentOnFail) {
          setGeoMessage(
            'Location permission declined. Showing All 50 States — select any ZIP or state above.'
          );
        }
      },
      { enableHighAccuracy: false, timeout: 4500, maximumAge: 600000 }
    );
  }, []);

  // Graceful geolocation attempt on initial load
  useEffect(() => {
    requestGeolocation(true);
  }, [requestGeolocation]);

  // Merge seed officers + local IndexedDB officers + live cloud synced officers (deduplicated by ID)
  const mergedUserOfficers = useMemo<OfficerDossier[]>(() => {
    const byId = new Map<string, OfficerDossier>();
    for (const o of persisted.userOfficers) {
      byId.set(o.id, o);
    }
    for (const o of cloudDossiers) {
      byId.set(o.id, o);
    }
    return Array.from(byId.values());
  }, [persisted.userOfficers, cloudDossiers]);

  const activeOfficers = useMemo<OfficerDossier[]>(() => {
    const localUserOfficers = mergedUserOfficers.filter(
      (o) => (o.destination ?? 'local_ledger') === 'local_ledger'
    );
    const combined = [...localUserOfficers, ...SEED_OFFICERS];

    return combined.map((officer) => {
      const incById = new Map<string, IncidentRecord>();
      for (const inc of [
        ...(cloudIncidents[officer.id] ?? []),
        ...(persisted.appendedIncidents[officer.id] ?? []),
        ...officer.incidents,
      ]) {
        if (!incById.has(inc.id)) incById.set(inc.id, inc);
      }

      const allIncidents = Array.from(incById.values()).map((inc) => {
        const linkKey = `${officer.id}:${inc.id}`;
        const linkById = new Map<string, SourceLink>();
        for (const l of [
          ...(cloudLinks[linkKey] ?? []),
          ...(persisted.appendedLinks[linkKey] ?? []),
          ...inc.sources,
        ]) {
          if (!linkById.has(l.id)) linkById.set(l.id, l);
        }
        return {
          ...inc,
          sources: Array.from(linkById.values()),
        };
      });

      return {
        ...officer,
        incidents: allIncidents,
      };
    });
  }, [
    mergedUserOfficers,
    persisted.appendedIncidents,
    persisted.appendedLinks,
    cloudIncidents,
    cloudLinks,
  ]);

  const queuedOfficers = useMemo(
    () => mergedUserOfficers.filter((o) => o.destination === 'community_queue'),
    [mergedUserOfficers]
  );

  const domesticViolenceCount = useMemo(
    () => activeOfficers.filter((o) => hasDomesticViolenceIncident(o)).length,
    [activeOfficers]
  );

  const mergedIceVotes = useMemo<Record<string, 'corroborate' | 'dispute'>>(() => {
    return {
      ...persisted.iceVotes,
      ...cloudIceVotes,
    };
  }, [persisted.iceVotes, cloudIceVotes]);

  // Merge ICE reports + local user reports + cloud synced reports + vote deltas
  const mergedIceReports = useMemo<IceActivityReport[]>(() => {
    const byId = new Map<string, IceActivityReport>();
    for (const r of [...cloudIceReports, ...persisted.userIceReports, ...SEED_ICE_REPORTS]) {
      if (!byId.has(r.id)) byId.set(r.id, r);
    }
    return Array.from(byId.values()).map((r) => {
      const delta = persisted.iceScoreDeltas[r.id];
      const cloudVote = cloudIceVotes[r.id];
      const localVote = persisted.iceVotes[r.id];
      let corDelta = delta?.corroborate ?? 0;
      let disDelta = delta?.dispute ?? 0;
      if (cloudVote && !localVote) {
        if (cloudVote === 'corroborate') corDelta += 1;
        if (cloudVote === 'dispute') disDelta += 1;
      }
      return {
        ...r,
        corroborations: Math.max(0, r.corroborations + corDelta),
        disputes: Math.max(0, r.disputes + disDelta),
      };
    });
  }, [
    persisted.userIceReports,
    persisted.iceScoreDeltas,
    persisted.iceVotes,
    cloudIceReports,
    cloudIceVotes,
  ]);

  const mergedIceMisconduct = useMemo<IceMisconductRecord[]>(() => {
    const byId = new Map<string, IceMisconductRecord>();
    for (const r of [
      ...cloudIceMisconduct,
      ...(persisted.userIceMisconduct ?? []),
      ...SEED_ICE_MISCONDUCT,
    ]) {
      if (!byId.has(r.id)) byId.set(r.id, r);
    }
    return Array.from(byId.values());
  }, [cloudIceMisconduct, persisted.userIceMisconduct]);

  const selectedOfficer = useMemo(
    () => activeOfficers.find((o) => o.id === selectedOfficerId) || null,
    [activeOfficers, selectedOfficerId]
  );

  // Apply non-location multi-facet filters (category, tier, caseStatus, year, text keyword)
  const facetFilteredOfficers = useMemo(() => {
    const rawQ = searchQuery.trim();
    const isSearchFiveDigitZip = /^\d{5}$/.test(rawQ);
    const q = rawQ.toLowerCase();

    return activeOfficers.filter((officer) => {
      if (categoryFilter !== 'all') {
        if (!officer.incidents.some((i) => i.category === categoryFilter)) return false;
      }
      if (tierFilter !== 'all') {
        if (getHighestVerificationTier(officer) !== tierFilter && !officer.incidents.some((i) => i.verificationTier === tierFilter)) {
          return false;
        }
      }
      if (caseStatusFilter !== 'all') {
        if (!officer.incidents.some((i) => i.caseStatus === caseStatusFilter)) return false;
      }
      if (yearFilter !== 'all') {
        const matchesYear = officer.incidents.some((i) => {
          if (yearFilter === '2022_earlier') return i.year <= 2022;
          return String(i.year) === yearFilter;
        });
        if (!matchesYear) return false;
      }

      // If user typed a 5-digit ZIP directly in the search box, let the ZIP proximity engine handle it
      if (q && !isSearchFiveDigitZip) {
        const haystack = [
          officer.fullName,
          officer.badgeNumber,
          officer.department,
          officer.city,
          officer.state,
          STATES_BY_CODE[officer.state]?.name || '',
          officer.zip,
          ...officer.incidents.map((i) => `${i.title} ${i.summary} ${i.docketNumber || ''}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [activeOfficers, searchQuery, categoryFilter, tierFilter, caseStatusFilter, yearFilter]);

  // Apply Location Filter + Closest Nearby ZIP Fallback
  const directoryResults = useMemo(() => {
    const rawSearch = searchQuery.trim();
    const activeZipTarget = /^\d{5}$/.test(rawSearch)
      ? rawSearch
      : location.mode === 'zip' && location.zip
      ? location.zip
      : null;

    if (activeZipTarget) {
      const { exactMatches, nearbyMatches, resolvedPlace } = findClosestOfficersForZip(
        activeZipTarget,
        facetFilteredOfficers,
        12
      );
      if (exactMatches.length > 0) {
        return {
          mode: 'exact_zip' as const,
          zipTarget: activeZipTarget,
          resolvedPlace,
          officers: exactMatches,
          nearbyMatches: [],
        };
      }
      return {
        mode: 'nearby_fallback' as const,
        zipTarget: activeZipTarget,
        resolvedPlace,
        officers: [],
        nearbyMatches,
      };
    }

    if (location.mode === 'state' && location.state) {
      const allowed = new Set<string>([location.state]);
      if (location.expandNeighbors) {
        for (const n of STATES_BY_CODE[location.state]?.neighbors ?? []) {
          allowed.add(n);
        }
      }
      const list = facetFilteredOfficers.filter((o) => allowed.has(o.state));
      return {
        mode: 'standard' as const,
        zipTarget: null,
        resolvedPlace: null,
        officers: list,
        nearbyMatches: [],
      };
    }

    if (location.mode === 'city' && location.city && location.state) {
      const cityLower = location.city.toLowerCase();
      const exactCity = facetFilteredOfficers.filter(
        (o) => o.state === location.state && o.city.toLowerCase() === cityLower
      );
      if (exactCity.length > 0) {
        return {
          mode: 'standard' as const,
          zipTarget: null,
          resolvedPlace: null,
          officers: exactCity,
          nearbyMatches: [],
        };
      }
      if (location.zip) {
        const { nearbyMatches, resolvedPlace } = findClosestOfficersForZip(
          location.zip,
          facetFilteredOfficers,
          12
        );
        return {
          mode: 'nearby_fallback' as const,
          zipTarget: location.zip,
          resolvedPlace,
          officers: [],
          nearbyMatches,
        };
      }
    }

    return {
      mode: 'standard' as const,
      zipTarget: null,
      resolvedPlace: null,
      officers: facetFilteredOfficers,
      nearbyMatches: [],
    };
  }, [facetFilteredOfficers, location, searchQuery]);

  const hasActiveFacets =
    searchQuery.trim() !== '' ||
    categoryFilter !== 'all' ||
    tierFilter !== 'all' ||
    caseStatusFilter !== 'all' ||
    yearFilter !== 'all';

  const resetAllFilters = () => {
    setSearchQuery('');
    setCategoryFilter('all');
    setTierFilter('all');
    setCaseStatusFilter('all');
    setYearFilter('all');
  };

  // Handlers for persistence mutations
  const stampCooldown = () => {
    const ts = Date.now();
    setNowTick(ts);
    return ts;
  };

  const handleCreateOfficer = (officer: OfficerDossier) => {
    const ts = stampCooldown();
    setPersisted((prev) => ({
      ...prev,
      userOfficers: [officer, ...prev.userOfficers],
      lastSubmitAt: ts,
    }));
    if (uid) {
      syncDossierToCloud(uid, officer).catch((err) => {
        setSyncError(err instanceof Error ? err.message : 'Cloud sync failed.');
      });
    }
  };

  const handleAppendIncident = (officerId: string, incident: IncidentRecord) => {
    const ts = stampCooldown();
    setPersisted((prev) => ({
      ...prev,
      appendedIncidents: {
        ...prev.appendedIncidents,
        [officerId]: [incident, ...(prev.appendedIncidents[officerId] ?? [])],
      },
      lastSubmitAt: ts,
    }));
    if (uid) {
      syncIncidentToCloud(uid, officerId, incident).catch((err) => {
        setSyncError(err instanceof Error ? err.message : 'Cloud sync failed.');
      });
    }
  };

  const handleAppendLink = (officerId: string, incidentId: string, link: SourceLink) => {
    const ts = stampCooldown();
    const key = `${officerId}:${incidentId}`;
    setPersisted((prev) => ({
      ...prev,
      appendedLinks: {
        ...prev.appendedLinks,
        [key]: [link, ...(prev.appendedLinks[key] ?? [])],
      },
      lastSubmitAt: ts,
    }));
    if (uid) {
      syncSourceLinkToCloud(uid, officerId, incidentId, link).catch((err) => {
        setSyncError(err instanceof Error ? err.message : 'Cloud sync failed.');
      });
    }
  };

  const handleBulkImport = (imported: OfficerDossier[], _dest: RecordDestination) => {
    const ts = stampCooldown();
    setPersisted((prev) => ({
      ...prev,
      userOfficers: [...imported, ...prev.userOfficers],
      lastSubmitAt: ts,
    }));
    if (uid) {
      Promise.all(imported.slice(0, 50).map((o) => syncDossierToCloud(uid, o))).catch((err) => {
        setSyncError(err instanceof Error ? err.message : 'Cloud bulk sync failed.');
      });
    }
  };

  const handleApproveQueued = (officerId: string) => {
    setPersisted((prev) => ({
      ...prev,
      userOfficers: prev.userOfficers.map((o) =>
        o.id === officerId ? { ...o, destination: 'local_ledger' } : o
      ),
    }));
    if (uid) {
      promoteDossierInCloud(uid, officerId).catch((err) => {
        setSyncError(err instanceof Error ? err.message : 'Cloud promotion failed.');
      });
    }
  };

  const handleRemoveQueued = (officerId: string) => {
    setPersisted((prev) => ({
      ...prev,
      userOfficers: prev.userOfficers.filter((o) => o.id !== officerId),
    }));
    if (uid) {
      deleteDossierFromCloud(uid, officerId).catch((err) => {
        setSyncError(err instanceof Error ? err.message : 'Cloud delete failed.');
      });
    }
  };

  const handleIceVote = (reportId: string, kind: 'corroborate' | 'dispute') => {
    const existingVote = mergedIceVotes[reportId];
    const nextVote: 'corroborate' | 'dispute' | null = existingVote === kind ? null : kind;

    setPersisted((prev) => {
      const prevLocal = prev.iceVotes[reportId];
      const currentDelta = prev.iceScoreDeltas[reportId] ?? { corroborate: 0, dispute: 0 };
      const nextDelta = { ...currentDelta };
      const nextVotes = { ...prev.iceVotes };

      if (nextVote === null) {
        delete nextVotes[reportId];
        if (prevLocal) nextDelta[prevLocal] -= 1;
      } else {
        if (prevLocal) nextDelta[prevLocal] -= 1;
        nextVotes[reportId] = nextVote;
        nextDelta[nextVote] += 1;
      }

      return {
        ...prev,
        iceVotes: nextVotes,
        iceScoreDeltas: {
          ...prev.iceScoreDeltas,
          [reportId]: nextDelta,
        },
      };
    });

    if (uid) {
      syncIceVoteToCloud(uid, reportId, nextVote).catch((err) => {
        setSyncError(err instanceof Error ? err.message : 'Cloud vote sync failed.');
      });
    }
  };

  const handleSubmitIceReport = (
    payload: Omit<
      IceActivityReport,
      'id' | 'timestamp' | 'corroborations' | 'disputes' | 'isUserSubmitted'
    >
  ) => {
    const ts = stampCooldown();
    const created: IceActivityReport = {
      ...payload,
      id: `ice-usr-${ts}`,
      timestamp: new Date(ts).toISOString(),
      corroborations: 1,
      disputes: 0,
      isUserSubmitted: true,
    };
    setPersisted((prev) => ({
      ...prev,
      userIceReports: [created, ...prev.userIceReports],
      lastSubmitAt: ts,
    }));
    if (uid) {
      syncIceReportToCloud(uid, created).catch((err) => {
        setSyncError(err instanceof Error ? err.message : 'Cloud ICE report sync failed.');
      });
    }
  };

  const handleSubmitIceMisconduct = (
    payload: Omit<IceMisconductRecord, 'id' | 'isUserSubmitted' | 'submittedAt'>
  ) => {
    const ts = stampCooldown();
    const created: IceMisconductRecord = {
      ...payload,
      id: `ice-mis-usr-${ts}`,
      isUserSubmitted: true,
      submittedAt: new Date(ts).toISOString(),
    };
    setPersisted((prev) => ({
      ...prev,
      userIceMisconduct: [created, ...(prev.userIceMisconduct ?? [])],
      lastSubmitAt: ts,
    }));
    if (uid) {
      syncIceMisconductToCloud(uid, created).catch((err) => {
        setSyncError(
          err instanceof Error ? err.message : 'Cloud ICE misconduct report sync failed.'
        );
      });
    }
  };

  const handleSignInSync = async () => {
    setSyncError(null);
    setSyncMessage(null);
    setSyncBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user?.uid) {
        const pushed = await pushLocalLedgerToCloud(cred.user.uid, persisted);
        setSyncMessage(
          pushed > 0
            ? `Signed in and synchronized ${pushed} offline records to your cloud workspace.`
            : 'Signed in. Real-time synchronization between mobile and web is active.'
        );
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Sign-in cancelled or unavailable.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleSignOutSync = async () => {
    setSyncError(null);
    setSyncBusy(true);
    try {
      await signOut(auth);
      setSyncMessage('Disconnected cloud sync. Local offline archive remains available.');
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Failed to disconnect.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handlePushLocalToCloud = async () => {
    if (!uid) return;
    setSyncError(null);
    setSyncBusy(true);
    try {
      const pushed = await pushLocalLedgerToCloud(uid, persisted);
      setSyncMessage(
        pushed > 0
          ? `Synchronized ${pushed} local records across your linked devices.`
          : 'All local records are already up to date in the cloud.'
      );
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Cloud sync failed.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleImportSyncBundle = (rawJson: string): { added: number; error?: string } => {
    try {
      const parsed = JSON.parse(rawJson) as Partial<PersistedState>;
      if (typeof parsed !== 'object' || parsed === null) {
        return { added: 0, error: 'Invalid sync bundle format.' };
      }
      let added = 0;
      setPersisted((prev) => {
        const existingOffIds = new Set(prev.userOfficers.map((o) => o.id));
        const newOfficers = (Array.isArray(parsed.userOfficers) ? parsed.userOfficers : []).filter(
          (o) => o && typeof o.id === 'string' && !existingOffIds.has(o.id)
        );
        added += newOfficers.length;

        const existingIceIds = new Set(prev.userIceReports.map((r) => r.id));
        const newIce = (Array.isArray(parsed.userIceReports) ? parsed.userIceReports : []).filter(
          (r) => r && typeof r.id === 'string' && !existingIceIds.has(r.id)
        );
        added += newIce.length;

        const existingMisIds = new Set((prev.userIceMisconduct ?? []).map((r) => r.id));
        const newMis = (
          Array.isArray(parsed.userIceMisconduct) ? parsed.userIceMisconduct : []
        ).filter((r) => r && typeof r.id === 'string' && !existingMisIds.has(r.id));
        added += newMis.length;

        const nextInc = { ...prev.appendedIncidents };
        if (parsed.appendedIncidents && typeof parsed.appendedIncidents === 'object') {
          for (const [k, arr] of Object.entries(parsed.appendedIncidents)) {
            if (!Array.isArray(arr)) continue;
            const cur = nextInc[k] ?? [];
            const ids = new Set(cur.map((i) => i.id));
            const toAdd = arr.filter((i) => i && typeof i.id === 'string' && !ids.has(i.id));
            if (toAdd.length > 0) {
              nextInc[k] = [...toAdd, ...cur];
              added += toAdd.length;
            }
          }
        }

        const nextLinks = { ...prev.appendedLinks };
        if (parsed.appendedLinks && typeof parsed.appendedLinks === 'object') {
          for (const [k, arr] of Object.entries(parsed.appendedLinks)) {
            if (!Array.isArray(arr)) continue;
            const cur = nextLinks[k] ?? [];
            const ids = new Set(cur.map((l) => l.id));
            const toAdd = arr.filter((l) => l && typeof l.id === 'string' && !ids.has(l.id));
            if (toAdd.length > 0) {
              nextLinks[k] = [...toAdd, ...cur];
              added += toAdd.length;
            }
          }
        }

        return {
          ...prev,
          userOfficers: [...newOfficers, ...prev.userOfficers],
          userIceReports: [...newIce, ...prev.userIceReports],
          userIceMisconduct: [...newMis, ...(prev.userIceMisconduct ?? [])],
          appendedIncidents: nextInc,
          appendedLinks: nextLinks,
          iceVotes: { ...prev.iceVotes, ...(parsed.iceVotes ?? {}) },
        };
      });
      return { added };
    } catch {
      return { added: 0, error: 'Could not parse JSON sync bundle.' };
    }
  };

  const handleExportLocalJson = () => {
    const blob = new Blob([JSON.stringify(persisted, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `leo-reviewer-local-ledger-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openSubmitModal = (mode: SubmitModalInitialMode) => {
    setSubmitModalMode(mode);
    setSubmitModalOpen(true);
  };

  const handleLocationChange = (next: LocationFilter) => {
    setLocation(next);
    if (next.state) {
      setFocusedStateCode(next.state);
    }
    setSelectedOfficerId(null);
  };

  const activeDirectoryStateCode =
    directoryResults.resolvedPlace?.state || location.state || undefined;
  const activeDirectoryCity =
    directoryResults.resolvedPlace?.city || location.city || undefined;
  const localMatchCount =
    directoryResults.mode === 'nearby_fallback' ? 0 : directoryResults.officers.length;

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    mobileLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'directory', label: 'Officer Directory', mobileLabel: 'Directory', icon: ClipboardList },
    { id: 'states', label: '50-State Index', mobileLabel: '50 States', icon: MapIcon },
    { id: 'ice', label: 'ICE & Misconduct', mobileLabel: 'ICE', icon: ShieldAlert },
    { id: 'lookup', label: 'Public Lookup', mobileLabel: 'Lookup', icon: FileSearch },
    { id: 'sync', label: 'Link & Sync', mobileLabel: 'Sync', icon: RefreshCw },
    {
      id: 'queue',
      label: 'Review Queue',
      mobileLabel: 'Queue',
      icon: Inbox,
      badge: queuedOfficers.length,
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-slate-900 dark:bg-[#090F1D] dark:text-slate-100">
      {/* Mandatory Non-Sticky Civic Disclaimer Banner */}
      <div
        role="banner"
        className="bg-slate-950 text-slate-100 dark:bg-[#050914] dark:text-slate-200 border-b border-slate-800 px-4 py-2 text-center text-xs font-medium tracking-tight"
      >
        Independent civic research portal. Not affiliated with any government agency.
      </div>

      <div className="flex-1 flex min-w-0">
        {/* Desktop Left Sidebar */}
        <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1525]">
          <div className="h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center">
            <button
              type="button"
              onClick={() => {
                setActiveTab('directory');
                setSelectedOfficerId(null);
              }}
              className="font-display text-xl font-bold tracking-tight text-slate-950 dark:text-white whitespace-nowrap cursor-pointer"
            >
              L.E.O reviewer
            </button>
          </div>

          <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Primary navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setSelectedOfficerId(null);
                  }}
                  className={`w-full min-h-[42px] px-3 py-2 rounded-md flex items-center justify-between gap-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`font-mono tabular-nums text-xs px-1.5 py-0.5 rounded-xs ${
                        isActive
                          ? 'bg-slate-700 text-white dark:bg-slate-900 dark:text-slate-100'
                          : 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Compact Evidentiary Reference & Offline Controls */}
          <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div className="space-y-1.5 text-[11px] text-slate-600 dark:text-slate-400">
              <div className="font-semibold text-slate-900 dark:text-slate-200">
                Evidentiary Standards
              </div>
              <p className="leading-snug">
                <strong className="text-red-900 dark:text-red-300">Tier 1:</strong> Convicted /
                Decertified
              </p>
              <p className="leading-snug">
                <strong className="text-blue-950 dark:text-sky-300">Tier 2:</strong> Substantiated
                / Settled
              </p>
              <p className="leading-snug">
                <strong className="text-amber-900 dark:text-amber-300">Tier 3:</strong> Pending
                (Presumed Innocent)
              </p>
              <p className="leading-snug">
                <strong className="text-slate-800 dark:text-slate-200">Tier 4:</strong> Verified
                News / Video
              </p>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <PWAInstallButton />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {activeOfficers.length} indexed · 51 jurisdictions
              </p>
            </div>
          </div>
        </aside>

        {/* Main Workspace Column */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Workspace Top Bar (non-sticky on mobile so sticky top tab bar stays ultra-compact) */}
          <header className="relative lg:sticky lg:top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0E1525]/95 backdrop-blur-xs">
            <div className="h-14 lg:h-16 px-3 sm:px-6 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('directory');
                    setSelectedOfficerId(null);
                  }}
                  className="lg:hidden font-display text-base font-bold tracking-tight text-slate-950 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  L.E.O reviewer
                </button>

                <div className="hidden sm:block min-w-0">
                  <LocationPicker
                    location={location}
                    onChange={handleLocationChange}
                    onRequestGeolocation={() => requestGeolocation(false)}
                    geoStatus={geoStatus}
                    geoMessage={geoMessage}
                    officers={activeOfficers}
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                  title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                  className="min-h-[38px] sm:min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/90 px-2.5 sm:px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {theme === 'dark' ? (
                    <>
                      <Sun className="w-4 h-4 text-amber-300 shrink-0" />
                      <span className="hidden md:inline">Light</span>
                    </>
                  ) : (
                    <>
                      <Moon className="w-4 h-4 text-slate-700 shrink-0" />
                      <span className="hidden md:inline">Dark</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => openSubmitModal({ tab: 'single', singleMode: 'new_officer' })}
                  className="min-h-[38px] sm:min-h-[40px] inline-flex items-center gap-1.5 rounded-md bg-slate-900 dark:bg-slate-100 px-3 sm:px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span className="hidden sm:inline">Submit Record / Link</span>
                  <span className="sm:hidden">Submit</span>
                </button>
              </div>
            </div>

            {/* Dedicated Mobile Location Bar (prevents cramped/overlapping controls on narrow phones) */}
            <div className="sm:hidden px-3 pb-2.5">
              <LocationPicker
                location={location}
                onChange={handleLocationChange}
                onRequestGeolocation={() => requestGeolocation(false)}
                geoStatus={geoStatus}
                geoMessage={geoMessage}
                officers={activeOfficers}
                fullWidth
              />
            </div>
          </header>

          {/* Mobile & Tablet Sticky Top Navigation Tabs (always clear of host badges like Netlify at bottom-right) */}
          <nav
            aria-label="Mobile navigation"
            className="lg:hidden sticky top-0 z-20 bg-white/95 dark:bg-[#0E1525]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 grid grid-cols-5 items-stretch"
          >
            {navItems.slice(0, 5).map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id && !selectedOfficer;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setSelectedOfficerId(null);
                  }}
                  className={`min-h-[50px] py-1.5 px-1 flex flex-col items-center justify-center gap-1 border-b-2 transition-colors cursor-pointer ${
                    isActive
                      ? 'border-slate-950 text-slate-950 dark:border-sky-400 dark:text-white font-semibold bg-slate-50/80 dark:bg-slate-800/40'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="text-[10px] leading-none tracking-tight whitespace-nowrap">
                    {item.mobileLabel}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Main Scrollable Viewport (generous bottom clearance above host badges) */}
          <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-16 max-w-[1280px] w-full mx-auto">
            {selectedOfficer ? (
              <OfficerDossierView
                officer={selectedOfficer}
                onBack={() => setSelectedOfficerId(null)}
                onAddIncident={(off) =>
                  openSubmitModal({
                    tab: 'single',
                    singleMode: 'add_incident',
                    officerId: off.id,
                  })
                }
                onAttachLink={(off, incId) =>
                  openSubmitModal({
                    tab: 'single',
                    singleMode: 'attach_link',
                    officerId: off.id,
                    incidentId: incId,
                  })
                }
              />
            ) : activeTab === 'directory' ? (
              <div className="space-y-6">
                {/* Directory Heading & Quick Jurisdiction Shortcuts */}
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                  <div className="space-y-1">
                    <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white tracking-tight">
                      Law Enforcement Public Accountability Directory
                    </h1>
                    <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
                      Search verified POST/MCJA revocations, FOAA/FOIA releases, court dockets, and
                      investigative reporting across all 50 states and Washington, D.C.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setCategoryFilter((prev) =>
                          prev === 'domestic_violence' ? 'all' : 'domestic_violence'
                        )
                      }
                      className={`min-h-[36px] rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        categoryFilter === 'domestic_violence'
                          ? 'border-rose-800 bg-rose-900 text-white dark:border-rose-500 dark:bg-rose-600 dark:text-white'
                          : 'border-rose-300 bg-rose-50 text-rose-950 hover:bg-rose-100 dark:border-rose-800/80 dark:bg-rose-950/50 dark:text-rose-200 dark:hover:bg-rose-950/80'
                      }`}
                    >
                      Domestic Violence Reports ({domesticViolenceCount})
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleLocationChange({
                          mode: 'state',
                          state: 'ME',
                          lat: 43.6591,
                          lng: -70.2568,
                          label: 'Maine (ME)',
                          expandNeighbors: false,
                        })
                      }
                      className={`min-h-[36px] rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        location.state === 'ME' && location.mode === 'state'
                          ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-950'
                          : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      Maine Archive (10)
                    </button>
                    <button
                      type="button"
                      onClick={() => openSubmitModal({ tab: 'bulk' })}
                      className="min-h-[36px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Bulk CSV / JSON Import
                    </button>
                    <div className="lg:hidden">
                      <PWAInstallButton compact />
                    </div>
                  </div>
                </div>

                {/* Multi-Facet Search & Filter Bar */}
                <section
                  aria-label="Directory filters"
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192B] p-4 space-y-3.5"
                >
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="md:col-span-5 relative">
                      <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search name, badge #, agency, city, or 5-digit ZIP…"
                        aria-label="Search officers, departments, cities, or ZIP codes"
                        className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-950"
                      />
                    </div>

                    <div className="md:col-span-3">
                      <select
                        value={categoryFilter}
                        onChange={(e) =>
                          setCategoryFilter(e.target.value as 'all' | IncidentCategory)
                        }
                        aria-label="Filter by incident category"
                        className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-2.5 text-xs font-medium text-slate-800 dark:text-slate-200"
                      >
                        <option value="all">All Incident Categories</option>
                        {Object.entries(INCIDENT_CATEGORIES).map(([key, val]) => (
                          <option key={key} value={key}>
                            {val.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <select
                        value={tierFilter}
                        onChange={(e) =>
                          setTierFilter(e.target.value as 'all' | VerificationTier)
                        }
                        aria-label="Filter by verification tier"
                        className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-2.5 text-xs font-medium text-slate-800 dark:text-slate-200"
                      >
                        <option value="all">All Verification Tiers</option>
                        {Object.values(VERIFICATION_TIERS).map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.shortLabel}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <select
                        value={yearFilter}
                        onChange={(e) =>
                          setYearFilter(
                            e.target.value as 'all' | '2025' | '2024' | '2023' | '2022_earlier'
                          )
                        }
                        aria-label="Filter by incident year"
                        className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-2.5 text-xs font-medium text-slate-800 dark:text-slate-200"
                      >
                        <option value="all">All Years</option>
                        <option value="2025">2025</option>
                        <option value="2024">2024</option>
                        <option value="2023">2023</option>
                        <option value="2022_earlier">2022 & Earlier</option>
                      </select>
                    </div>
                  </div>

                  {/* Secondary Filter Row: Case Status, Neighboring States, Counts */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div className="flex flex-wrap items-center gap-3">
                      <select
                        value={caseStatusFilter}
                        onChange={(e) =>
                          setCaseStatusFilter(e.target.value as 'all' | CaseStatus)
                        }
                        aria-label="Filter by case status"
                        className="min-h-[34px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-2.5 text-xs font-medium text-slate-800 dark:text-slate-200"
                      >
                        <option value="all">All Case Statuses</option>
                        <option value="Decertified / Revoked">Decertified / Revoked</option>
                        <option value="Closed / Adjudicated">Closed / Adjudicated</option>
                        <option value="Civil Settlement">Civil Settlement</option>
                        <option value="Pending Trial">Pending Trial</option>
                        <option value="Under Investigation">Under Investigation</option>
                      </select>

                      {location.mode === 'state' &&
                        location.state &&
                        (STATES_BY_CODE[location.state]?.neighbors.length ?? 0) > 0 && (
                          <label className="min-h-[34px] inline-flex items-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={location.expandNeighbors}
                              onChange={(e) =>
                                setLocation((prev) => ({
                                  ...prev,
                                  expandNeighbors: e.target.checked,
                                }))
                              }
                              className="rounded-xs border-slate-400 dark:border-slate-600 text-slate-900"
                            />
                            <span>
                              Expand to Neighboring States (
                              {STATES_BY_CODE[location.state].neighbors.join(', ')})
                            </span>
                          </label>
                        )}

                      {hasActiveFacets && (
                        <button
                          type="button"
                          onClick={resetAllFilters}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white underline underline-offset-4 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Reset Filters</span>
                        </button>
                      )}
                    </div>

                    <div className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {directoryResults.mode === 'nearby_fallback'
                        ? `0 exact matches · ${directoryResults.nearbyMatches.length} closest nearby`
                        : `${directoryResults.officers.length} ${
                            directoryResults.officers.length === 1 ? 'dossier' : 'dossiers'
                          } matched`}
                    </div>
                  </div>
                </section>

                {/* Closest Nearby ZIP Fallback Banner */}
                {directoryResults.mode === 'nearby_fallback' && directoryResults.zipTarget && (
                  <section
                    role="status"
                    className="rounded-lg border border-blue-300 dark:border-blue-800/80 bg-blue-50/70 dark:bg-blue-950/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5">
                      <Compass className="w-5 h-5 text-blue-900 dark:text-sky-400 shrink-0 mt-0.5" />
                      <div className="space-y-0.5">
                        <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
                          Closest Nearby ZIP Fallback Active for{' '}
                          <span className="font-mono tabular-nums">
                            ZIP {directoryResults.zipTarget}
                          </span>
                          {directoryResults.resolvedPlace &&
                            ` (${directoryResults.resolvedPlace.city}, ${directoryResults.resolvedPlace.state})`}
                        </h2>
                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          Zero exact dossiers matched ZIP {directoryResults.zipTarget}. Displaying
                          the closest nearby records ranked by same 3-digit ZIP prefix, then same
                          state by geographic distance, then bordering states.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        handleLocationChange({
                          mode: 'national',
                          label: 'All 50 States + DC',
                          expandNeighbors: false,
                        });
                      }}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>Show All 50 States</span>
                    </button>
                  </section>
                )}

                {/* Directory Grid */}
                {directoryResults.mode === 'nearby_fallback' ? (
                  directoryResults.nearbyMatches.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                      {directoryResults.nearbyMatches.map((match) => (
                        <OfficerCard
                          key={match.officer.id}
                          officer={match.officer}
                          onSelect={(o) => setSelectedOfficerId(o.id)}
                          proximityLabel={match.proximityLabel}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192B] p-10 text-center space-y-2">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        No nearby dossiers matched your active facet filters.
                      </p>
                      <button
                        type="button"
                        onClick={resetAllFilters}
                        className="text-xs font-semibold text-slate-900 dark:text-sky-400 underline underline-offset-4 cursor-pointer"
                      >
                        Clear active filters
                      </button>
                    </div>
                  )
                ) : directoryResults.officers.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {directoryResults.officers.map((officer) => (
                      <OfficerCard
                        key={officer.id}
                        officer={officer}
                        onSelect={(o) => setSelectedOfficerId(o.id)}
                        proximityLabel={
                          location.mode === 'state' &&
                          location.state &&
                          officer.state !== location.state
                            ? `Neighboring state (${officer.state})`
                            : undefined
                        }
                      />
                    ))}
                  </div>
                ) : (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192B] p-10 text-center space-y-3">
                    <MapPin className="w-6 h-6 mx-auto text-slate-400 dark:text-slate-500" />
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      No dossiers match this exact filter combination.
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                      Clear one or more filters, enter a 5-digit ZIP to activate nearby proximity
                      ranking, or use the Live Public Record Lookup below.
                    </p>
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="min-h-[38px] rounded-md bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white cursor-pointer"
                    >
                      Reset Filters
                    </button>
                  </div>
                )}

                {/* Public Record Discovery & Live Lookup Panel (auto-expands when <= 2 local matches) */}
                <PublicRecordLookupPanel
                  stateCode={activeDirectoryStateCode}
                  city={activeDirectoryCity}
                  localCount={localMatchCount}
                />
              </div>
            ) : activeTab === 'states' ? (
              <StatesIndexView
                officers={activeOfficers}
                selectedState={focusedStateCode}
                onSelectState={(code) => setFocusedStateCode(code)}
                onSelectOfficer={(o) => setSelectedOfficerId(o.id)}
                onOpenInDirectory={(code, expandNeighbors) => {
                  const st = STATES_BY_CODE[code];
                  setLocation({
                    mode: 'state',
                    state: code,
                    lat: st?.lat,
                    lng: st?.lng,
                    label: st ? `${st.name} (${st.code})` : code,
                    expandNeighbors,
                  });
                  setActiveTab('directory');
                }}
              />
            ) : activeTab === 'ice' ? (
              <IceActivityTracker
                reports={mergedIceReports}
                misconductRecords={mergedIceMisconduct}
                votes={mergedIceVotes}
                location={location}
                cooldownRemainingSec={cooldownRemainingSec}
                onVote={handleIceVote}
                onSubmitReport={handleSubmitIceReport}
                onSubmitMisconduct={handleSubmitIceMisconduct}
              />
            ) : activeTab === 'sync' ? (
              <AppSyncHub
                user={user}
                authReady={authReady}
                syncBusy={syncBusy}
                syncMessage={syncMessage}
                syncError={syncError}
                linkedDevices={linkedDevices}
                localState={persisted}
                onSignIn={handleSignInSync}
                onSignOut={handleSignOutSync}
                onPushLocalToCloud={handlePushLocalToCloud}
                onUnlinkDevice={async (deviceId) => {
                  if (!uid) return;
                  await unlinkDeviceFromCloud(uid, deviceId);
                }}
                onRenameCurrentDevice={async (name) => {
                  if (!uid) return;
                  await registerOrHeartbeatDevice(uid, name);
                  setSyncMessage(`Updated device label to "${name}".`);
                }}
                onExportSyncBundle={handleExportLocalJson}
                onImportSyncBundle={handleImportSyncBundle}
              />
            ) : activeTab === 'lookup' ? (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div>
                    <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white tracking-tight">
                      Live Public Record Discovery Hub
                    </h1>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                      Generate live HTTPS research queries across official state POST portals,
                      CourtListener RECAP federal dockets, MuckRock FOIA archives, Brady/Giglio
                      lists, investigative journalism, Reddit, and YouTube.
                    </p>
                  </div>

                  <div className="w-full sm:w-64">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Target Jurisdiction
                    </label>
                    <select
                      value={focusedStateCode}
                      onChange={(e) => setFocusedStateCode(e.target.value)}
                      className="w-full min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#11192B] px-3 text-sm text-slate-900 dark:text-slate-100"
                    >
                      {STATES_METADATA.slice()
                        .sort((a, b) => a.name.localeCompare(b.name))
                        .map((st) => (
                          <option key={st.code} value={st.code}>
                            {st.name} ({st.code})
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                <PublicRecordLookupPanel
                  stateCode={focusedStateCode}
                  localCount={
                    activeOfficers.filter((o) => o.state === focusedStateCode).length
                  }
                  defaultOpen={true}
                />

                {/* Mobile quick link to Review Queue */}
                <div className="lg:hidden rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192B] p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Community Review Queue ({queuedOfficers.length})
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Review locally queued records or export your offline backup.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('queue')}
                    className="min-h-[40px] rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap cursor-pointer"
                  >
                    Open Queue
                  </button>
                </div>
              </div>
            ) : (
              <ReviewQueueView
                queuedOfficers={queuedOfficers}
                localLedgerCount={persisted.userOfficers.length}
                onApproveToLedger={handleApproveQueued}
                onRemoveQueued={handleRemoveQueued}
                onOpenSubmitBulk={() => openSubmitModal({ tab: 'bulk' })}
                onExportLocalJson={handleExportLocalJson}
              />
            )}
          </main>
        </div>
      </div>

      {/* Submission & Bulk Import Modal */}
      <SubmitRecordModal
        isOpen={submitModalOpen}
        initialMode={submitModalMode}
        officers={activeOfficers}
        cooldownRemainingSec={cooldownRemainingSec}
        onClose={() => setSubmitModalOpen(false)}
        onCreateOfficer={handleCreateOfficer}
        onAppendIncident={handleAppendIncident}
        onAppendLink={handleAppendLink}
        onBulkImport={handleBulkImport}
      />

      {/* Offline Connectivity Banner (only appears when offline) */}
      <OfflineIndicator />
    </div>
  );
}
