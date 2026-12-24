import React, { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import QRCode from 'qrcode';
import {
  Check,
  Cloud,
  CloudOff,
  Copy,
  Download,
  Laptop,
  LogOut,
  RefreshCw,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { firebaseConfig } from '../firebase';
import { getOrCreateDeviceId } from '../lib/cloudSync';
import { PersistedState } from '../lib/storage';
import { LinkedDevice } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface AppSyncHubProps {
  user: User | null;
  authReady: boolean;
  syncBusy: boolean;
  syncMessage: string | null;
  syncError: string | null;
  linkedDevices: LinkedDevice[];
  localState: PersistedState;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onPushLocalToCloud: () => Promise<void>;
  onUnlinkDevice: (deviceId: string) => Promise<void>;
  onRenameCurrentDevice: (name: string) => Promise<void>;
  onExportSyncBundle: () => void;
  onImportSyncBundle: (rawJson: string) => { added: number; error?: string };
}

export const AppSyncHub: React.FC<AppSyncHubProps> = ({
  user,
  authReady,
  syncBusy,
  syncMessage,
  syncError,
  linkedDevices,
  localState,
  onSignIn,
  onSignOut,
  onPushLocalToCloud,
  onUnlinkDevice,
  onRenameCurrentDevice,
  onExportSyncBundle,
  onImportSyncBundle,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<'link' | 'config' | 'prompt' | null>(null);
  const [deviceLabelInput, setDeviceLabelInput] = useState('');
  const [bundleStatus, setBundleStatus] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentDeviceId = getOrCreateDeviceId();
  const appUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?tab=sync`
      : 'https://leoreviewer.app/?tab=sync';

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(appUrl, {
      width: 220,
      margin: 2,
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        // Non-fatal fallback
      });
    return () => {
      active = false;
    };
  }, [appUrl]);

  const copyText = async (text: string, key: 'link' | 'config' | 'prompt') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard fallback ignored if restricted
    }
  };

  const companionSyncManifest = JSON.stringify(
    {
      appName: 'L.E.O reviewer',
      projectId: firebaseConfig.projectId,
      firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
      collections: [
        'users/{uid}/devices/{deviceId}',
        'users/{uid}/dossiers/{dossierId}',
        'users/{uid}/appendedIncidents/{incidentDocId}',
        'users/{uid}/appendedLinks/{linkDocId}',
        'users/{uid}/iceReports/{reportId}',
        'users/{uid}/iceVotes/{reportId}',
        'users/{uid}/iceMisconduct/{recordId}',
      ],
      webSyncUrl: appUrl,
    },
    null,
    2
  );

  const companionCarryOverPrompt = `Update the L.E.O reviewer mobile app to match and synchronize with the web app:

1. Firebase Cloud Sync & Device Linking (keep zero-login offline browsing + local persistence intact):
- Connect to Firebase project "${firebaseConfig.projectId}" and Firestore database "${firebaseConfig.firestoreDatabaseId}" with Google Sign-In.
- Sync user-owned subcollections under /users/{uid}/: devices, dossiers, appendedIncidents, appendedLinks, iceReports, iceVotes, and iceMisconduct (always query with where('ownerId', '==', uid) and limit(100), enforcing serverTimestamp() and https:// source URLs).
- Add a Link & Sync screen showing linked devices (rename/unlink), Sync Now button, QR pairing link, and zero-account JSON bundle export/import-merge.

2. Expanded L.E.O. Domestic Violence Tracking:
- Add dvChargeDetail (specific DV charge / PFA / restraining order) and lautenbergFlag (boolean for 18 U.S.C. § 922(g)(9) federal firearm prohibition) to incident records, officer cards, dossier views, and submission forms.
- Add a quick "Domestic Violence Reports" filter toggle in the officer directory and an "officer domestic violence" preset in Live Public Record Lookup.

3. ICE Misconduct, News Reports & Federal Oversight Tracking:
- Expand the ICE tab with 3 sub-views: (a) Misconduct & News Dossiers, (b) Live Activity Map (Raids/Checkpoints/Sightings/Transport with Corroborate/Dispute), and (c) DHS OIG & News Lookup.
- Track structured IceMisconductRecord entries with division (ICE ERO, ICE HSI, DHS / Detention Contractor, ICE OPLA / Joint Task Force), facilityOrUnit, 5 misconduct categories (Detention Abuse & Medical Neglect, Excessive Force & Warrantless Raids, Wrongful Detention of U.S. Citizens / Legal Residents, Agent Criminal Charges/Bribery/Abuse, DHS OIG / CRCL Audits & Investigative News), 4-tier verification badges (with mandatory "LEGAL NOTICE: PRESUMED INNOCENT PENDING TRIAL" on Tier 3), docketOrReportNumber, multi-origin HTTPS citations, and an inline submission form synced to /users/{uid}/iceMisconduct/{recordId}.`;

  const localItemCount =
    localState.userOfficers.length +
    Object.values(localState.appendedIncidents).reduce((a, b) => a + b.length, 0) +
    Object.values(localState.appendedLinks).reduce((a, b) => a + b.length, 0) +
    localState.userIceReports.length +
    (localState.userIceMisconduct?.length ?? 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white tracking-tight">
          Link & Synchronize With Mobile App
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
          Keep your submitted officer dossiers, domestic violence reports, source citations, ICE
          reports, and corroboration votes synchronized across your phone and desktop in real time,
          while retaining full offline IndexedDB support.
        </p>
      </div>

      {syncMessage && (
        <div
          role="status"
          className="rounded-md border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-4 py-3 text-xs font-medium text-emerald-950 dark:text-emerald-200"
        >
          {syncMessage}
        </div>
      )}

      {syncError && (
        <div
          role="alert"
          className="rounded-md border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-xs font-medium text-red-900 dark:text-red-200"
        >
          {syncError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Real-Time Cloud Sync Account Card */}
        <section className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192B] p-6 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {user ? (
                  <Cloud className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                ) : (
                  <CloudOff className="w-5 h-5 text-slate-500 dark:text-slate-400 shrink-0" />
                )}
                <div>
                  <h2 className="text-base font-semibold text-slate-950 dark:text-white">
                    Real-Time Cloud Synchronization
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {user
                      ? `Connected as ${user.email || user.displayName} · Live Firestore Sync Active`
                      : 'Currently operating in Local Offline Mode (IndexedDB only).'}
                  </p>
                </div>
              </div>
              <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300 tabular-nums shrink-0">
                {localItemCount} local {localItemCount === 1 ? 'record' : 'records'}
              </span>
            </div>

            {!authReady ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Checking sync session…</p>
            ) : !user ? (
              <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-3">
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  Browsing the 50-state archive never requires an account. Sign in with Google on
                  both your mobile device and desktop browser to automatically merge and sync your
                  personal ledger, review queue, and ICE reports in real time.
                </p>
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={syncBusy}
                  className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-md bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Cloud className="w-4 h-4" />
                  <span>{syncBusy ? 'Connecting…' : 'Sign in with Google to Enable Sync'}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs space-y-0.5">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      Workspace Database Connected
                    </div>
                    <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      Project: {firebaseConfig.projectId}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onPushLocalToCloud}
                      disabled={syncBusy}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-md bg-slate-900 dark:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
                      <span>Sync Now</span>
                    </button>
                    <button
                      type="button"
                      onClick={onSignOut}
                      disabled={syncBusy}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Disconnect</span>
                    </button>
                  </div>
                </div>

                {/* Linked Devices List */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Linked Devices ({linkedDevices.length})
                    </h3>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (deviceLabelInput.trim()) {
                          onRenameCurrentDevice(deviceLabelInput.trim());
                          setDeviceLabelInput('');
                        }
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        value={deviceLabelInput}
                        onChange={(e) => setDeviceLabelInput(e.target.value)}
                        placeholder="Label this device…"
                        className="min-h-[32px] w-36 sm:w-44 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-2.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                      />
                      <button
                        type="submit"
                        className="min-h-[32px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Save
                      </button>
                    </form>
                  </div>

                  {linkedDevices.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Registering this device in your cloud sync ledger…
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-200 dark:divide-slate-800 rounded-md border border-slate-200 dark:border-slate-800">
                      {linkedDevices.map((dev) => {
                        const isCurrent = dev.id === currentDeviceId;
                        const isMobile = dev.platform !== 'web';
                        return (
                          <li
                            key={dev.id}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {isMobile ? (
                                <Smartphone className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0" />
                              ) : (
                                <Laptop className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0" />
                              )}
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {dev.deviceName}{' '}
                                  {isCurrent && (
                                    <span className="font-mono text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                      (This device)
                                    </span>
                                  )}
                                </div>
                                <div className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                                  {dev.platform} · Last synced{' '}
                                  {new Date(dev.lastSyncedAt).toLocaleString()}
                                </div>
                              </div>
                            </div>

                            {!isCurrent && (
                              <button
                                type="button"
                                onClick={() => onUnlinkDevice(dev.id)}
                                className="min-h-[32px] inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-800 dark:hover:text-red-300 hover:border-red-200 dark:hover:border-red-800 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Unlink</span>
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Portable Offline Sync Bundle Transfer */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Offline Device-to-Device File Sync (Zero Account)
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Export a portable JSON sync bundle from your mobile or desktop app and merge it on any
              other device without signing in.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onExportSyncBundle}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Sync Bundle (.json)</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import & Merge Bundle</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') {
                      const res = onImportSyncBundle(reader.result);
                      setBundleStatus(
                        res.error
                          ? res.error
                          : `Merged ${res.added} new records into your local ledger.`
                      );
                    }
                  };
                  reader.readAsText(file);
                  e.target.value = '';
                }}
              />
            </div>
            {bundleStatus && (
              <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                {bundleStatus}
              </p>
            )}
          </div>
        </section>

        {/* Right: Scan QR Code to Open & Link Mobile App */}
        <section className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192B] p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Smartphone className="w-5 h-5 text-slate-800 dark:text-slate-200 shrink-0" />
              <div>
                <h2 className="text-base font-semibold text-slate-950 dark:text-white">
                  Pair Mobile Device via QR Code
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Scan with your phone camera to open, install as a home-screen app, and sync.
                </p>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-5">
              {qrDataUrl ? (
                <div className="rounded-sm border border-slate-200 dark:border-slate-700 bg-white p-2">
                  <img
                    src={qrDataUrl}
                    alt="QR code to open and synchronize L.E.O reviewer on mobile"
                    width={188}
                    height={188}
                    className="block"
                  />
                </div>
              ) : (
                <div className="w-[188px] h-[188px] flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                  Generating QR…
                </div>
              )}
              <p className="mt-3 text-[11px] font-mono text-slate-600 dark:text-slate-400 text-center break-all max-w-full">
                {appUrl}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => copyText(appUrl, 'link')}
                className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                {copiedKey === 'link' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    <span>Link Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Mobile Link</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => copyText(companionSyncManifest, 'config')}
                className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                {copiedKey === 'config' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    <span>Schema Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Sync Schema</span>
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={() => copyText(companionCarryOverPrompt, 'prompt')}
              className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-md bg-slate-900 dark:bg-slate-100 px-3 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white whitespace-nowrap cursor-pointer"
            >
              {copiedKey === 'prompt' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-700" />
                  <span>Mobile App Carry-Over Prompt Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Mobile App Carry-Over Prompt</span>
                </>
              )}
            </button>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Install on This Device
            </div>
            <PWAInstallButton />
          </div>
        </section>
      </div>
    </div>
  );
};
