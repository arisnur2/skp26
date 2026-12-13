import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { MONTH_KEYS, PkpEvidence, PkpIndicator, PkpSection, PkpWorkspace } from '../types/pkp';

function sanitizeIndicator(ind: PkpIndicator): PkpIndicator {
  const cleanMonths = {
    jan: ind.months.jan ?? null,
    feb: ind.months.feb ?? null,
    mar: ind.months.mar ?? null,
    apr: ind.months.apr ?? null,
    mei: ind.months.mei ?? null,
    jun: ind.months.jun ?? null,
    jul: ind.months.jul ?? null,
    agu: ind.months.agu ?? null,
    sep: ind.months.sep ?? null,
    okt: ind.months.okt ?? null,
    nov: ind.months.nov ?? null,
    des: ind.months.des ?? null,
  };

  for (const k of MONTH_KEYS) {
    const val = cleanMonths[k];
    if (val !== null && !Number.isFinite(val)) {
      cleanMonths[k] = null;
    }
  }

  return {
    id: ind.id.slice(0, 64),
    no: ind.no.slice(0, 24),
    subSectionCode: ind.subSectionCode.slice(0, 32),
    subSectionTitle: ind.subSectionTitle.slice(0, 160),
    kegiatan: ind.kegiatan.slice(0, 320),
    indikatorKinerja: ind.indikatorKinerja.slice(0, 420),
    targetPercent: Number.isFinite(ind.targetPercent) ? ind.targetPercent : 100,
    targetType: ind.targetType === 'count' ? 'count' : 'percent',
    satuanSasaran: ind.satuanSasaran.slice(0, 64),
    totalSasaran:
      ind.totalSasaran !== null && Number.isFinite(ind.totalSasaran) ? ind.totalSasaran : null,
    targetSasaranOverride:
      ind.targetSasaranOverride !== null && Number.isFinite(ind.targetSasaranOverride)
        ? ind.targetSasaranOverride
        : null,
    pencapaianManual:
      ind.pencapaianManual !== null && Number.isFinite(ind.pencapaianManual)
        ? ind.pencapaianManual
        : null,
    capaianRiilOverride:
      ind.capaianRiilOverride !== null && Number.isFinite(ind.capaianRiilOverride)
        ? ind.capaianRiilOverride
        : null,
    aggregationMode: ind.aggregationMode,
    months: cleanMonths,
    notes: (ind.notes ?? '').slice(0, 300),
    petugas: (ind.petugas ?? '').slice(0, 120),
  };
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const displayName = (user.displayName || user.email || 'Petugas Puskesmas').slice(0, 120);
    const email = (user.email || '').slice(0, 160);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        role: 'staff',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        email,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadUserWorkspaces(uid: string): Promise<PkpWorkspace[]> {
  const path = 'workspaces';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(10),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PkpWorkspace);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createWorkspaceWithSections(
  uid: string,
  workspaceId: string,
  facilityName: string,
  clusterName: string,
  year: number,
  seedSections: PkpSection[],
): Promise<PkpWorkspace> {
  const wsPath = `workspaces/${workspaceId}`;
  const wsRef = doc(db, 'workspaces', workspaceId);
  try {
    const batch = writeBatch(db);
    const wsPayload = {
      id: workspaceId,
      facilityName: facilityName.slice(0, 120),
      clusterName: clusterName.slice(0, 160),
      year: Math.round(year),
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(wsRef, wsPayload);

    for (const sec of seedSections) {
      const secRef = doc(db, 'workspaces', workspaceId, 'sections', sec.id);
      batch.set(secRef, {
        id: sec.id,
        workspaceId,
        code: sec.code.slice(0, 32),
        title: sec.title.slice(0, 200),
        order: sec.order,
        ownerId: uid,
        indicators: sec.indicators.slice(0, 30).map(sanitizeIndicator),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return wsPayload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, wsPath);
  }
}

export async function loadWorkspaceSections(
  workspaceId: string,
  ownerId: string,
): Promise<PkpSection[]> {
  const path = `workspaces/${workspaceId}/sections`;
  try {
    const q = query(
      collection(db, 'workspaces', workspaceId, 'sections'),
      where('ownerId', '==', ownerId),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as PkpSection)
      .sort((a, b) => a.order - b.order);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveSectionToFirestore(
  workspaceId: string,
  section: PkpSection,
): Promise<void> {
  const path = `workspaces/${workspaceId}/sections/${section.id}`;
  const ref = doc(db, 'workspaces', workspaceId, 'sections', section.id);
  try {
    await updateDoc(ref, {
      title: section.title.slice(0, 200),
      order: section.order,
      indicators: section.indicators.slice(0, 30).map(sanitizeIndicator),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveAllSectionsBatch(
  workspaceId: string,
  sections: PkpSection[],
): Promise<void> {
  const path = `workspaces/${workspaceId}/sections`;
  try {
    const batch = writeBatch(db);
    for (const sec of sections) {
      const ref = doc(db, 'workspaces', workspaceId, 'sections', sec.id);
      batch.update(ref, {
        title: sec.title.slice(0, 200),
        order: sec.order,
        indicators: sec.indicators.slice(0, 30).map(sanitizeIndicator),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateWorkspaceMeta(
  workspaceId: string,
  facilityName: string,
  year: number,
): Promise<void> {
  const path = `workspaces/${workspaceId}`;
  const ref = doc(db, 'workspaces', workspaceId);
  try {
    await updateDoc(ref, {
      facilityName: facilityName.slice(0, 120),
      clusterName: 'Klaster Pelayanan Manajemen',
      year: Math.round(year),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadWorkspaceEvidences(
  workspaceId: string,
  ownerId: string,
): Promise<PkpEvidence[]> {
  const path = `workspaces/${workspaceId}/evidences`;
  try {
    const q = query(
      collection(db, 'workspaces', workspaceId, 'evidences'),
      where('ownerId', '==', ownerId),
      limit(300),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PkpEvidence);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createEvidenceMetadata(
  workspaceId: string,
  ev: PkpEvidence,
): Promise<void> {
  const path = `workspaces/${workspaceId}/evidences/${ev.id}`;
  const ref = doc(db, 'workspaces', workspaceId, 'evidences', ev.id);
  try {
    await setDoc(ref, {
      id: ev.id.slice(0, 128),
      workspaceId: workspaceId.slice(0, 128),
      sectionId: ev.sectionId.slice(0, 64),
      indicatorId: ev.indicatorId.slice(0, 128),
      month: ev.month,
      fileName: ev.fileName.slice(0, 200),
      mimeType: (ev.mimeType || 'application/octet-stream').slice(0, 120),
      fileSize: Math.max(0, Math.round(ev.fileSize)),
      externalUrl: (ev.externalUrl || '').slice(0, 500),
      notes: (ev.notes || '').slice(0, 300),
      ownerId: ev.ownerId.slice(0, 128),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteEvidenceMetadata(
  workspaceId: string,
  evidenceId: string,
): Promise<void> {
  const path = `workspaces/${workspaceId}/evidences/${evidenceId}`;
  const ref = doc(db, 'workspaces', workspaceId, 'evidences', evidenceId);
  try {
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

