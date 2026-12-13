import { MONTH_LABELS, PkpEvidence } from '../types/pkp';

const DB_NAME = 'pkp_kebonagung_evidences_db';
const DB_VERSION = 1;
const STORE_NAME = 'files';

function openEvidenceDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia pada browser ini.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Gagal membuka IndexedDB.'));
  });
}

export async function saveEvidenceBlob(id: string, blob: Blob): Promise<void> {
  const db = await openEvidenceDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put({ id, blob, updatedAt: Date.now() });
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Gagal menyimpan berkas bukti dukung.'));
    };
  });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Gagal membaca berkas.'));
    reader.readAsDataURL(blob);
  });
}

export async function uploadEvidenceToServer(
  id: string,
  mimeType: string,
  blob: Blob,
  authToken?: string | null,
): Promise<boolean> {
  if (!authToken || blob.size <= 0 || blob.size > 10 * 1024 * 1024) {
    return false;
  }
  try {
    const dataBase64 = await blobToBase64(blob);
    const res = await fetch(`/api/evidences/${encodeURIComponent(id)}/file`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ mimeType, dataBase64 }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function deleteEvidenceFromServer(
  id: string,
  authToken?: string | null,
): Promise<void> {
  if (!authToken) return;
  try {
    await fetch(`/api/evidences/${encodeURIComponent(id)}/file`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
  } catch {
    // Ignore non-fatal cleanup error
  }
}

export async function getEvidenceBlob(
  id: string,
  authToken?: string | null,
): Promise<Blob | null> {
  try {
    const db = await openEvidenceDb();
    const localBlob = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => {
        db.close();
        const record = req.result as { id: string; blob: Blob } | undefined;
        resolve(record?.blob ?? null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error ?? new Error('Gagal membaca berkas bukti dukung.'));
      };
    });
    if (localBlob) return localBlob;
  } catch {
    // Fall through to remote fetch if IndexedDB fails
  }

  if (!authToken) return null;
  try {
    const res = await fetch(`/api/evidences/${encodeURIComponent(id)}/file`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok) return null;
    const remoteBlob = await res.blob();
    try {
      await saveEvidenceBlob(id, remoteBlob);
    } catch {
      // Cache write is optional
    }
    return remoteBlob;
  } catch {
    return null;
  }
}

export async function deleteEvidenceBlob(id: string): Promise<void> {
  try {
    const db = await openEvidenceDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore storage cleanup errors
  }
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Tautan';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function downloadEvidenceItem(
  ev: PkpEvidence,
  authToken?: string | null,
): Promise<boolean> {
  const blob = await getEvidenceBlob(ev.id, authToken);
  if (blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = ev.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }

  if (ev.externalUrl) {
    const summaryText = [
      `Bukti Dukung PKP 2026`,
      `Nama Berkas: ${ev.fileName}`,
      `Bulan: ${MONTH_LABELS[ev.month]}`,
      `Tautan: ${ev.externalUrl}`,
      ev.notes ? `Catatan: ${ev.notes}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    const txtBlob = new Blob([summaryText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(txtBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ev.fileName.replace(/[^\w.\-]+/g, '_')}_tautan.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }

  return false;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function printEvidenceItem(
  ev: PkpEvidence,
  context: {
    facilityName: string;
    year: number;
    kegiatan: string;
    indikator: string;
  },
  authToken?: string | null,
): Promise<boolean> {
  const blob = await getEvidenceBlob(ev.id, authToken);

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 1500);
  };

  if (blob && ev.mimeType === 'application/pdf') {
    const pdfUrl = URL.createObjectURL(blob);
    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(pdfUrl), 3000);
        cleanup();
      }
    };
    iframe.src = pdfUrl;
    return true;
  }

  let bodyVisual = '';
  let imageUrlToRevoke: string | null = null;

  if (blob && ev.mimeType.startsWith('image/')) {
    imageUrlToRevoke = URL.createObjectURL(blob);
    bodyVisual = `
      <div style="margin-top:16px;text-align:center;">
        <img src="${imageUrlToRevoke}" alt="${escapeHtml(ev.fileName)}" style="max-width:100%;max-height:760px;object-fit:contain;border:1px solid #cbd5e1;" />
      </div>
    `;
  } else if (blob && (ev.mimeType.startsWith('text/') || ev.fileName.endsWith('.csv'))) {
    const textContent = await blob.text();
    bodyVisual = `
      <pre style="margin-top:16px;padding:12px;background:#f8fafc;border:1px solid #cbd5e1;font-size:11px;white-space:pre-wrap;word-break:break-word;">${escapeHtml(textContent.slice(0, 20000))}</pre>
    `;
  } else {
    bodyVisual = `
      <div style="margin-top:16px;padding:16px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;">
        <p style="margin:0 0 8px 0;font-weight:600;">Lampiran Dokumen / Tautan Bukti Dukung</p>
        <p style="margin:4px 0;"><strong>Nama Berkas:</strong> ${escapeHtml(ev.fileName)}</p>
        <p style="margin:4px 0;"><strong>Tipe Berkas:</strong> ${escapeHtml(ev.mimeType)}</p>
        <p style="margin:4px 0;"><strong>Ukuran:</strong> ${escapeHtml(formatFileSize(ev.fileSize))}</p>
        ${ev.externalUrl ? `<p style="margin:4px 0;"><strong>Tautan:</strong> ${escapeHtml(ev.externalUrl)}</p>` : ''}
      </div>
    `;
  }

  const htmlDoc = `<!doctype html>
  <html lang="id">
    <head>
      <meta charset="utf-8" />
      <title>Cetak Bukti Dukung — ${escapeHtml(ev.fileName)}</title>
      <style>
        body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 24px; font-size: 13px; }
        .header { border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; }
        .meta { display: grid; grid-template-columns: 140px 1fr; gap: 4px 12px; font-size: 12px; }
        .label { color: #475569; font-weight: 600; }
      </style>
    </head>
    <body>
      <div class="header">
        <div style="font-size:11px;color:#475569;text-transform:uppercase;letter-spacing:0.04em;">
          ${escapeHtml(context.facilityName)} · PKP Tahun ${context.year}
        </div>
        <h1 style="margin:4px 0 0 0;font-size:16px;">Lembar Bukti Dukung Kegiatan — ${escapeHtml(MONTH_LABELS[ev.month])} ${context.year}</h1>
      </div>
      <div class="meta">
        <div class="label">Kegiatan</div><div>${escapeHtml(context.kegiatan)}</div>
        <div class="label">Indikator Kinerja</div><div>${escapeHtml(context.indikator)}</div>
        <div class="label">Berkas Bukti</div><div>${escapeHtml(ev.fileName)} (${escapeHtml(formatFileSize(ev.fileSize))})</div>
        ${ev.notes ? `<div class="label">Catatan</div><div>${escapeHtml(ev.notes)}</div>` : ''}
      </div>
      ${bodyVisual}
    </body>
  </html>`;

  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      if (imageUrlToRevoke) {
        window.setTimeout(() => URL.revokeObjectURL(imageUrlToRevoke!), 3000);
      }
      cleanup();
    }
  };
  iframe.srcdoc = htmlDoc;
  return true;
}
