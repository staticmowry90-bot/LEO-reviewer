import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { STATES_BY_CODE } from '../data/statesMetadata';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { isValidHttpsUrl, PersistedState } from './storage';
import {
  IceActivityReport,
  IceMisconductRecord,
  IncidentRecord,
  LinkedDevice,
  OfficerDossier,
  SourceLink,
} from '../types';

const DEVICE_ID_LS_KEY = 'leo_reviewer_device_id_v1';

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_LS_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,64}$/.test(existing)) {
      return existing;
    }
    const generated = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(DEVICE_ID_LS_KEY, generated);
    return generated;
  } catch {
    return `dev-${Date.now().toString(36)}`;
  }
}

export function detectDeviceMetadata(): {
  deviceName: string;
  platform: LinkedDevice['platform'];
} {
  if (typeof navigator === 'undefined') {
    return { deviceName: 'Web Browser', platform: 'web' };
  }
  const ua = navigator.userAgent.toLowerCase();
  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true);

  if (isStandalone) {
    if (/iphone|ipad|ipod/.test(ua)) {
      return { deviceName: 'iOS Home Screen App', platform: 'mobile_pwa' };
    }
    if (/android/.test(ua)) {
      return { deviceName: 'Android Installed PWA', platform: 'mobile_pwa' };
    }
    return { deviceName: 'Installed Offline PWA', platform: 'mobile_pwa' };
  }

  if (/iphone|ipad|ipod/.test(ua)) {
    return { deviceName: 'iOS Safari Browser', platform: 'ios' };
  }
  if (/android/.test(ua)) {
    return { deviceName: 'Android Mobile Browser', platform: 'android' };
  }
  return { deviceName: 'Desktop Web Browser', platform: 'web' };
}

function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned.length > 0 ? cleaned : `id-${Date.now()}`;
}

function clampStr(raw: string | undefined, maxLen: number, fallback = ''): string {
  const s = (raw ?? '').trim();
  if (!s) return fallback;
  return s.slice(0, maxLen);
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export async function registerOrHeartbeatDevice(
  uid: string,
  deviceNameOverride?: string
): Promise<void> {
  const deviceId = getOrCreateDeviceId();
  const detected = detectDeviceMetadata();
  const path = `users/${uid}/devices/${deviceId}`;
  const ref = doc(db, 'users', uid, 'devices', deviceId);

  try {
    const snap = await getDoc(ref);
    const finalName = clampStr(deviceNameOverride || detected.deviceName, 120, 'Web Device');
    if (snap.exists()) {
      await updateDoc(ref, {
        deviceName: finalName,
        lastSyncedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        deviceName: finalName,
        platform: detected.platform,
        createdAt: serverTimestamp(),
        lastSyncedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function unlinkDeviceFromCloud(uid: string, deviceId: string): Promise<void> {
  const safeId = sanitizeDocId(deviceId);
  const path = `users/${uid}/devices/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'devices', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncDossierToCloud(uid: string, officer: OfficerDossier): Promise<void> {
  const dossierId = sanitizeDocId(officer.id);
  const path = `users/${uid}/dossiers/${dossierId}`;
  const inc = officer.incidents[0];
  const src = inc?.sources[0];
  if (!inc || !src || !isValidHttpsUrl(src.url)) return;

  const stateCode = officer.state.toUpperCase().slice(0, 2);
  const stMeta = STATES_BY_CODE[stateCode];
  const validZip = /^\d{5}$/.test(officer.zip) ? officer.zip : stMeta?.zipSample || '04101';
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(inc.date)
    ? inc.date
    : new Date().toISOString().slice(0, 10);

  const payload: Record<string, unknown> = {
    ownerId: uid,
    fullName: clampStr(officer.fullName, 140, 'Unknown Officer'),
    badgeNumber: clampStr(officer.badgeNumber, 40, 'UNLISTED'),
    department: clampStr(officer.department, 180, 'Law Enforcement Agency'),
    city: clampStr(officer.city, 100, stMeta?.majorCity || 'Unknown'),
    state: stateCode,
    zip: validZip,
    lat: Number.isFinite(officer.lat) ? officer.lat : stMeta?.lat ?? 39.8,
    lng: Number.isFinite(officer.lng) ? officer.lng : stMeta?.lng ?? -98.5,
    employmentStatus: officer.employmentStatus,
    destination: officer.destination === 'community_queue' ? 'community_queue' : 'local_ledger',
    incidentDate: validDate,
    incidentCategory: inc.category,
    incidentTitle: clampStr(inc.title, 220, 'Public Record Entry'),
    incidentSummary: clampStr(
      inc.summary,
      2000,
      'Public record entry synced from local ledger.'
    ),
    caseStatus: inc.caseStatus,
    verificationTier: inc.verificationTier,
    sourceTitle: clampStr(src.title, 220, 'Cited Source'),
    sourceUrl: src.url.trim().slice(0, 1000),
    sourceOrigin: src.origin,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (inc.docketNumber) {
    payload.docketNumber = clampStr(inc.docketNumber, 80);
  }
  if (inc.dvChargeDetail) {
    payload.dvChargeDetail = clampStr(inc.dvChargeDetail, 200);
  }
  if (typeof inc.lautenbergFlag === 'boolean') {
    payload.lautenbergFlag = inc.lautenbergFlag;
  }

  try {
    await setDoc(doc(db, 'users', uid, 'dossiers', dossierId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function promoteDossierInCloud(uid: string, officerId: string): Promise<void> {
  const dossierId = sanitizeDocId(officerId);
  const path = `users/${uid}/dossiers/${dossierId}`;
  try {
    const ref = doc(db, 'users', uid, 'dossiers', dossierId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    if (snap.data().destination === 'community_queue') {
      await updateDoc(ref, {
        destination: 'local_ledger',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDossierFromCloud(uid: string, officerId: string): Promise<void> {
  const dossierId = sanitizeDocId(officerId);
  const path = `users/${uid}/dossiers/${dossierId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'dossiers', dossierId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncIncidentToCloud(
  uid: string,
  officerId: string,
  incident: IncidentRecord
): Promise<void> {
  const incidentDocId = sanitizeDocId(incident.id);
  const path = `users/${uid}/appendedIncidents/${incidentDocId}`;
  const src = incident.sources[0];
  if (!src || !isValidHttpsUrl(src.url)) return;

  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(incident.date)
    ? incident.date
    : new Date().toISOString().slice(0, 10);

  const payload: Record<string, unknown> = {
    ownerId: uid,
    officerId: sanitizeDocId(officerId),
    date: validDate,
    category: incident.category,
    title: clampStr(incident.title, 220, 'Logged Incident'),
    summary: clampStr(incident.summary, 2000, 'Public record incident entry.'),
    caseStatus: incident.caseStatus,
    verificationTier: incident.verificationTier,
    sourceTitle: clampStr(src.title, 220, 'Cited Source'),
    sourceUrl: src.url.trim().slice(0, 1000),
    sourceOrigin: src.origin,
    createdAt: serverTimestamp(),
  };

  if (incident.docketNumber) {
    payload.docketNumber = clampStr(incident.docketNumber, 80);
  }
  if (incident.dvChargeDetail) {
    payload.dvChargeDetail = clampStr(incident.dvChargeDetail, 200);
  }
  if (typeof incident.lautenbergFlag === 'boolean') {
    payload.lautenbergFlag = incident.lautenbergFlag;
  }

  try {
    await setDoc(doc(db, 'users', uid, 'appendedIncidents', incidentDocId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncSourceLinkToCloud(
  uid: string,
  officerId: string,
  incidentId: string,
  link: SourceLink
): Promise<void> {
  if (!isValidHttpsUrl(link.url)) return;
  const linkDocId = sanitizeDocId(link.id);
  const path = `users/${uid}/appendedLinks/${linkDocId}`;
  const validDate =
    link.datePublished && /^\d{4}-\d{2}-\d{2}$/.test(link.datePublished)
      ? link.datePublished
      : new Date().toISOString().slice(0, 10);

  try {
    await setDoc(doc(db, 'users', uid, 'appendedLinks', linkDocId), {
      ownerId: uid,
      officerId: sanitizeDocId(officerId),
      incidentId: sanitizeDocId(incidentId),
      title: clampStr(link.title, 220, 'Submitted Citation Link'),
      url: link.url.trim().slice(0, 1000),
      origin: link.origin,
      datePublished: validDate,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncIceReportToCloud(
  uid: string,
  report: IceActivityReport
): Promise<void> {
  const reportId = sanitizeDocId(report.id);
  const path = `users/${uid}/iceReports/${reportId}`;
  const stateCode = report.state.toUpperCase().slice(0, 2);
  const stMeta = STATES_BY_CODE[stateCode];
  const validZip = /^\d{5}$/.test(report.zip) ? report.zip : stMeta?.zipSample || '04101';

  const payload: Record<string, unknown> = {
    ownerId: uid,
    type: report.type,
    city: clampStr(report.city, 100, 'Unknown'),
    state: stateCode,
    zip: validZip,
    lat: Number.isFinite(report.lat) ? report.lat : stMeta?.lat ?? 39.8,
    lng: Number.isFinite(report.lng) ? report.lng : stMeta?.lng ?? -98.5,
    summary: clampStr(report.summary, 1500, 'Community ICE activity report.'),
    createdAt: serverTimestamp(),
  };

  if (report.sourceUrl && isValidHttpsUrl(report.sourceUrl)) {
    payload.sourceUrl = report.sourceUrl.trim().slice(0, 1000);
  }

  try {
    await setDoc(doc(db, 'users', uid, 'iceReports', reportId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncIceMisconductToCloud(
  uid: string,
  record: IceMisconductRecord
): Promise<void> {
  const recordId = sanitizeDocId(record.id);
  const path = `users/${uid}/iceMisconduct/${recordId}`;
  const src = record.sources[0];
  if (!src || !isValidHttpsUrl(src.url)) return;

  const stateCode = record.state.toUpperCase().slice(0, 2);
  const stMeta = STATES_BY_CODE[stateCode];
  const validZip = /^\d{5}$/.test(record.zip) ? record.zip : stMeta?.zipSample || '04101';
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(record.date)
    ? record.date
    : new Date().toISOString().slice(0, 10);

  const payload: Record<string, unknown> = {
    ownerId: uid,
    title: clampStr(record.title, 220, 'ICE Misconduct Report'),
    division: record.division,
    facilityOrUnit: clampStr(record.facilityOrUnit, 180, 'ICE Field Office'),
    city: clampStr(record.city, 100, stMeta?.majorCity || 'Unknown'),
    state: stateCode,
    zip: validZip,
    lat: Number.isFinite(record.lat) ? record.lat : stMeta?.lat ?? 39.8,
    lng: Number.isFinite(record.lng) ? record.lng : stMeta?.lng ?? -98.5,
    date: validDate,
    category: record.category,
    verificationTier: record.verificationTier,
    caseStatus: record.caseStatus,
    summary: clampStr(
      record.summary,
      2000,
      'Public record ICE misconduct or news report synced from local ledger.'
    ),
    sourceTitle: clampStr(src.title, 220, 'Cited Public Record / News Report'),
    sourceUrl: src.url.trim().slice(0, 1000),
    sourceOrigin: src.origin,
    createdAt: serverTimestamp(),
  };

  if (record.docketOrReportNumber) {
    payload.docketOrReportNumber = clampStr(record.docketOrReportNumber, 80);
  }

  try {
    await setDoc(doc(db, 'users', uid, 'iceMisconduct', recordId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncIceVoteToCloud(
  uid: string,
  reportId: string,
  vote: 'corroborate' | 'dispute' | null
): Promise<void> {
  const safeId = sanitizeDocId(reportId);
  const path = `users/${uid}/iceVotes/${safeId}`;
  const ref = doc(db, 'users', uid, 'iceVotes', safeId);

  try {
    if (!vote) {
      await deleteDoc(ref);
      return;
    }
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        vote,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        reportId: safeId,
        vote,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function pushLocalLedgerToCloud(
  uid: string,
  localState: PersistedState
): Promise<number> {
  let syncedCount = 0;

  for (const officer of localState.userOfficers.slice(0, 50)) {
    const id = sanitizeDocId(officer.id);
    const snap = await getDoc(doc(db, 'users', uid, 'dossiers', id));
    if (!snap.exists()) {
      await syncDossierToCloud(uid, officer);
      syncedCount++;
    }
  }

  for (const [officerId, incidents] of Object.entries(localState.appendedIncidents)) {
    for (const inc of incidents.slice(0, 30)) {
      const id = sanitizeDocId(inc.id);
      const snap = await getDoc(doc(db, 'users', uid, 'appendedIncidents', id));
      if (!snap.exists()) {
        await syncIncidentToCloud(uid, officerId, inc);
        syncedCount++;
      }
    }
  }

  for (const [key, links] of Object.entries(localState.appendedLinks)) {
    const [officerId, incidentId] = key.split(':');
    if (!officerId || !incidentId) continue;
    for (const link of links.slice(0, 30)) {
      const id = sanitizeDocId(link.id);
      const snap = await getDoc(doc(db, 'users', uid, 'appendedLinks', id));
      if (!snap.exists()) {
        await syncSourceLinkToCloud(uid, officerId, incidentId, link);
        syncedCount++;
      }
    }
  }

  for (const report of localState.userIceReports.slice(0, 30)) {
    const id = sanitizeDocId(report.id);
    const snap = await getDoc(doc(db, 'users', uid, 'iceReports', id));
    if (!snap.exists()) {
      await syncIceReportToCloud(uid, report);
      syncedCount++;
    }
  }

  for (const record of (localState.userIceMisconduct ?? []).slice(0, 30)) {
    const id = sanitizeDocId(record.id);
    const snap = await getDoc(doc(db, 'users', uid, 'iceMisconduct', id));
    if (!snap.exists()) {
      await syncIceMisconductToCloud(uid, record);
      syncedCount++;
    }
  }

  for (const [reportId, vote] of Object.entries(localState.iceVotes)) {
    await syncIceVoteToCloud(uid, reportId, vote);
  }

  await registerOrHeartbeatDevice(uid);
  return syncedCount;
}

export interface CloudSyncCallbacks {
  onDevices: (devices: LinkedDevice[]) => void;
  onDossiers: (dossiers: OfficerDossier[]) => void;
  onIncidents: (incidentsByOfficer: Record<string, IncidentRecord[]>) => void;
  onLinks: (linksByKey: Record<string, SourceLink[]>) => void;
  onIceReports: (reports: IceActivityReport[]) => void;
  onIceMisconduct: (records: IceMisconductRecord[]) => void;
  onIceVotes: (votes: Record<string, 'corroborate' | 'dispute'>) => void;
}

export function subscribeToUserSyncWorkspace(
  uid: string,
  callbacks: CloudSyncCallbacks
): () => void {
  const unsubs: Array<() => void> = [];

  // 1. Linked Devices
  const devPath = `users/${uid}/devices`;
  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'devices'), where('ownerId', '==', uid), limit(25)),
      (snap) => {
        const list: LinkedDevice[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            deviceName: String(data.deviceName || 'Device'),
            platform: (data.platform || 'web') as LinkedDevice['platform'],
            lastSyncedAt: timestampToIso(data.lastSyncedAt),
          };
        });
        callbacks.onDevices(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, devPath)
    )
  );

  // 2. Synced Officer Dossiers
  const dosPath = `users/${uid}/dossiers`;
  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'dossiers'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        const list: OfficerDossier[] = snap.docs.map((d) => {
          const data = d.data();
          const stateCode = String(data.state || 'ME');
          const dateStr = String(data.incidentDate || new Date().toISOString().slice(0, 10));
          return {
            id: d.id,
            fullName: String(data.fullName || ''),
            badgeNumber: String(data.badgeNumber || 'UNLISTED'),
            department: String(data.department || ''),
            city: String(data.city || ''),
            state: stateCode,
            zip: String(data.zip || '04101'),
            lat: Number(data.lat ?? 43.65),
            lng: Number(data.lng ?? -70.25),
            employmentStatus: data.employmentStatus,
            postAgency: STATES_BY_CODE[stateCode]?.postAgencyName,
            destination: data.destination === 'community_queue' ? 'community_queue' : 'local_ledger',
            isUserSubmitted: true,
            submittedAt: timestampToIso(data.createdAt),
            incidents: [
              {
                id: `${d.id}-inc-1`,
                date: dateStr,
                year: parseInt(dateStr.slice(0, 4), 10) || new Date().getFullYear(),
                category: data.incidentCategory,
                title: String(data.incidentTitle || ''),
                summary: String(data.incidentSummary || ''),
                docketNumber: data.docketNumber ? String(data.docketNumber) : undefined,
                caseStatus: data.caseStatus,
                verificationTier: data.verificationTier,
                dvChargeDetail: data.dvChargeDetail ? String(data.dvChargeDetail) : undefined,
                lautenbergFlag:
                  typeof data.lautenbergFlag === 'boolean' ? data.lautenbergFlag : undefined,
                isUserSubmitted: true,
                sources: [
                  {
                    id: `${d.id}-src-1`,
                    title: String(data.sourceTitle || 'Cited Public Record'),
                    url: String(data.sourceUrl || ''),
                    origin: data.sourceOrigin,
                    datePublished: dateStr,
                    isUserSubmitted: true,
                  },
                ],
              },
            ],
          };
        });
        callbacks.onDossiers(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, dosPath)
    )
  );

  // 3. Appended Incidents
  const incPath = `users/${uid}/appendedIncidents`;
  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'users', uid, 'appendedIncidents'),
        where('ownerId', '==', uid),
        limit(100)
      ),
      (snap) => {
        const map: Record<string, IncidentRecord[]> = {};
        for (const d of snap.docs) {
          const data = d.data();
          const officerId = String(data.officerId || '');
          if (!officerId) continue;
          const dateStr = String(data.date || new Date().toISOString().slice(0, 10));
          const record: IncidentRecord = {
            id: d.id,
            date: dateStr,
            year: parseInt(dateStr.slice(0, 4), 10) || new Date().getFullYear(),
            category: data.category,
            title: String(data.title || ''),
            summary: String(data.summary || ''),
            docketNumber: data.docketNumber ? String(data.docketNumber) : undefined,
            caseStatus: data.caseStatus,
            verificationTier: data.verificationTier,
            dvChargeDetail: data.dvChargeDetail ? String(data.dvChargeDetail) : undefined,
            lautenbergFlag:
              typeof data.lautenbergFlag === 'boolean' ? data.lautenbergFlag : undefined,
            isUserSubmitted: true,
            sources: [
              {
                id: `${d.id}-src-1`,
                title: String(data.sourceTitle || 'Cited Public Record'),
                url: String(data.sourceUrl || ''),
                origin: data.sourceOrigin,
                datePublished: dateStr,
                isUserSubmitted: true,
              },
            ],
          };
          map[officerId] = [...(map[officerId] ?? []), record];
        }
        callbacks.onIncidents(map);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, incPath)
    )
  );

  // 4. Appended Links
  const linkPath = `users/${uid}/appendedLinks`;
  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'appendedLinks'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        const map: Record<string, SourceLink[]> = {};
        for (const d of snap.docs) {
          const data = d.data();
          const key = `${String(data.officerId || '')}:${String(data.incidentId || '')}`;
          const link: SourceLink = {
            id: d.id,
            title: String(data.title || ''),
            url: String(data.url || ''),
            origin: data.origin,
            datePublished: String(data.datePublished || ''),
            isUserSubmitted: true,
          };
          map[key] = [...(map[key] ?? []), link];
        }
        callbacks.onLinks(map);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, linkPath)
    )
  );

  // 5. ICE Activity Reports
  const icePath = `users/${uid}/iceReports`;
  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'iceReports'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        const list: IceActivityReport[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            type: data.type,
            city: String(data.city || ''),
            state: String(data.state || 'ME'),
            zip: String(data.zip || '04101'),
            lat: Number(data.lat ?? 43.65),
            lng: Number(data.lng ?? -70.25),
            timestamp: timestampToIso(data.createdAt),
            summary: String(data.summary || ''),
            sourceUrl: data.sourceUrl ? String(data.sourceUrl) : undefined,
            corroborations: 1,
            disputes: 0,
            isUserSubmitted: true,
          };
        });
        callbacks.onIceReports(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, icePath)
    )
  );

  // 6. ICE Votes
  const votePath = `users/${uid}/iceVotes`;
  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'iceVotes'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        const map: Record<string, 'corroborate' | 'dispute'> = {};
        for (const d of snap.docs) {
          const data = d.data();
          if (data.vote === 'corroborate' || data.vote === 'dispute') {
            map[d.id] = data.vote;
          }
        }
        callbacks.onIceVotes(map);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, votePath)
    )
  );

  // 7. ICE Misconduct & Investigative News Reports
  const misPath = `users/${uid}/iceMisconduct`;
  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'users', uid, 'iceMisconduct'),
        where('ownerId', '==', uid),
        limit(100)
      ),
      (snap) => {
        const list: IceMisconductRecord[] = snap.docs.map((d) => {
          const data = d.data();
          const dateStr = String(data.date || new Date().toISOString().slice(0, 10));
          return {
            id: d.id,
            title: String(data.title || 'ICE Misconduct Report'),
            division: data.division,
            facilityOrUnit: String(data.facilityOrUnit || 'ICE Field Office'),
            city: String(data.city || ''),
            state: String(data.state || 'ME'),
            zip: String(data.zip || '04101'),
            lat: Number(data.lat ?? 43.65),
            lng: Number(data.lng ?? -70.25),
            date: dateStr,
            year: parseInt(dateStr.slice(0, 4), 10) || new Date().getFullYear(),
            category: data.category,
            verificationTier: data.verificationTier,
            caseStatus: data.caseStatus,
            docketOrReportNumber: data.docketOrReportNumber
              ? String(data.docketOrReportNumber)
              : undefined,
            summary: String(data.summary || ''),
            isUserSubmitted: true,
            submittedAt: timestampToIso(data.createdAt),
            sources: [
              {
                id: `${d.id}-src-1`,
                title: String(data.sourceTitle || 'Cited Public Record / News Report'),
                url: String(data.sourceUrl || ''),
                origin: data.sourceOrigin,
                datePublished: dateStr,
                isUserSubmitted: true,
              },
            ],
          };
        });
        callbacks.onIceMisconduct(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, misPath)
    )
  );

  return () => {
    for (const unsub of unsubs) {
      unsub();
    }
  };
}
