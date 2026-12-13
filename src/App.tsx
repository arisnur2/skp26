import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  Cloud,
  Download,
  Plus,
  Printer,
  Save,
  Search,
  Upload,
} from 'lucide-react';
import { AddIndicatorModal } from './components/AddIndicatorModal';
import { AdminAccountModal } from './components/AdminAccountModal';
import { AllDataReportView } from './components/AllDataReportView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { EvidenceModal } from './components/EvidenceModal';
import { FormulaGuideView } from './components/FormulaGuideView';
import { IndicatorDataGrid } from './components/IndicatorDataGrid';
import { IndicatorDrawer } from './components/IndicatorDrawer';
import { LoginView } from './components/LoginView';
import { MonthlyFocusEntry } from './components/MonthlyFocusEntry';
import { MonthlyRecapView } from './components/MonthlyRecapView';
import { SummaryDashboard } from './components/SummaryDashboard';
import { ActiveTab, TopBar } from './components/TopBar';
import { createKebonagung2026Sections } from './data/pkpKebonagung2026';
import { auth, googleProvider } from './lib/firebase';
import {
  deleteEvidenceBlob,
  deleteEvidenceFromServer,
  downloadEvidenceItem,
  printEvidenceItem,
  saveEvidenceBlob,
  uploadEvidenceToServer,
} from './services/evidenceStorage';
import {
  createEvidenceMetadata,
  createWorkspaceWithSections,
  deleteEvidenceMetadata,
  ensureUserProfile,
  loadUserWorkspaces,
  loadWorkspaceEvidences,
  loadWorkspaceSections,
  saveAllSectionsBatch,
  saveSectionToFirestore,
  updateWorkspaceMeta,
} from './services/pkpFirestore';
import {
  AppAuthSession,
  MONTH_KEYS,
  MonthKey,
  PerformanceStatus,
  PkpEvidence,
  PkpIndicator,
  PkpSection,
} from './types/pkp';
import { computeIndicator, computeSectionSummary, formatIdNumber } from './utils/pkpCalculations';
import { applyImportedCsvToSections, exportSectionsToCsv } from './utils/pkpCsv';

const LOCAL_STORAGE_KEY = 'pkp_2026_kebonagung_draft_v1';
const LOCAL_EVIDENCE_KEY = 'pkp_2026_kebonagung_evidences_v1';

const ADMIN_EMAIL = 'arisnurhidayanto@gmail.com';

interface LocalDraftPayload {
  facilityName: string;
  clusterName: string;
  year: number;
  sections: PkpSection[];
}

function loadInitialEvidences(): PkpEvidence[] {
  try {
    const raw = localStorage.getItem(LOCAL_EVIDENCE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PkpEvidence[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore parse errors
  }
  return [];
}

function loadInitialLocalDraft(): LocalDraftPayload {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalDraftPayload;
      if (Array.isArray(parsed.sections) && parsed.sections.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Fallback to clean Kebonagung 2026 baseline
  }
  return {
    facilityName: 'Puskesmas Kebonagung',
    clusterName: 'Klaster Pelayanan Manajemen',
    year: 2026,
    sections: createKebonagung2026Sections(),
  };
}

function PkpWorkspaceApp() {
  const initialDraft = useMemo(() => loadInitialLocalDraft(), []);
  const [facilityName, setFacilityName] = useState(initialDraft.facilityName);
  const [clusterName] = useState(initialDraft.clusterName);
  const [year, setYear] = useState(initialDraft.year);
  const [sections, setSections] = useState<PkpSection[]>(initialDraft.sections);

  const [activeTab, setActiveTab] = useState<ActiveTab>('ringkasan');
  const [selectedSectionId, setSelectedSectionId] = useState<string>('all');
  const [inputMode, setInputMode] = useState<'matrix' | 'monthly'>('matrix');
  const [focusMonth, setFocusMonth] = useState<MonthKey>('des');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PerformanceStatus>('all');

  const [drawerTarget, setDrawerTarget] = useState<{
    sectionId: string;
    indicator: PkpIndicator;
  } | null>(null);
  const [evidenceTarget, setEvidenceTarget] = useState<{
    sectionId: string;
    indicator: PkpIndicator;
    month: MonthKey;
    mode: 'upload' | 'view';
  } | null>(null);
  const [evidences, setEvidences] = useState<PkpEvidence[]>(() => loadInitialEvidences());
  const [showAddModal, setShowAddModal] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);

  // In-memory custom auth session token for staff & standalone admin (never stored in web storage)
  const [authSession, setAuthSession] = useState<AppAuthSession | null>(null);
  const [serverSyncState, setServerSyncState] = useState<'idle' | 'loading' | 'saving' | 'saved'>('idle');
  const serverHydratedRef = useRef(false);

  // Auth & Firestore sync states
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudWorkspaceId, setCloudWorkspaceId] = useState<string | null>(null);
  const [needsCloudInit, setNeedsCloudInit] = useState(false);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [syncState, setSyncState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const isAdmin = Boolean(
    authSession?.role === 'admin' ||
      (user && user.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL),
  );

  const dirtySectionsRef = useRef<Set<string>>(new Set());
  const sectionsRef = useRef<PkpSection[]>(sections);
  sectionsRef.current = sections;
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const evidencesByKey = useMemo(() => {
    const map: Record<string, PkpEvidence[]> = {};
    for (const ev of evidences) {
      const k = `${ev.indicatorId}__${ev.month}`;
      if (!map[k]) map[k] = [];
      map[k].push(ev);
    }
    return map;
  }, [evidences]);

  const showToast = useCallback((msg: string) => {
    setFeedbackMsg(msg);
    window.setTimeout(() => {
      setFeedbackMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  // Persist local draft & evidence metadata backup
  useEffect(() => {
    try {
      const payload: LocalDraftPayload = {
        facilityName,
        clusterName,
        year,
        sections,
      };
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [facilityName, clusterName, year, sections]);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_EVIDENCE_KEY, JSON.stringify(evidences));
    } catch {
      // Ignore storage quota errors
    }
  }, [evidences]);

  // Auth subscription & Firestore workspace loading
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);

      if (!currentUser) {
        setCloudWorkspaceId(null);
        setNeedsCloudInit(false);
        setSyncState('idle');
        return;
      }

      setCloudLoading(true);
      try {
        await ensureUserProfile(currentUser);
        const workspaces = await loadUserWorkspaces(currentUser.uid);
        if (workspaces.length > 0) {
          const ws = workspaces[0];
          const [cloudSections, cloudEvidences] = await Promise.all([
            loadWorkspaceSections(ws.id, currentUser.uid),
            loadWorkspaceEvidences(ws.id, currentUser.uid),
          ]);
          if (cloudSections.length > 0) {
            setFacilityName(ws.facilityName);
            setYear(ws.year);
            setSections(cloudSections);
          }
          if (cloudEvidences.length > 0) {
            setEvidences(cloudEvidences);
          }
          setCloudWorkspaceId(ws.id);
          setNeedsCloudInit(false);
          setSyncState('saved');
        } else {
          setCloudWorkspaceId(null);
          setNeedsCloudInit(true);
        }
      } catch (err) {
        console.error(err);
        setSyncState('error');
        showToast('Gagal memuat data cloud. Mode lokal tetap aktif.');
      } finally {
        setCloudLoading(false);
      }
    });

    return unsubscribe;
  }, [showToast]);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Berhasil masuk melalui Google.');
    } catch (err) {
      console.error(err);
      showToast('Login Google dibatalkan atau gagal.');
      throw err;
    }
  };

  const handleSignOut = async () => {
    try {
      setAuthSession(null);
      serverHydratedRef.current = false;
      setServerSyncState('idle');
      setShowAccountModal(false);
      if (user) {
        await signOut(auth);
      }
      showToast('Berhasil keluar dari sesi.');
    } catch (err) {
      console.error(err);
    }
  };

  const handleInitializeCloudWorkspace = async () => {
    if (!user) return;
    setCloudLoading(true);
    try {
      const wsId = `ws_${user.uid.slice(0, 16)}_${year}`;
      const preparedSections = sections.map((sec) => ({
        ...sec,
        workspaceId: wsId,
        ownerId: user.uid,
      }));
      await createWorkspaceWithSections(
        user.uid,
        wsId,
        facilityName,
        clusterName,
        year,
        preparedSections,
      );
      setSections(preparedSections);
      setCloudWorkspaceId(wsId);
      setNeedsCloudInit(false);
      setSyncState('saved');
      showToast('Lembar kerja PKP 2026 berhasil disimpan ke Cloud.');
    } catch (err) {
      console.error(err);
      setSyncState('error');
      showToast('Gagal menginisialisasi penyimpanan Cloud.');
    } finally {
      setCloudLoading(false);
    }
  };

  const flushDirtySections = useCallback(async () => {
    if (!user || !cloudWorkspaceId || dirtySectionsRef.current.size === 0) return;
    const ids = Array.from(dirtySectionsRef.current);
    dirtySectionsRef.current.clear();
    setSyncState('saving');
    try {
      const currentSections = sectionsRef.current;
      for (const secId of ids) {
        const target = currentSections.find((s) => s.id === secId);
        if (target) {
          await saveSectionToFirestore(cloudWorkspaceId, target);
        }
      }
      setSyncState('saved');
    } catch (err) {
      console.error(err);
      ids.forEach((id) => dirtySectionsRef.current.add(id));
      setSyncState('error');
    }
  }, [user, cloudWorkspaceId]);

  // Debounced auto-save to Firestore (1.2s after edits)
  useEffect(() => {
    if (!user || !cloudWorkspaceId) return;
    const timer = window.setTimeout(() => {
      if (dirtySectionsRef.current.size > 0) {
        void flushDirtySections();
      }
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [sections, user, cloudWorkspaceId, flushDirtySections]);

  // Load saved workspace from server when authenticated via staff or standalone admin session
  useEffect(() => {
    if (!authSession?.token) return;
    let active = true;
    setServerSyncState('loading');
    fetch('/api/workspace', {
      headers: { Authorization: `Bearer ${authSession.token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            exists?: boolean;
            facilityName?: string;
            year?: number;
            sections?: PkpSection[];
            evidences?: PkpEvidence[];
          } | null,
        ) => {
          if (!active) return;
          if (data?.exists && Array.isArray(data.sections) && data.sections.length > 0) {
            if (typeof data.facilityName === 'string') setFacilityName(data.facilityName);
            if (typeof data.year === 'number') setYear(data.year);
            setSections(data.sections);
            if (Array.isArray(data.evidences)) {
              setEvidences(data.evidences);
            }
          }
          serverHydratedRef.current = true;
          setServerSyncState('saved');
        },
      )
      .catch(() => {
        if (!active) return;
        serverHydratedRef.current = true;
        setServerSyncState('idle');
      });

    return () => {
      active = false;
    };
  }, [authSession?.token]);

  // Debounced auto-save to Express server workspace store
  useEffect(() => {
    if (!authSession?.token || !serverHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      setServerSyncState('saving');
      fetch('/api/workspace', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSession.token}`,
        },
        body: JSON.stringify({
          facilityName,
          clusterName,
          year,
          sections,
          evidences,
        }),
      })
        .then((res) => {
          setServerSyncState(res.ok ? 'saved' : 'idle');
        })
        .catch(() => {
          setServerSyncState('idle');
        });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [authSession?.token, facilityName, clusterName, year, sections, evidences]);

  const handleUpdateIndicator = useCallback((sectionId: string, updated: PkpIndicator) => {
    dirtySectionsRef.current.add(sectionId);
    setSections((prev) =>
      prev.map((sec) =>
        sec.id === sectionId
          ? {
              ...sec,
              indicators: sec.indicators.map((ind) =>
                ind.id === updated.id ? updated : ind,
              ),
            }
          : sec,
      ),
    );
  }, []);

  const resolveActiveServerToken = useCallback(async (): Promise<string | null> => {
    if (authSession?.token) return authSession.token;
    if (user) {
      try {
        return await user.getIdToken();
      } catch {
        return null;
      }
    }
    return null;
  }, [authSession?.token, user]);

  const handleUploadEvidenceFiles = useCallback(
    async (
      sectionId: string,
      indicator: PkpIndicator,
      month: MonthKey,
      files: FileList,
      notes = '',
    ) => {
      const wsId = cloudWorkspaceId ?? 'pkp-2026-kebonagung';
      const ownerId = user?.uid ?? authSession?.userId ?? 'local-draft';
      const serverToken = await resolveActiveServerToken();
      const created: PkpEvidence[] = [];

      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        const evId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const mimeType = (file.type || 'application/octet-stream').slice(0, 120);
        await saveEvidenceBlob(evId, file);
        await uploadEvidenceToServer(evId, mimeType, file, serverToken);
        const item: PkpEvidence = {
          id: evId,
          workspaceId: wsId,
          sectionId,
          indicatorId: indicator.id,
          month,
          fileName: file.name.slice(0, 200),
          mimeType,
          fileSize: file.size,
          externalUrl: '',
          notes: notes.slice(0, 300),
          ownerId,
          createdAtIso: new Date().toISOString(),
        };
        if (user && cloudWorkspaceId) {
          await createEvidenceMetadata(cloudWorkspaceId, item);
        }
        created.push(item);
      }

      setEvidences((prev) => [...created, ...prev]);
      showToast(`${created.length} berkas bukti dukung berhasil diunggah.`);
    },
    [cloudWorkspaceId, user, authSession?.userId, resolveActiveServerToken, showToast],
  );

  const handleAddExternalEvidenceLink = useCallback(
    async (
      sectionId: string,
      indicator: PkpIndicator,
      month: MonthKey,
      title: string,
      url: string,
      notes: string,
    ) => {
      const wsId = cloudWorkspaceId ?? 'pkp-2026-kebonagung';
      const ownerId = user?.uid ?? authSession?.userId ?? 'local-draft';
      const evId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const item: PkpEvidence = {
        id: evId,
        workspaceId: wsId,
        sectionId,
        indicatorId: indicator.id,
        month,
        fileName: title.slice(0, 200),
        mimeType: 'text/uri-list',
        fileSize: 0,
        externalUrl: url.slice(0, 500),
        notes: notes.slice(0, 300),
        ownerId,
        createdAtIso: new Date().toISOString(),
      };
      if (user && cloudWorkspaceId) {
        await createEvidenceMetadata(cloudWorkspaceId, item);
      }
      setEvidences((prev) => [item, ...prev]);
      showToast('Tautan bukti dukung berhasil disimpan.');
    },
    [cloudWorkspaceId, user, authSession?.userId, showToast],
  );

  const handleDeleteEvidence = useCallback(
    async (ev: PkpEvidence) => {
      await deleteEvidenceBlob(ev.id);
      const serverToken = await resolveActiveServerToken();
      await deleteEvidenceFromServer(ev.id, serverToken);
      if (user && cloudWorkspaceId) {
        await deleteEvidenceMetadata(cloudWorkspaceId, ev.id);
      }
      setEvidences((prev) => prev.filter((item) => item.id !== ev.id));
      showToast('Bukti dukung dihapus.');
    },
    [cloudWorkspaceId, user, resolveActiveServerToken, showToast],
  );

  const handleDownloadEvidence = useCallback(
    async (ev: PkpEvidence) => {
      const serverToken = await resolveActiveServerToken();
      const ok = await downloadEvidenceItem(ev, serverToken);
      if (!ok) {
        showToast('Berkas asli tidak ditemukan di perangkat maupun server.');
      }
    },
    [resolveActiveServerToken, showToast],
  );

  const handlePrintEvidence = useCallback(
    async (indicator: PkpIndicator, ev: PkpEvidence) => {
      const serverToken = await resolveActiveServerToken();
      await printEvidenceItem(
        ev,
        {
          facilityName,
          year,
          kegiatan: indicator.kegiatan,
          indikator: indicator.indikatorKinerja,
        },
        serverToken,
      );
    },
    [facilityName, year, resolveActiveServerToken],
  );

  const handleDeleteIndicator = useCallback((sectionId: string, indicatorId: string) => {
    dirtySectionsRef.current.add(sectionId);
    setSections((prev) =>
      prev.map((sec) =>
        sec.id === sectionId
          ? {
              ...sec,
              indicators: sec.indicators.filter((ind) => ind.id !== indicatorId),
            }
          : sec,
      ),
    );
    showToast('Indikator berhasil dihapus.');
  }, [showToast]);

  const handleAddIndicator = useCallback((sectionId: string, newInd: PkpIndicator) => {
    dirtySectionsRef.current.add(sectionId);
    setSections((prev) =>
      prev.map((sec) =>
        sec.id === sectionId
          ? {
              ...sec,
              indicators: [...sec.indicators, newInd],
            }
          : sec,
      ),
    );
    showToast('Indikator baru ditambahkan.');
  }, [showToast]);

  const handleCopyPreviousMonthAll = useCallback(
    (targetMonth: MonthKey) => {
      const idx = MONTH_KEYS.indexOf(targetMonth);
      if (idx <= 0) return;
      const prevMonth = MONTH_KEYS[idx - 1];
      let filledCount = 0;

      setSections((prev) =>
        prev.map((sec) => {
          if (selectedSectionId !== 'all' && sec.id !== selectedSectionId) {
            return sec;
          }
          let secChanged = false;
          const nextInds = sec.indicators.map((ind) => {
            if (ind.months[targetMonth] === null && ind.months[prevMonth] !== null) {
              secChanged = true;
              filledCount += 1;
              return {
                ...ind,
                months: {
                  ...ind.months,
                  [targetMonth]: ind.months[prevMonth],
                },
              };
            }
            return ind;
          });
          if (secChanged) {
            dirtySectionsRef.current.add(sec.id);
          }
          return secChanged ? { ...sec, indicators: nextInds } : sec;
        }),
      );

      if (filledCount > 0) {
        showToast(`${filledCount} sel kosong disalin dari bulan sebelumnya.`);
      } else {
        showToast('Tidak ada sel kosong yang perlu disalin.');
      }
    },
    [selectedSectionId, showToast],
  );

  const handleExportCsv = () => {
    const csvContent = exportSectionsToCsv(facilityName, clusterName, year, sections);
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeName = facilityName.toUpperCase().replace(/\s+/g, '_');
    link.setAttribute('download', `PKP_${year}_${safeName}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('File CSV PKP berhasil diunduh.');
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { updatedSections, matchedCount } = applyImportedCsvToSections(text, sections);
      if (matchedCount === 0) {
        showToast('Format CSV tidak cocok dengan indikator Klaster Pelayanan Manajemen.');
        return;
      }
      setSections(updatedSections);
      updatedSections.forEach((s) => dirtySectionsRef.current.add(s.id));
      if (user && cloudWorkspaceId) {
        setSyncState('saving');
        await saveAllSectionsBatch(cloudWorkspaceId, updatedSections);
        dirtySectionsRef.current.clear();
        setSyncState('saved');
      }
      showToast(`Berhasil mengimpor dan memperbarui ${matchedCount} indikator dari CSV.`);
    } catch (err) {
      console.error(err);
      showToast('Gagal membaca file CSV.');
    } finally {
      e.target.value = '';
    }
  };

  const handleUpdateWorkspaceMeta = async (nextName: string, nextYear: number) => {
    setFacilityName(nextName);
    setYear(nextYear);
    if (user && cloudWorkspaceId) {
      try {
        await updateWorkspaceMeta(cloudWorkspaceId, nextName, nextYear);
        setSyncState('saved');
      } catch (err) {
        console.error(err);
        setSyncState('error');
      }
    }
    showToast('Identitas Puskesmas berhasil diperbarui.');
  };

  const handleResetToBaseline = async () => {
    const wsId = cloudWorkspaceId ?? 'pkp-2026-kebonagung';
    const ownerId = user?.uid ?? 'local-draft';
    const fresh = createKebonagung2026Sections(wsId, ownerId);
    setFacilityName('Puskesmas Kebonagung');
    setYear(2026);
    setSections(fresh);
    if (user && cloudWorkspaceId) {
      try {
        setSyncState('saving');
        await saveAllSectionsBatch(cloudWorkspaceId, fresh);
        await updateWorkspaceMeta(cloudWorkspaceId, 'Puskesmas Kebonagung', 2026);
        dirtySectionsRef.current.clear();
        setSyncState('saved');
      } catch (err) {
        console.error(err);
        setSyncState('error');
      }
    }
    showToast('Data dikembalikan ke baseline PKP 2026 Puskesmas Kebonagung.');
  };

  // Filtered sections for Input Data view
  const filteredSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sections
      .filter((sec) => selectedSectionId === 'all' || sec.id === selectedSectionId)
      .map((sec) => {
        const matchedIndicators = sec.indicators.filter((ind) => {
          const matchesQuery =
            !q ||
            ind.kegiatan.toLowerCase().includes(q) ||
            ind.indikatorKinerja.toLowerCase().includes(q) ||
            (ind.petugas ?? '').toLowerCase().includes(q) ||
            ind.subSectionCode.toLowerCase().includes(q) ||
            ind.subSectionTitle.toLowerCase().includes(q);
          if (!matchesQuery) return false;
          if (statusFilter === 'all') return true;
          const comp = computeIndicator(ind);
          return comp.status === statusFilter;
        });
        return { ...sec, indicators: matchedIndicators };
      })
      .filter((sec) => sec.indicators.length > 0);
  }, [sections, selectedSectionId, searchQuery, statusFilter]);

  if (!authReady && !authSession) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <p className="text-sm text-slate-600">Memeriksa sesi autentikasi...</p>
      </div>
    );
  }

  if (!user && !authSession) {
    return (
      <LoginView
        facilityName={facilityName}
        clusterName={clusterName}
        year={year}
        authReady={authReady}
        onSessionSuccess={(session) => {
          setAuthSession(session);
          showToast(
            session.role === 'admin'
              ? `Masuk sebagai Admin (${session.userId}).`
              : `Selamat datang, ${session.userId}.`,
          );
        }}
        onAdminGoogleLogin={handleSignIn}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={user}
        isAdmin={isAdmin}
        staffUserId={authSession?.userId ?? null}
        authReady={authReady}
        onOpenAccountModal={() => setShowAccountModal(true)}
      />

      {/* Print-only Official Header */}
      <div className="hidden print:block p-6 border-b border-slate-400">
        <h1 className="text-lg font-bold">
          INSTRUMEN PENGHITUNGAN {clusterName.toUpperCase()}
        </h1>
        <p className="text-sm">
          {facilityName} · Tahun Penilaian {year}
        </p>
      </div>

      {/* Cloud Init Prompt Banner (shown only when signed in & workspace not yet in Firestore) */}
      {user && needsCloudInit && !cloudLoading && (
        <div className="no-print bg-teal-50 border-b border-teal-200 px-4 sm:px-6 py-3">
          <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm text-teal-900">
              <Cloud className="w-4 h-4 text-teal-700 shrink-0" />
              <span>
                Akun <strong>{user.email}</strong> terhubung. Simpan lembar kerja PKP {year} ke Firebase Firestore agar data tersinkronisasi di semua perangkat.
              </span>
            </div>
            <button
              type="button"
              onClick={handleInitializeCloudWorkspace}
              className="px-4 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Simpan Lembar Kerja ke Cloud
            </button>
          </div>
        </div>
      )}

      {/* Workspace Utility Bar */}
      <div className="no-print bg-white border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-slate-600">
            <span className="font-medium text-slate-900">{facilityName}</span>
            <span aria-hidden="true">·</span>
            <span>{clusterName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">Tahun {year}</span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-500">
              {cloudLoading || serverSyncState === 'loading'
                ? 'Memuat data tersimpan...'
                : user && cloudWorkspaceId
                  ? syncState === 'saving'
                    ? 'Menyimpan ke Cloud...'
                    : syncState === 'error'
                      ? 'Gagal sinkron Cloud (tersimpan lokal)'
                      : 'Tersinkronisasi di Cloud'
                  : authSession
                    ? serverSyncState === 'saving'
                      ? 'Menyimpan ke server...'
                      : 'Tersimpan di server & browser lokal'
                    : 'Tersimpan otomatis di browser lokal'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {feedbackMsg && (
              <span className="text-xs font-medium text-teal-800 mr-2">{feedbackMsg}</span>
            )}
            {user && cloudWorkspaceId && (
              <button
                type="button"
                onClick={() => void flushDirtySections()}
                disabled={syncState === 'saving'}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                Simpan
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleImportCsv}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Impor CSV
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Ekspor CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 print-full">
        {activeTab === 'ringkasan' && (
          <SummaryDashboard
            facilityName={facilityName}
            clusterName={clusterName}
            year={year}
            sections={sections}
            onSelectSection={(secId) => {
              setSelectedSectionId(secId);
              setActiveTab('input');
            }}
            onEditIndicator={(secId, ind) => setDrawerTarget({ sectionId: secId, indicator: ind })}
            onGoToMonthlyFocus={(month) => {
              if (month) {
                setFocusMonth(month);
              }
              setSelectedSectionId('all');
              setInputMode('monthly');
              setActiveTab('input');
            }}
            onGoToMatrix={() => {
              setSelectedSectionId('all');
              setInputMode('matrix');
              setActiveTab('input');
            }}
            onGoToAllData={() => setActiveTab('hasil')}
          />
        )}

        {activeTab === 'input' && (
          <div className="flex flex-col lg:flex-row gap-6 items-start">
            {/* Sidebar Navigation for 9 Sections */}
            <aside className="no-print w-full lg:w-64 shrink-0 bg-white border border-slate-200 rounded-lg overflow-hidden lg:sticky lg:top-20">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-800">
                  Daftar Bab Klaster
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAddModal(true)}
                  className="text-xs font-medium text-teal-700 hover:text-teal-900 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Indikator
                </button>
              </div>
              <nav className="divide-y divide-slate-100 max-h-[65vh] overflow-y-auto">
                <button
                  type="button"
                  onClick={() => setSelectedSectionId('all')}
                  className={`w-full px-4 py-2.5 text-left text-xs flex items-center justify-between transition-colors cursor-pointer ${
                    selectedSectionId === 'all'
                      ? 'bg-teal-50 text-teal-900 font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>Semua Bab (1.1 – 1.9)</span>
                  <span className="font-mono-num text-[11px] text-slate-500">
                    {sections.reduce((acc, s) => acc + s.indicators.length, 0)}
                  </span>
                </button>
                {sections.map((sec) => {
                  const sum = computeSectionSummary(sec);
                  const isSelected = selectedSectionId === sec.id;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => setSelectedSectionId(sec.id)}
                      className={`w-full px-4 py-2.5 text-left transition-colors flex items-start justify-between gap-2 cursor-pointer ${
                        isSelected
                          ? 'bg-teal-50 text-teal-900'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium leading-snug">
                          <span className="font-mono-num font-semibold mr-1.5">{sec.code}</span>
                          <span className={isSelected ? 'font-semibold' : ''}>{sec.title}</span>
                        </div>
                      </div>
                      <span className="font-mono-num text-[11px] text-slate-500 shrink-0 mt-0.5">
                        {sum.avgKinerja !== null ? `${formatIdNumber(sum.avgKinerja, 0)}%` : '—'}
                      </span>
                    </button>
                  );
                })}
              </nav>
            </aside>

            {/* Main Grid / Focus Viewport */}
            <div className="flex-1 min-w-0 w-full space-y-4">
              {/* Filter & View Mode Toolbar */}
              <div className="no-print bg-white border border-slate-200 rounded-lg p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-1 flex-wrap items-center gap-2.5">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari kegiatan, indikator, nama petugas, atau kode bab..."
                      className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                    />
                  </div>
                  <select
                    aria-label="Filter status kinerja"
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(e.target.value as 'all' | PerformanceStatus)
                    }
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                  >
                    <option value="all">Semua Status</option>
                    <option value="baik">Baik (≥ 91%)</option>
                    <option value="cukup">Cukup (81–90,9%)</option>
                    <option value="kurang">Kurang (&lt; 81%)</option>
                    <option value="na">Sasaran Kosong / N/A</option>
                  </select>
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md shrink-0 self-start md:self-auto">
                  <button
                    type="button"
                    onClick={() => setInputMode('matrix')}
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      inputMode === 'matrix'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Matriks Lengkap
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode('monthly')}
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      inputMode === 'monthly'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Fokus per Bulan
                  </button>
                </div>
              </div>

              {inputMode === 'matrix' ? (
                <IndicatorDataGrid
                  sections={filteredSections}
                  evidencesByKey={evidencesByKey}
                  onUpdateIndicator={handleUpdateIndicator}
                  onOpenDetail={(secId, ind) =>
                    setDrawerTarget({ sectionId: secId, indicator: ind })
                  }
                  onQuickUploadEvidence={(secId, ind, month, files) =>
                    void handleUploadEvidenceFiles(secId, ind, month, files)
                  }
                  onOpenEvidenceModal={(secId, ind, month, mode) =>
                    setEvidenceTarget({ sectionId: secId, indicator: ind, month, mode })
                  }
                  onDownloadEvidence={(ev) => void handleDownloadEvidence(ev)}
                  onPrintEvidence={(ind, ev) => void handlePrintEvidence(ind, ev)}
                />
              ) : (
                <MonthlyFocusEntry
                  sections={filteredSections}
                  selectedMonth={focusMonth}
                  evidencesByKey={evidencesByKey}
                  onSelectMonth={setFocusMonth}
                  onUpdateIndicator={handleUpdateIndicator}
                  onOpenDetail={(secId, ind) =>
                    setDrawerTarget({ sectionId: secId, indicator: ind })
                  }
                  onCopyPreviousMonthAll={handleCopyPreviousMonthAll}
                  onQuickUploadEvidence={(secId, ind, month, files) =>
                    void handleUploadEvidenceFiles(secId, ind, month, files)
                  }
                  onOpenEvidenceModal={(secId, ind, month, mode) =>
                    setEvidenceTarget({ sectionId: secId, indicator: ind, month, mode })
                  }
                  onDownloadEvidence={(ev) => void handleDownloadEvidence(ev)}
                  onPrintEvidence={(ind, ev) => void handlePrintEvidence(ind, ev)}
                />
              )}
            </div>
          </div>
        )}

        {activeTab === 'bulanan' && (
          <MonthlyRecapView
            sections={sections}
            year={year}
            onJumpToMonthEntry={(month, sectionId) => {
              setFocusMonth(month);
              if (sectionId) {
                setSelectedSectionId(sectionId);
              } else {
                setSelectedSectionId('all');
              }
              setInputMode('monthly');
              setActiveTab('input');
            }}
          />
        )}

        {activeTab === 'hasil' && (
          <AllDataReportView
            facilityName={facilityName}
            clusterName={clusterName}
            year={year}
            sections={sections}
            evidences={evidences}
            evidencesByKey={evidencesByKey}
            onDownloadCsv={handleExportCsv}
            onOpenEvidenceModal={(secId, ind, month, mode) =>
              setEvidenceTarget({ sectionId: secId, indicator: ind, month, mode })
            }
            onDownloadEvidence={(ev) => void handleDownloadEvidence(ev)}
            onPrintEvidence={(ind, ev) => void handlePrintEvidence(ind, ev)}
          />
        )}

        {activeTab === 'panduan' && (
          <FormulaGuideView
            facilityName={facilityName}
            year={year}
            isAdmin={isAdmin}
            onUpdateWorkspaceMeta={handleUpdateWorkspaceMeta}
            onResetToBaseline={handleResetToBaseline}
            onOpenAccountModal={() => setShowAccountModal(true)}
          />
        )}
      </main>

      {/* Akun & Admin Management Modal */}
      <AdminAccountModal
        isOpen={showAccountModal}
        onClose={() => setShowAccountModal(false)}
        firebaseUser={user}
        authSession={authSession}
        isAdmin={isAdmin}
        onSessionElevated={(session) => {
          setAuthSession(session);
          showToast(`Sesi Admin aktif (${session.userId}).`);
        }}
        onGoogleAdminSignIn={handleSignIn}
        onSignOutAll={handleSignOut}
        onCredentialsUpdated={(newId) => {
          showToast(`User ID & Password diperbarui (${newId}).`);
        }}
      />

      {/* Detail Edit Drawer */}
      {drawerTarget && (
        <IndicatorDrawer
          sectionId={drawerTarget.sectionId}
          indicator={drawerTarget.indicator}
          evidencesByKey={evidencesByKey}
          onClose={() => setDrawerTarget(null)}
          onSave={handleUpdateIndicator}
          onDelete={handleDeleteIndicator}
          onQuickUploadEvidence={(secId, ind, month, files) =>
            void handleUploadEvidenceFiles(secId, ind, month, files)
          }
          onOpenEvidenceModal={(secId, ind, month, mode) =>
            setEvidenceTarget({ sectionId: secId, indicator: ind, month, mode })
          }
          onDownloadEvidence={(ev) => void handleDownloadEvidence(ev)}
          onPrintEvidence={(ind, ev) => void handlePrintEvidence(ind, ev)}
        />
      )}

      {/* Bukti Dukung Manager & Viewer Modal */}
      {evidenceTarget && (
        <EvidenceModal
          indicator={evidenceTarget.indicator}
          month={evidenceTarget.month}
          year={year}
          evidences={
            evidencesByKey[`${evidenceTarget.indicator.id}__${evidenceTarget.month}`] ?? []
          }
          initialMode={evidenceTarget.mode}
          authToken={authSession?.token ?? null}
          onClose={() => setEvidenceTarget(null)}
          onUploadFiles={(files, notes) =>
            handleUploadEvidenceFiles(
              evidenceTarget.sectionId,
              evidenceTarget.indicator,
              evidenceTarget.month,
              files,
              notes,
            )
          }
          onAddExternalLink={(title, url, notes) =>
            handleAddExternalEvidenceLink(
              evidenceTarget.sectionId,
              evidenceTarget.indicator,
              evidenceTarget.month,
              title,
              url,
              notes,
            )
          }
          onDeleteEvidence={handleDeleteEvidence}
          onDownloadEvidence={(ev) => void handleDownloadEvidence(ev)}
          onPrintEvidence={(ev) => void handlePrintEvidence(evidenceTarget.indicator, ev)}
        />
      )}

      {/* Add New Indicator Modal */}
      {showAddModal && (
        <AddIndicatorModal
          sections={sections}
          defaultSectionId={selectedSectionId}
          onClose={() => setShowAddModal(false)}
          onAdd={handleAddIndicator}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PkpWorkspaceApp />
    </ErrorBoundary>
  );
}
