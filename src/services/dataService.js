import { initializeApp } from 'firebase/app';
import { getAnalytics, isSupported as isAnalyticsSupported } from 'firebase/analytics';
import { getAuth } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { HOUSE_FEE_IQD } from '../types';
import { buildSeedData, PRESET_ACCOUNTS } from '../constants/seedData';
import { generateId, normalizeDigits, sanitizeStr, todayISO } from '../utils/format';

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
});

const STORAGE_KEYS = {
  demoData: 'munjiz_local_data_v2',
  pendingQueue: 'munjiz_pending_queue_v1',
  sessionUser: 'munjiz_session_user_v1',
  legacyCleaned: 'munjiz_legacy_seed_cleaned_v1',
  activeProject: 'munjiz_active_project_v1',
};

// Exact IDs of legacy Turn 1 sample/demo records so they never appear in UI even if left in Firestore
const LEGACY_SEED_ACCOUNT_IDS = new Set([
  'collector_1',
  'collector_2',
  'collector_3',
  'collector_4',
  'admin_owner',
  'admin_manager',
]);

function isLegacySeedAccount(acc) {
  return Boolean(acc && LEGACY_SEED_ACCOUNT_IDS.has(String(acc.id || '')));
}

function isLegacySeedDoc(docItem) {
  const id = String(docItem?.id || '');
  return /^(col|aud|hnd|rep|exp|ntf|alr)_seed_/.test(id);
}

function normalizeTimestampISO(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && typeof value.toDate === 'function') {
    try {
      return value.toDate().toISOString();
    } catch {
      return '';
    }
  }
  if (typeof value === 'object' && typeof value.seconds === 'number') {
    return new Date(value.seconds * 1000).toISOString();
  }
  return '';
}

function isSoftDeletedDoc(docItem) {
  return Boolean(docItem && (docItem.isDeleted === true || docItem.deletedAt));
}

function normalizeDoc(snapDoc) {
  const data = snapDoc.data() || {};
  const normalized = { ...data, id: data.id || snapDoc.id };
  ['createdAt', 'updatedAt', 'submittedAt', 'editedAt', 'deletedAt', 'lastEditedAt', 'confirmedAt'].forEach(
    (key) => {
      if (normalized[key] && typeof normalized[key] === 'object') {
        const iso = normalizeTimestampISO(normalized[key]);
        if (iso) normalized[key] = iso;
      }
    }
  );
  if (normalized.date && typeof normalized.date === 'object') {
    const iso = normalizeTimestampISO(normalized.date);
    if (iso) normalized.date = iso.slice(0, 10);
  }
  return normalized;
}

function getSortableMs(item, preferredFields = ['createdAt', 'updatedAt', 'submittedAt', 'editedAt', 'date']) {
  if (!item) return 0;
  for (const field of preferredFields) {
    const raw = item[field];
    if (!raw) continue;
    const iso = normalizeTimestampISO(raw);
    if (!iso) continue;
    const parsed = Date.parse(iso);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

function sortByNewest(list, preferredFields) {
  return [...list].sort((a, b) => getSortableMs(b, preferredFields) - getSortableMs(a, preferredFields));
}

function buildTrashItemsFromDocs({ accounts, collections, handovers, externalExpenses }) {
  const items = [];

  (accounts || []).forEach((acc) => {
    if (!isSoftDeletedDoc(acc)) return;
    items.push({
      id: `account:${acc.id}`,
      kind: 'person',
      entityType: 'account',
      originalId: acc.id,
      displayName: acc.name || '',
      amount: 0,
      date: '',
      subtitle: `الهاتف: ${acc.phone || ''} · الصلاحية: ${acc.role || ''}`,
      deletedAt: normalizeTimestampISO(acc.deletedAt) || new Date().toISOString(),
      deletedBy: acc.deletedBy || '07711370408',
      deletedById: 'admin_main',
      deleteReason: acc.deleteReason || '',
      originalData: acc,
    });
  });

  (collections || []).forEach((entry) => {
    if (!isSoftDeletedDoc(entry)) return;
    items.push({
      id: `collection:${entry.id}`,
      kind: 'transaction',
      entityType: 'collection',
      originalId: entry.id,
      displayName: entry.collectorName || '',
      amount: Number(entry.actualAmount) || 0,
      date: entry.date || '',
      subtitle: `${entry.housesCount || 0} منزل · ${
        entry.collectionMode === 'pair' ? `مع ${entry.partnerName || ''}` : 'لوحده'
      }`,
      deletedAt: normalizeTimestampISO(entry.deletedAt) || entry.updatedAt || new Date().toISOString(),
      deletedBy: entry.deletedBy || '07711370408',
      deletedById: 'admin_main',
      deleteReason: entry.deleteReason || '',
      originalData: entry,
    });
  });

  (handovers || []).forEach((hnd) => {
    if (!isSoftDeletedDoc(hnd)) return;
    items.push({
      id: `handover:${hnd.id}`,
      kind: 'transaction',
      entityType: 'handover',
      originalId: hnd.id,
      displayName: hnd.collectorName || '',
      amount: Number(hnd.amount) || 0,
      date: hnd.date || '',
      subtitle: hnd.note || 'تسليم مبلغ للإدارة',
      deletedAt: normalizeTimestampISO(hnd.deletedAt) || hnd.submittedAt || new Date().toISOString(),
      deletedBy: hnd.deletedBy || '07711370408',
      deletedById: 'admin_main',
      deleteReason: hnd.deleteReason || '',
      originalData: hnd,
    });
  });

  (externalExpenses || []).forEach((exp) => {
    if (!isSoftDeletedDoc(exp)) return;
    items.push({
      id: `expense:${exp.id}`,
      kind: 'transaction',
      entityType: 'expense',
      originalId: exp.id,
      displayName: exp.description || '',
      amount: Number(exp.amount) || 0,
      date: exp.date || '',
      subtitle: exp.notes || `أضافه: ${exp.createdBy || ''}`,
      deletedAt: normalizeTimestampISO(exp.deletedAt) || exp.updatedAt || new Date().toISOString(),
      deletedBy: exp.deletedBy || '07711370408',
      deletedById: 'admin_main',
      deleteReason: exp.deleteReason || '',
      originalData: exp,
    });
  });

  return items.sort((a, b) =>
    String(b.deletedAt || '').localeCompare(String(a.deletedAt || ''))
  );
}

// Immediately purge old Turn 1 cached demo key from browser storage
try {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem('munjiz_demo_data_v1');
  }
} catch {
  // ignore
}

// User's own Firebase project configuration (munjez-e8163)
const USER_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAXFLjZHw-wKidPr3vtaw5Xem2KJAXbFGU',
  authDomain: 'munjez-e8163.firebaseapp.com',
  projectId: 'munjez-e8163',
  storageBucket: 'munjez-e8163.firebasestorage.app',
  messagingSenderId: '639975763735',
  appId: '1:639975763735:web:cf48a51cc1cecf53615152',
  measurementId: 'G-H1FW030ESR',
  firestoreDatabaseId: '(default)',
};

// Resolve Firebase configuration (VITE_FIREBASE_* env vars for Vercel override default config)
function resolveFirebaseConfig() {
  const envKey = import.meta.env?.VITE_FIREBASE_API_KEY;
  if (envKey) {
    return {
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: import.meta.env.VITE_FIREBASE_APP_ID,
      measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || '',
      firestoreDatabaseId: import.meta.env.VITE_FIREBASE_DATABASE_ID || '(default)',
    };
  }
  return USER_FIREBASE_CONFIG;
}

const resolvedConfig = resolveFirebaseConfig();

// Purge stale local caches once when switching Firebase projects (e.g., to munjez-e8163)
try {
  if (typeof window !== 'undefined' && window.localStorage && resolvedConfig?.projectId) {
    const prevProject = window.localStorage.getItem(STORAGE_KEYS.activeProject);
    if (prevProject !== resolvedConfig.projectId) {
      window.localStorage.removeItem(STORAGE_KEYS.demoData);
      window.localStorage.removeItem(STORAGE_KEYS.legacyCleaned);
      window.localStorage.removeItem('munjiz_demo_data_v1');
      window.localStorage.setItem(STORAGE_KEYS.activeProject, resolvedConfig.projectId);
    }
  }
} catch {
  // ignore
}

let app = null;
let db = null;
let auth = null;
let analytics = null;
let dataMode = 'demo';

if (resolvedConfig) {
  try {
    app = initializeApp(resolvedConfig);
    db = getFirestore(app, resolvedConfig.firestoreDatabaseId || '(default)');
    auth = getAuth(app);
    dataMode = 'firebase';
    if (typeof window !== 'undefined' && resolvedConfig.measurementId) {
      isAnalyticsSupported()
        .then((supported) => {
          if (supported && app) {
            analytics = getAnalytics(app);
          }
        })
        .catch(() => {
          // Ignore analytics errors in restricted iframes, offline mode, or ad blockers
        });
    }
  } catch (err) {
    console.warn('Firebase init failed, switching to Demo mode:', err);
    dataMode = 'demo';
  }
}

export { analytics };

export function getDataMode() {
  return dataMode;
}

export function isFirebaseActive() {
  return dataMode === 'firebase' && db !== null;
}

export function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid ?? null,
      email: auth?.currentUser?.email ?? null,
      emailVerified: auth?.currentUser?.emailVerified ?? null,
      isAnonymous: auth?.currentUser?.isAnonymous ?? null,
      tenantId: auth?.currentUser?.tenantId ?? null,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  return new Error(JSON.stringify(errInfo));
}

// Validate connection at boot as recommended by Firebase integration guidance
export async function testConnection() {
  if (!isFirebaseActive()) return false;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore client is offline — using local queue until online.');
    }
    return false;
  }
}

// ---------- Local / Demo Storage Helpers ----------
function readDemoStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.demoData);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.accounts) && Array.isArray(parsed.collections)) {
        parsed.accounts = parsed.accounts.filter((a) => !isLegacySeedAccount(a));
        parsed.collections = parsed.collections.filter((x) => !isLegacySeedDoc(x));
        parsed.auditLogs = Array.isArray(parsed.auditLogs)
          ? parsed.auditLogs.filter((x) => !isLegacySeedDoc(x))
          : [];
        parsed.handovers = Array.isArray(parsed.handovers)
          ? parsed.handovers.filter((x) => !isLegacySeedDoc(x))
          : [];
        parsed.reports = Array.isArray(parsed.reports)
          ? parsed.reports.filter((x) => !isLegacySeedDoc(x))
          : [];
        parsed.externalExpenses = Array.isArray(parsed.externalExpenses)
          ? parsed.externalExpenses.filter((x) => !isLegacySeedDoc(x))
          : [];
        parsed.notifications = Array.isArray(parsed.notifications)
          ? parsed.notifications.filter((x) => !isLegacySeedDoc(x))
          : [];
        parsed.alerts = Array.isArray(parsed.alerts)
          ? parsed.alerts.filter((x) => !isLegacySeedDoc(x))
          : [];
        parsed.trashItems = Array.isArray(parsed.trashItems)
          ? parsed.trashItems
          : [];
        const presetAdmin = PRESET_ACCOUNTS.find((a) => a.id === 'admin_main');
        if (presetAdmin) {
          const hasAdmin = parsed.accounts.some((a) => a.id === 'admin_main');
          if (!hasAdmin) {
            parsed.accounts.push(presetAdmin);
          } else {
            parsed.accounts = parsed.accounts.map((a) => {
              if (a.id === 'admin_main' && !a.passwordHash && !a.password) {
                const { pin: _oldPin, ...rest } = a;
                return {
                  ...rest,
                  phone: presetAdmin.phone,
                  passwordHash: presetAdmin.passwordHash,
                };
              }
              return a;
            });
          }
        }
        return parsed;
      }
    }
  } catch {
    // Fallback to seed
  }
  const seeded = buildSeedData();
  writeDemoStore(seeded);
  return seeded;
}

function writeDemoStore(store) {
  try {
    localStorage.setItem(STORAGE_KEYS.demoData, JSON.stringify(store));
  } catch {
    // Storage quota guard
  }
}

const demoListeners = new Set();
function notifyDemoListeners() {
  const snap = readDemoStore();
  demoListeners.forEach((fn) => fn(snap));
}

// ---------- Offline Pending Queue ----------
export function getPendingQueue() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.pendingQueue);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePendingQueue(queue) {
  try {
    localStorage.setItem(STORAGE_KEYS.pendingQueue, JSON.stringify(queue));
  } catch {
    // ignore
  }
}

function enqueuePending(item) {
  const queue = getPendingQueue();
  queue.push(item);
  savePendingQueue(queue);
  return queue.length;
}

// ---------- Session Persistence ----------
export function getSavedSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.sessionUser);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveSession(account) {
  try {
    if (account) {
      const safe = {
        id: account.id,
        name: account.name,
        role: account.role,
        title: account.title || '',
        phone: account.phone,
        active: account.active,
      };
      localStorage.setItem(STORAGE_KEYS.sessionUser, JSON.stringify(safe));
    } else {
      localStorage.removeItem(STORAGE_KEYS.sessionUser);
    }
  } catch {
    // ignore
  }
}

// ---------- Seed Firestore Once (Guarded by Sentinel Doc) ----------
let seedingPromise = null;
export async function ensureSeeded() {
  if (!isFirebaseActive()) {
    readDemoStore();
    return;
  }
  if (seedingPromise) return seedingPromise;

  seedingPromise = (async () => {
    try {
      const metaRef = doc(db, 'meta', 'seed_v1');
      const metaSnap = await getDoc(metaRef);
      if (metaSnap.exists()) return;

      const batch = writeBatch(db);
      const adminMain = PRESET_ACCOUNTS[0];
      if (adminMain) {
        batch.set(doc(db, 'accounts', adminMain.id), {
          id: adminMain.id,
          name: adminMain.name,
          role: adminMain.role,
          title: adminMain.title || '',
          phone: adminMain.phone,
          passwordHash: adminMain.passwordHash,
          active: adminMain.active,
        });
      }

      batch.set(metaRef, {
        seeded: true,
        seededAt: new Date().toISOString(),
      });

      await batch.commit();
    } catch (error) {
      // Do not break the app if Firestore is temporarily offline or blocked
      handleFirestoreError(error, OperationType.WRITE, 'meta/seed_v1');
    } finally {
      seedingPromise = null;
    }
  })();

  return seedingPromise;
}

// One-time best-effort cleanup of deletable legacy Turn 1 sample docs (only for legacy project)
async function cleanupLegacySeedDocsOnce() {
  if (!isFirebaseActive() || !navigator.onLine) return;
  if (resolvedConfig?.projectId === 'munjez-e8163') return;
  try {
    if (localStorage.getItem(STORAGE_KEYS.legacyCleaned) === '1') return;
    localStorage.setItem(STORAGE_KEYS.legacyCleaned, '1');
  } catch {
    return;
  }
  const deletables = [
    ...Array.from(LEGACY_SEED_ACCOUNT_IDS).map((id) => ['accounts', id]),
    ['external_expenses', 'exp_seed_1'],
    ['external_expenses', 'exp_seed_2'],
    ['alerts', 'alr_seed_1'],
  ];
  await Promise.allSettled(
    deletables.map(([colName, docId]) => deleteDoc(doc(db, colName, docId)).catch(() => {}))
  );
}

// ---------- Secure Secret Hashing (SHA-256 via Web Crypto) ----------
async function hashSecret(secret) {
  const value = String(secret || '');
  if (!value) return '';
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return value;
}

// ---------- Authentication (Phone + Strong Password for admin / PIN for others, No Sign-Up) ----------
export async function loginWithPhonePin(phoneInput, secretInput) {
  const cleanPhone = normalizeDigits(phoneInput).replace(/\D/g, '');
  const rawSecret = String(secretInput || '').trim();

  if (!cleanPhone || !rawSecret) {
    return {
      ok: false,
      error: 'يرجى إدخال رقم الهاتف وكلمة المرور أو رمز PIN.',
    };
  }

  let accountsList = [];

  if (isFirebaseActive() && navigator.onLine) {
    try {
      const snap = await getDocs(collection(db, 'accounts'));
      if (!snap.empty) {
        accountsList = snap.docs.map((d) => normalizeDoc(d));
      } else {
        await ensureSeeded().catch(() => {});
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'accounts');
      accountsList = [];
    }
  } else if (!isFirebaseActive()) {
    accountsList = readDemoStore().accounts || [];
  }

  let found = accountsList
    .filter((acc) => !isLegacySeedAccount(acc) && !isSoftDeletedDoc(acc))
    .find((acc) => {
      const accPhone = normalizeDigits(acc.phone).replace(/\D/g, '');
      return accPhone === cleanPhone && acc.active !== false;
    });

  // Allow preset admin_main (07711370408) if existing remote Firestore doc still holds legacy phone
  const presetAdmin = PRESET_ACCOUNTS.find((a) => a.id === 'admin_main');
  if (!found && presetAdmin && cleanPhone === presetAdmin.phone) {
    found = presetAdmin;
  }

  if (!found) {
    return {
      ok: false,
      error: 'رقم الهاتف أو بيانات الدخول غير صحيحة.',
    };
  }

  let isValid = false;
  if (found.role === 'admin') {
    const inputHash = await hashSecret(rawSecret);
    if (found.passwordHash && found.passwordHash === inputHash) {
      isValid = true;
    } else if (found.password && found.password === rawSecret) {
      isValid = true;
    } else if (
      found.id === 'admin_main' &&
      !found.passwordHash &&
      !found.password &&
      presetAdmin?.passwordHash === inputHash
    ) {
      // Legacy Firestore doc migrated logically to new admin passwordHash
      isValid = true;
      found = { ...found, phone: presetAdmin.phone, passwordHash: presetAdmin.passwordHash };
    }
  } else {
    const cleanPin = normalizeDigits(rawSecret).replace(/\D/g, '');
    if (cleanPin.length >= 4) {
      const inputPinHash = await hashSecret(cleanPin);
      if (found.pinHash && found.pinHash === inputPinHash) {
        isValid = true;
      } else if (found.pin && String(found.pin) === cleanPin) {
        isValid = true;
      }
    }
  }

  if (!isValid) {
    return {
      ok: false,
      error: 'رقم الهاتف أو بيانات الدخول غير صحيحة.',
    };
  }

  saveSession(found);
  return { ok: true, account: found };
}

// ---------- Real-Time Subscriptions ----------
export function subscribeToAppData({ onUpdate, onError, onModeChange }) {
  const unsubscribers = [];
  let state = {
    accounts: PRESET_ACCOUNTS,
    collections: [],
    auditLogs: [],
    handovers: [],
    reports: [],
    externalExpenses: [],
    notifications: [],
    alerts: [],
    trashItems: [],
    loading: true,
    error: null,
  };

  const emit = () => {
    // Merge any pending offline queue items so the user always sees their submissions
    const pending = getPendingQueue();
    const pendingCollections = [];
    const pendingHandovers = [];
    const pendingReports = [];

    pending.forEach((item) => {
      if (item.type === 'addCollection') {
        pendingCollections.push({ ...item.payload, _pending: true });
      } else if (item.type === 'addHandover') {
        pendingHandovers.push({ ...item.payload, _pending: true });
      } else if (item.type === 'addReport') {
        pendingReports.push({ ...item.payload, _pending: true });
      }
    });

    const colMap = new Map();
    state.collections.forEach((c) => colMap.set(c.id, c));
    pendingCollections.forEach((c) => colMap.set(c.id, c));
    // Apply pending edits optimistically
    pending.forEach((item) => {
      if (item.type === 'updateCollection' && item.payload?.updatedEntry) {
        const ue = item.payload.updatedEntry;
        colMap.set(ue.id, { ...ue, _pending: true });
      }
    });

    const hndMap = new Map();
    state.handovers.forEach((h) => hndMap.set(h.id, h));
    pendingHandovers.forEach((h) => hndMap.set(h.id, h));

    const repMap = new Map();
    state.reports.forEach((r) => repMap.set(r.id, r));
    pendingReports.forEach((r) => repMap.set(r.id, r));

    const allAccounts = state.accounts || [];
    const allCollections = Array.from(colMap.values());
    const allHandovers = Array.from(hndMap.values());
    const allExternalExpenses = state.externalExpenses || [];

    const trashItems = buildTrashItemsFromDocs({
      accounts: allAccounts,
      collections: allCollections,
      handovers: allHandovers,
      externalExpenses: allExternalExpenses,
    });

    const accounts = allAccounts.filter((a) => !isSoftDeletedDoc(a));
    const collections = sortByNewest(
      allCollections.filter((c) => !isSoftDeletedDoc(c)),
      ['createdAt', 'updatedAt', 'date']
    );
    const handovers = sortByNewest(
      allHandovers.filter((h) => !isSoftDeletedDoc(h)),
      ['submittedAt', 'createdAt', 'date']
    );
    const reports = sortByNewest(Array.from(repMap.values()), ['createdAt', 'date']);
    const externalExpenses = sortByNewest(
      allExternalExpenses.filter((e) => !isSoftDeletedDoc(e)),
      ['createdAt', 'updatedAt', 'date']
    );

    onUpdate({
      ...state,
      accounts,
      collections,
      handovers,
      reports,
      externalExpenses,
      trashItems,
      mode: dataMode,
    });
  };

  if (!isFirebaseActive()) {
    onModeChange?.('demo');
    const applyDemo = (snap) => {
      state = {
        ...snap,
        loading: false,
        error: null,
      };
      emit();
    };
    applyDemo(readDemoStore());
    demoListeners.add(applyDemo);
    return () => demoListeners.delete(applyDemo);
  }

  onModeChange?.('firebase');

  // Seed once silently (do not block initial listeners)
  ensureSeeded().catch(() => {
    // If seeding fails (e.g., offline), listeners still handle cache
  });

  const handleFallbackOrError = (err, path) => {
    const wrapped = handleFirestoreError(err, OperationType.LIST, path);
    state = {
      ...state,
      loading: false,
      error: wrapped.message || 'تعذّر قراءة البيانات من Firestore.',
    };
    emit();
    onError?.(wrapped.message);
  };

  // Attempt one-time cleanup of deletable legacy Turn 1 sample docs
  cleanupLegacySeedDocsOnce().catch(() => {});

  // Real-time listeners without restrictive where/limit filters so no newly added or legacy doc is ever dropped
  unsubscribers.push(
    onSnapshot(
      collection(db, 'accounts'),
      (snap) => {
        const cleanAccounts = snap.docs
          .map((d) => normalizeDoc(d))
          .filter((a) => !isLegacySeedAccount(a));
        state.accounts = cleanAccounts;
        emit();
      },
      (err) => handleFallbackOrError(err, 'accounts')
    )
  );

  unsubscribers.push(
    onSnapshot(
      collection(db, 'collections'),
      (snap) => {
        state.collections = snap.docs
          .map((d) => normalizeDoc(d))
          .filter((x) => !isLegacySeedDoc(x));
        state.loading = false;
        emit();
      },
      (err) => handleFallbackOrError(err, 'collections')
    )
  );

  unsubscribers.push(
    onSnapshot(
      collection(db, 'audit_logs'),
      (snap) => {
        state.auditLogs = sortByNewest(
          snap.docs.map((d) => normalizeDoc(d)).filter((x) => !isLegacySeedDoc(x)),
          ['editedAt', 'createdAt']
        );
        emit();
      },
      (err) => handleFallbackOrError(err, 'audit_logs')
    )
  );

  unsubscribers.push(
    onSnapshot(
      collection(db, 'handovers'),
      (snap) => {
        state.handovers = snap.docs
          .map((d) => normalizeDoc(d))
          .filter((x) => !isLegacySeedDoc(x));
        emit();
      },
      (err) => handleFallbackOrError(err, 'handovers')
    )
  );

  unsubscribers.push(
    onSnapshot(
      collection(db, 'reports'),
      (snap) => {
        state.reports = snap.docs
          .map((d) => normalizeDoc(d))
          .filter((x) => !isLegacySeedDoc(x));
        emit();
      },
      (err) => handleFallbackOrError(err, 'reports')
    )
  );

  unsubscribers.push(
    onSnapshot(
      collection(db, 'external_expenses'),
      (snap) => {
        state.externalExpenses = sortByNewest(
          snap.docs.map((d) => normalizeDoc(d)).filter((x) => !isLegacySeedDoc(x)),
          ['createdAt', 'updatedAt', 'date']
        );
        emit();
      },
      (err) => handleFallbackOrError(err, 'external_expenses')
    )
  );

  unsubscribers.push(
    onSnapshot(
      collection(db, 'notifications'),
      (snap) => {
        state.notifications = sortByNewest(
          snap.docs.map((d) => normalizeDoc(d)).filter((x) => !isLegacySeedDoc(x)),
          ['createdAt']
        );
        emit();
      },
      (err) => handleFallbackOrError(err, 'notifications')
    )
  );

  unsubscribers.push(
    onSnapshot(
      collection(db, 'alerts'),
      (snap) => {
        state.alerts = sortByNewest(
          snap.docs.map((d) => normalizeDoc(d)).filter((x) => !isLegacySeedDoc(x)),
          ['createdAt']
        );
        emit();
      },
      (err) => handleFallbackOrError(err, 'alerts')
    )
  );

  // Also refresh when pending queue flushes
  const queueHandler = () => emit();
  window.addEventListener('munjiz-queue-updated', queueHandler);

  return () => {
    unsubscribers.forEach((u) => u());
    window.removeEventListener('munjiz-queue-updated', queueHandler);
  };
}

function triggerQueueEvent() {
  window.dispatchEvent(new CustomEvent('munjiz-queue-updated'));
}

// ---------- Sanitizers / Payload Builders ----------
function buildCollectionDoc({
  collector,
  housesCount,
  actualAmount,
  collectionMode,
  partner,
  date,
  hasException,
  exceptionReason,
  citizenPhone,
  citizenAddress,
}) {
  const safeHouses = Math.max(0, Math.floor(Number(housesCount) || 0));
  const expectedAmount = safeHouses * HOUSE_FEE_IQD;
  const safeActual = Math.max(0, Math.round(Number(actualAmount) || 0));
  const shortageAmount = expectedAmount - safeActual;
  const mode = collectionMode === 'pair' && partner ? 'pair' : 'solo';
  const now = new Date().toISOString();

  return {
    id: generateId('col'),
    collectorId: collector.id,
    collectorName: sanitizeStr(collector.name, 100),
    collectionMode: mode,
    partnerId: mode === 'pair' ? partner.id : '',
    partnerName: mode === 'pair' ? sanitizeStr(partner.name, 100) : '',
    date: date || todayISO(),
    housesCount: safeHouses,
    expectedAmount,
    actualAmount: safeActual,
    shortageAmount,
    hasException: Boolean(hasException || shortageAmount > 0),
    exceptionReason: sanitizeStr(exceptionReason, 500),
    citizenPhone: sanitizeStr(normalizeDigits(citizenPhone || ''), 30),
    citizenAddress: sanitizeStr(citizenAddress, 300),
    isEdited: false,
    editCount: 0,
    lastEditedAt: '',
    lastEditedBy: '',
    createdAt: now,
    updatedAt: now,
  };
}

// ---------- Notification Helper ----------
function buildNotification({ type, title, message, actorId, actorName, relatedId = '' }) {
  return {
    id: generateId('ntf'),
    type,
    title: sanitizeStr(title, 200),
    message: sanitizeStr(message, 600),
    actorId: sanitizeStr(actorId, 64),
    actorName: sanitizeStr(actorName, 100),
    relatedId: sanitizeStr(relatedId, 128),
    createdAt: new Date().toISOString(),
    isRead: false,
  };
}

function formatIQDShort(n) {
  return `${Math.round(Number(n) || 0).toLocaleString('en-US')} د.ع`;
}

// ---------- CRUD Actions with Offline Queue Support ----------
export async function addCollectionEntry(input) {
  const entry = buildCollectionDoc(input);
  const modeLabel =
    entry.collectionMode === 'pair' ? `مع ${entry.partnerName}` : 'لوحده';
  const notif = buildNotification({
    type: 'collection_add',
    title: 'إدخال جباية جديد',
    message: `سجّل ${entry.collectorName} مبلغ ${formatIQDShort(entry.actualAmount)} (${entry.housesCount} منزل · ${modeLabel}).`,
    actorId: entry.collectorId,
    actorName: entry.collectorName,
    relatedId: entry.id,
  });

  if (!isFirebaseActive()) {
    const store = readDemoStore();
    store.collections.unshift(entry);
    store.notifications.unshift(notif);
    writeDemoStore(store);
    notifyDemoListeners();
    return { status: 'synced', entry };
  }

  if (!navigator.onLine) {
    enqueuePending({
      id: generateId('q'),
      type: 'addCollection',
      payload: entry,
      createdAt: new Date().toISOString(),
    });
    triggerQueueEvent();
    return { status: 'queued', entry };
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'collections', entry.id), entry);
    batch.set(doc(db, 'notifications', notif.id), notif);
    await batch.commit();
    return { status: 'synced', entry };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `collections/${entry.id}`);
    enqueuePending({
      id: generateId('q'),
      type: 'addCollection',
      payload: entry,
      createdAt: new Date().toISOString(),
    });
    triggerQueueEvent();
    return { status: 'queued', entry };
  }
}

export async function updateCollectionWithAudit({
  existingEntry,
  editor,
  housesCount,
  actualAmount,
  collectionMode,
  partner,
  hasException,
  exceptionReason,
  citizenPhone,
  citizenAddress,
  editReason,
}) {
  const safeHouses = Math.max(0, Math.floor(Number(housesCount) || 0));
  const expectedAmount = safeHouses * HOUSE_FEE_IQD;
  const safeActual = Math.max(0, Math.round(Number(actualAmount) || 0));
  const shortageAmount = expectedAmount - safeActual;
  const mode = collectionMode === 'pair' && partner ? 'pair' : 'solo';
  const now = new Date().toISOString();

  const updatedEntry = {
    ...existingEntry,
    collectionMode: mode,
    partnerId: mode === 'pair' ? partner.id : '',
    partnerName: mode === 'pair' ? sanitizeStr(partner.name, 100) : '',
    housesCount: safeHouses,
    expectedAmount,
    actualAmount: safeActual,
    shortageAmount,
    hasException: Boolean(hasException || shortageAmount > 0),
    exceptionReason: sanitizeStr(exceptionReason, 500),
    citizenPhone: sanitizeStr(normalizeDigits(citizenPhone || ''), 30),
    citizenAddress: sanitizeStr(citizenAddress, 300),
    isEdited: true,
    editCount: (existingEntry.editCount || 0) + 1,
    lastEditedAt: now,
    lastEditedBy: sanitizeStr(editor.name, 100),
    updatedAt: now,
  };
  delete updatedEntry._pending;

  const auditLog = {
    id: generateId('aud'),
    collectionId: existingEntry.id,
    editorId: editor.id,
    editorName: sanitizeStr(editor.name, 100),
    editedAt: now,
    oldHousesCount: existingEntry.housesCount,
    newHousesCount: safeHouses,
    oldExpectedAmount: existingEntry.expectedAmount,
    newExpectedAmount: expectedAmount,
    oldActualAmount: existingEntry.actualAmount,
    newActualAmount: safeActual,
    oldCollectionMode: existingEntry.collectionMode,
    newCollectionMode: mode,
    oldPartnerName: existingEntry.partnerName || '',
    newPartnerName: mode === 'pair' ? sanitizeStr(partner.name, 100) : '',
    editReason: sanitizeStr(editReason, 500),
  };

  const editNotif = buildNotification({
    type: 'collection_edit',
    title: 'تعديل إدخال جباية',
    message: `عدّل ${editor.name} المبلغ من ${formatIQDShort(existingEntry.actualAmount)} إلى ${formatIQDShort(safeActual)} (${safeHouses} منزل).`,
    actorId: editor.id,
    actorName: editor.name,
    relatedId: updatedEntry.id,
  });

  if (!isFirebaseActive()) {
    const store = readDemoStore();
    store.collections = store.collections.map((c) =>
      c.id === updatedEntry.id ? updatedEntry : c
    );
    store.auditLogs.unshift(auditLog);
    store.notifications.unshift(editNotif);
    writeDemoStore(store);
    notifyDemoListeners();
    return { status: 'synced', updatedEntry, auditLog };
  }

  if (!navigator.onLine) {
    enqueuePending({
      id: generateId('q'),
      type: 'updateCollection',
      payload: { updatedEntry, auditLog },
      createdAt: now,
    });
    triggerQueueEvent();
    return { status: 'queued', updatedEntry, auditLog };
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'collections', updatedEntry.id), updatedEntry);
    batch.set(doc(db, 'audit_logs', auditLog.id), auditLog);
    batch.set(doc(db, 'notifications', editNotif.id), editNotif);
    await batch.commit();
    return { status: 'synced', updatedEntry, auditLog };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `collections/${updatedEntry.id}`);
    enqueuePending({
      id: generateId('q'),
      type: 'updateCollection',
      payload: { updatedEntry, auditLog },
      createdAt: now,
    });
    triggerQueueEvent();
    return { status: 'queued', updatedEntry, auditLog };
  }
}

export async function addHandoverEntry({ collector, amount, note }) {
  const now = new Date().toISOString();
  const entry = {
    id: generateId('hnd'),
    collectorId: collector.id,
    collectorName: sanitizeStr(collector.name, 100),
    amount: Math.max(0, Math.round(Number(amount) || 0)),
    note: sanitizeStr(note, 500) || 'تم تسليم المبلغ إلى الإدارة',
    date: todayISO(),
    submittedAt: now,
    status: 'pending',
    confirmedBy: '',
    confirmedAt: '',
  };

  const handoverNotif = buildNotification({
    type: 'handover',
    title: 'تسليم مبلغ جديد',
    message: `سجّل ${entry.collectorName} تسليم مبلغ ${formatIQDShort(entry.amount)} — ${entry.note}`,
    actorId: entry.collectorId,
    actorName: entry.collectorName,
    relatedId: entry.id,
  });

  if (!isFirebaseActive()) {
    const store = readDemoStore();
    store.handovers.unshift(entry);
    store.notifications.unshift(handoverNotif);
    writeDemoStore(store);
    notifyDemoListeners();
    return { status: 'synced', entry };
  }

  if (!navigator.onLine) {
    enqueuePending({
      id: generateId('q'),
      type: 'addHandover',
      payload: entry,
      createdAt: now,
    });
    triggerQueueEvent();
    return { status: 'queued', entry };
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'handovers', entry.id), entry);
    batch.set(doc(db, 'notifications', handoverNotif.id), handoverNotif);
    await batch.commit();
    return { status: 'synced', entry };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `handovers/${entry.id}`);
    enqueuePending({
      id: generateId('q'),
      type: 'addHandover',
      payload: entry,
      createdAt: now,
    });
    triggerQueueEvent();
    return { status: 'queued', entry };
  }
}

export async function confirmHandoverStatus({ handoverId, adminName }) {
  const now = new Date().toISOString();
  if (!isFirebaseActive()) {
    const store = readDemoStore();
    store.handovers = store.handovers.map((h) =>
      h.id === handoverId
        ? { ...h, status: 'confirmed', confirmedBy: adminName, confirmedAt: now }
        : h
    );
    writeDemoStore(store);
    notifyDemoListeners();
    return;
  }

  try {
    await updateDoc(doc(db, 'handovers', handoverId), {
      status: 'confirmed',
      confirmedBy: sanitizeStr(adminName, 100),
      confirmedAt: now,
    });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `handovers/${handoverId}`);
  }
}

export async function addFieldReport({ collector, message }) {
  const now = new Date().toISOString();
  const entry = {
    id: generateId('rep'),
    collectorId: collector.id,
    collectorName: sanitizeStr(collector.name, 100),
    message: sanitizeStr(message, 1500),
    date: todayISO(),
    createdAt: now,
    isRead: false,
  };

  const reportNotif = buildNotification({
    type: 'report',
    title: 'بلاغ حالة ميدانية جديد',
    message: `${entry.collectorName}: ${entry.message.slice(0, 180)}`,
    actorId: entry.collectorId,
    actorName: entry.collectorName,
    relatedId: entry.id,
  });

  if (!isFirebaseActive()) {
    const store = readDemoStore();
    store.reports.unshift(entry);
    store.notifications.unshift(reportNotif);
    writeDemoStore(store);
    notifyDemoListeners();
    return { status: 'synced', entry };
  }

  if (!navigator.onLine) {
    enqueuePending({
      id: generateId('q'),
      type: 'addReport',
      payload: entry,
      createdAt: now,
    });
    triggerQueueEvent();
    return { status: 'queued', entry };
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'reports', entry.id), entry);
    batch.set(doc(db, 'notifications', reportNotif.id), reportNotif);
    await batch.commit();
    return { status: 'synced', entry };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reports/${entry.id}`);
    enqueuePending({
      id: generateId('q'),
      type: 'addReport',
      payload: entry,
      createdAt: now,
    });
    triggerQueueEvent();
    return { status: 'queued', entry };
  }
}

export async function markReportRead(reportId) {
  if (!isFirebaseActive()) {
    const store = readDemoStore();
    store.reports = store.reports.map((r) =>
      r.id === reportId ? { ...r, isRead: true } : r
    );
    writeDemoStore(store);
    notifyDemoListeners();
    return;
  }

  try {
    await updateDoc(doc(db, 'reports', reportId), { isRead: true });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `reports/${reportId}`);
  }
}

// ---------- Admin-Only External Expenses ----------
export async function saveExternalExpense({ id, description, amount, date, notes, adminName }) {
  const now = new Date().toISOString();
  const safeId = id || generateId('exp');
  const payload = {
    id: safeId,
    description: sanitizeStr(description, 300),
    amount: Math.max(0, Math.round(Number(amount) || 0)),
    date: date || todayISO(),
    notes: sanitizeStr(notes, 1000),
    createdBy: sanitizeStr(adminName, 100),
    createdAt: id ? undefined : now,
    updatedAt: now,
  };

  if (!isFirebaseActive()) {
    const store = readDemoStore();
    const exists = store.externalExpenses.find((e) => e.id === safeId);
    if (exists) {
      store.externalExpenses = store.externalExpenses.map((e) =>
        e.id === safeId
          ? { ...e, ...payload, createdAt: e.createdAt, createdBy: e.createdBy }
          : e
      );
    } else {
      store.externalExpenses.unshift({ ...payload, createdAt: now });
    }
    writeDemoStore(store);
    notifyDemoListeners();
    return;
  }

  try {
    if (id) {
      await updateDoc(doc(db, 'external_expenses', safeId), {
        description: payload.description,
        amount: payload.amount,
        date: payload.date,
        notes: payload.notes,
        updatedAt: now,
      });
    } else {
      await setDoc(doc(db, 'external_expenses', safeId), {
        ...payload,
        createdAt: now,
      });
    }
  } catch (err) {
    throw handleFirestoreError(err, OperationType.WRITE, `external_expenses/${safeId}`);
  }
}

export async function deleteExternalExpense(id) {
  if (!isFirebaseActive()) {
    const store = readDemoStore();
    store.externalExpenses = store.externalExpenses.filter((e) => e.id !== id);
    writeDemoStore(store);
    notifyDemoListeners();
    return;
  }

  try {
    await deleteDoc(doc(db, 'external_expenses', id));
  } catch (err) {
    throw handleFirestoreError(err, OperationType.DELETE, `external_expenses/${id}`);
  }
}

// ---------- Flush Offline Pending Queue When Back Online ----------
export async function flushPendingQueue() {
  if (!isFirebaseActive() || !navigator.onLine) return 0;
  const queue = getPendingQueue();
  if (queue.length === 0) return 0;

  const remaining = [];
  let flushedCount = 0;

  for (const item of queue) {
    try {
      if (item.type === 'addCollection') {
        const modeLabel =
          item.payload.collectionMode === 'pair'
            ? `مع ${item.payload.partnerName}`
            : 'لوحده';
        const n = buildNotification({
          type: 'collection_add',
          title: 'إدخال جباية جديد (متزامن)',
          message: `سجّل ${item.payload.collectorName} مبلغ ${formatIQDShort(item.payload.actualAmount)} (${item.payload.housesCount} منزل · ${modeLabel}).`,
          actorId: item.payload.collectorId,
          actorName: item.payload.collectorName,
          relatedId: item.payload.id,
        });
        const batch = writeBatch(db);
        batch.set(doc(db, 'collections', item.payload.id), item.payload);
        batch.set(doc(db, 'notifications', n.id), n);
        await batch.commit();
        flushedCount++;
      } else if (item.type === 'updateCollection') {
        const n = buildNotification({
          type: 'collection_edit',
          title: 'تعديل إدخال جباية (متزامن)',
          message: `عدّل ${item.payload.auditLog.editorName} المبلغ إلى ${formatIQDShort(item.payload.updatedEntry.actualAmount)}.`,
          actorId: item.payload.auditLog.editorId,
          actorName: item.payload.auditLog.editorName,
          relatedId: item.payload.updatedEntry.id,
        });
        const batch = writeBatch(db);
        batch.set(
          doc(db, 'collections', item.payload.updatedEntry.id),
          item.payload.updatedEntry
        );
        batch.set(doc(db, 'audit_logs', item.payload.auditLog.id), item.payload.auditLog);
        batch.set(doc(db, 'notifications', n.id), n);
        await batch.commit();
        flushedCount++;
      } else if (item.type === 'addHandover') {
        const n = buildNotification({
          type: 'handover',
          title: 'تسليم مبلغ جديد (متزامن)',
          message: `سجّل ${item.payload.collectorName} تسليم مبلغ ${formatIQDShort(item.payload.amount)} — ${item.payload.note}`,
          actorId: item.payload.collectorId,
          actorName: item.payload.collectorName,
          relatedId: item.payload.id,
        });
        const batch = writeBatch(db);
        batch.set(doc(db, 'handovers', item.payload.id), item.payload);
        batch.set(doc(db, 'notifications', n.id), n);
        await batch.commit();
        flushedCount++;
      } else if (item.type === 'addReport') {
        const n = buildNotification({
          type: 'report',
          title: 'بلاغ حالة ميدانية (متزامن)',
          message: `${item.payload.collectorName}: ${String(item.payload.message || '').slice(0, 180)}`,
          actorId: item.payload.collectorId,
          actorName: item.payload.collectorName,
          relatedId: item.payload.id,
        });
        const batch = writeBatch(db);
        batch.set(doc(db, 'reports', item.payload.id), item.payload);
        batch.set(doc(db, 'notifications', n.id), n);
        await batch.commit();
        flushedCount++;
      }
    } catch {
      remaining.push(item);
    }
  }

  savePendingQueue(remaining);
  triggerQueueEvent();
  return flushedCount;
}

// ---------- Admin Account Management CRUD ----------
function getDefaultTitleForRole(role) {
  switch (role) {
    case 'owner':
      return 'المؤسس';
    case 'manager':
      return 'الإدارة';
    case 'admin':
      return 'مدير النظام';
    case 'collector':
    default:
      return 'جابي';
  }
}

export async function saveAccount({
  id,
  name,
  phone,
  pin = '',
  password = '',
  role,
  title,
  active = true,
}) {
  const cleanPhone = normalizeDigits(phone).replace(/\D/g, '');
  const safeRole = ['collector', 'manager', 'owner', 'admin'].includes(role)
    ? role
    : 'collector';
  const safeId =
    id ||
    generateId(safeRole === 'collector' ? 'collector' : 'mgmt');

  const base = {
    id: safeId,
    name: sanitizeStr(name, 100),
    role: safeRole,
    title: sanitizeStr(title || getDefaultTitleForRole(safeRole), 100),
    phone: cleanPhone,
    active: Boolean(active),
  };

  if (safeRole === 'admin') {
    const rawPassword = String(password || '').trim();
    const newHash = rawPassword ? await hashSecret(rawPassword) : '';
    const store = !isFirebaseActive() ? readDemoStore() : null;
    const existingLocal = store?.accounts?.find((a) => a.id === safeId);

    const payload = {
      ...base,
      ...(newHash
        ? { passwordHash: newHash }
        : existingLocal?.passwordHash
          ? { passwordHash: existingLocal.passwordHash }
          : existingLocal?.pin
            ? { pin: existingLocal.pin }
            : {}),
    };

    if (!isFirebaseActive()) {
      const exists = Boolean(existingLocal);
      if (exists) {
        store.accounts = store.accounts.map((a) =>
          a.id === safeId ? { ...a, ...payload, password: '' } : a
        );
      } else {
        store.accounts.push(payload);
      }
      writeDemoStore(store);
      notifyDemoListeners();
      return payload;
    }

    try {
      const updateData = {
        name: base.name,
        phone: base.phone,
        role: base.role,
        title: base.title,
        active: base.active,
      };
      if (newHash) {
        updateData.passwordHash = newHash;
      }
      if (id) {
        await updateDoc(doc(db, 'accounts', safeId), updateData);
      } else {
        await setDoc(doc(db, 'accounts', safeId), payload);
      }
      return payload;
    } catch (err) {
      throw handleFirestoreError(err, OperationType.WRITE, `accounts/${safeId}`);
    }
  }

  // Non-admin roles: PIN-based credential
  const cleanPin = normalizeDigits(pin).replace(/\D/g, '').slice(0, 6);
  const newPinHash = cleanPin ? await hashSecret(cleanPin) : '';

  // Keep local/demo store rich with pinHash; keep Firestore payload strictly aligned with deployed accounts rules
  if (!isFirebaseActive()) {
    const store = readDemoStore();
    const exists = store.accounts.find((a) => a.id === safeId);
    if (exists) {
      const keepPin = cleanPin || exists.pin || '';
      const keepHash = newPinHash || exists.pinHash || '';
      const merged = {
        ...base,
        pin: keepPin,
        ...(keepHash ? { pinHash: keepHash } : {}),
      };
      store.accounts = store.accounts.map((a) => (a.id === safeId ? merged : a));
      writeDemoStore(store);
      notifyDemoListeners();
      return merged;
    }
    const payload = {
      ...base,
      pin: cleanPin,
      ...(newPinHash ? { pinHash: newPinHash } : {}),
    };
    store.accounts.push(payload);
    writeDemoStore(store);
    notifyDemoListeners();
    return payload;
  }

  const firestorePayload = {
    id: base.id,
    name: base.name,
    role: base.role,
    title: base.title,
    phone: base.phone,
    pin: cleanPin,
    active: base.active,
  };

  try {
    if (id) {
      const updateData = {
        name: base.name,
        phone: base.phone,
        role: base.role,
        title: base.title,
        active: base.active,
      };
      if (cleanPin) {
        updateData.pin = cleanPin;
      }
      await updateDoc(doc(db, 'accounts', safeId), updateData);
    } else {
      await setDoc(doc(db, 'accounts', safeId), firestorePayload);
    }
    return firestorePayload;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.WRITE, `accounts/${safeId}`);
  }
}

export async function toggleAccountActive(accountId, nextActive) {
  if (!isFirebaseActive()) {
    const store = readDemoStore();
    store.accounts = store.accounts.map((a) =>
      a.id === accountId ? { ...a, active: Boolean(nextActive) } : a
    );
    writeDemoStore(store);
    notifyDemoListeners();
    return;
  }

  try {
    await updateDoc(doc(db, 'accounts', accountId), { active: Boolean(nextActive) });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `accounts/${accountId}`);
  }
}

export async function deleteAccountById(accountId) {
  if (!isFirebaseActive()) {
    const store = readDemoStore();
    store.accounts = store.accounts.filter((a) => a.id !== accountId);
    writeDemoStore(store);
    notifyDemoListeners();
    return;
  }

  try {
    await deleteDoc(doc(db, 'accounts', accountId));
  } catch (err) {
    throw handleFirestoreError(err, OperationType.DELETE, `accounts/${accountId}`);
  }
}

// ---------- Strict Admin Audited Deletions (admin 07711370408 ONLY) ----------
function assertStrictAdmin(actor) {
  const cleanPhone = normalizeDigits(String(actor?.phone || '')).replace(/\D/g, '');
  const isAllowed =
    actor?.role === 'admin' &&
    actor?.active !== false &&
    (cleanPhone === '07711370408' || cleanPhone === '9647711370408');
  if (!isAllowed) {
    throw new Error('صلاحية الحذف محصورة بحساب admin الرئيسي (07711370408) فقط.');
  }
}

function sanitizeAuditRefId(raw) {
  const cleaned = String(raw || 'deleted').replace(/[^a-zA-Z0-9_-]/g, '_');
  return cleaned.slice(0, 128) || 'deleted';
}

function buildDeletionAuditLog({
  refId,
  actor,
  oldHousesCount = 0,
  oldExpectedAmount = 0,
  oldActualAmount = 0,
  oldCollectionMode = 'solo',
  oldPartnerName = '',
  editReason = '',
}) {
  const mode = oldCollectionMode === 'pair' ? 'pair' : 'solo';
  return {
    id: generateId('aud'),
    collectionId: sanitizeAuditRefId(refId),
    editorId: sanitizeStr(actor.id, 64),
    editorName: sanitizeStr(actor.name, 100),
    editedAt: new Date().toISOString(),
    oldHousesCount: Math.max(0, Math.floor(Number(oldHousesCount) || 0)),
    newHousesCount: 0,
    oldExpectedAmount: Math.max(0, Math.round(Number(oldExpectedAmount) || 0)),
    newExpectedAmount: 0,
    oldActualAmount: Math.max(0, Math.round(Number(oldActualAmount) || 0)),
    newActualAmount: 0,
    oldCollectionMode: mode,
    newCollectionMode: mode,
    oldPartnerName: sanitizeStr(oldPartnerName, 100),
    newPartnerName: 'محذوف',
    editReason: sanitizeStr(editReason, 500),
  };
}

export async function deleteAccountWithAudit({ targetAccount, actor, reason = '' }) {
  assertStrictAdmin(actor);
  if (!targetAccount?.id) throw new Error('معرّف الحساب غير صالح.');
  if (targetAccount.id === actor.id) {
    throw new Error('لا يمكنك حذف حسابك الحالي أثناء تسجيل الدخول.');
  }

  const auditLog = buildDeletionAuditLog({
    refId: `account_${targetAccount.id}`,
    actor,
    oldPartnerName: targetAccount.name,
    editReason: [
      'حذف شخص',
      `الاسم: ${targetAccount.name}`,
      `الهاتف: ${targetAccount.phone}`,
      `الصلاحية: ${targetAccount.role}`,
      `المنفّذ: ${actor.name} (${actor.role})`,
      reason ? `السبب: ${reason}` : '',
    ]
      .filter(Boolean)
      .join(' | '),
  });

  if (!isFirebaseActive()) {
    const store = readDemoStore();
    store.accounts = store.accounts.filter((a) => a.id !== targetAccount.id);
    if (!Array.isArray(store.auditLogs)) store.auditLogs = [];
    store.auditLogs.unshift(auditLog);
    writeDemoStore(store);
    notifyDemoListeners();
    return auditLog;
  }

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'accounts', targetAccount.id));
    batch.set(doc(db, 'audit_logs', auditLog.id), auditLog);
    await batch.commit();
    return auditLog;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.DELETE, `accounts/${targetAccount.id}`);
  }
}

export async function deleteCollectionWithAudit({ entry, actor, reason = '' }) {
  assertStrictAdmin(actor);
  if (!entry?.id) throw new Error('معرّف سجل الجباية غير صالح.');

  const auditLog = buildDeletionAuditLog({
    refId: entry.id,
    actor,
    oldHousesCount: entry.housesCount,
    oldExpectedAmount: entry.expectedAmount,
    oldActualAmount: entry.actualAmount,
    oldCollectionMode: entry.collectionMode,
    oldPartnerName: entry.partnerName || entry.collectorName,
    editReason: [
      'حذف مبلغ (جباية)',
      `الاسم: ${entry.collectorName}`,
      `التاريخ: ${entry.date}`,
      `المبلغ: ${formatIQDShort(entry.actualAmount)}`,
      `المنازل: ${entry.housesCount}`,
      `المنفّذ: ${actor.name} (${actor.role})`,
      reason ? `السبب: ${reason}` : '',
    ]
      .filter(Boolean)
      .join(' | '),
  });

  if (!isFirebaseActive()) {
    const store = readDemoStore();
    store.collections = store.collections.filter((c) => c.id !== entry.id);
    if (!Array.isArray(store.auditLogs)) store.auditLogs = [];
    store.auditLogs.unshift(auditLog);
    writeDemoStore(store);
    notifyDemoListeners();
    return auditLog;
  }

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'collections', entry.id));
    batch.set(doc(db, 'audit_logs', auditLog.id), auditLog);
    await batch.commit();
    return auditLog;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.DELETE, `collections/${entry.id}`);
  }
}

export async function deleteHandoverWithAudit({ handover, actor, reason = '' }) {
  assertStrictAdmin(actor);
  if (!handover?.id) throw new Error('معرّف سجل التسليم غير صالح.');

  const auditLog = buildDeletionAuditLog({
    refId: `handover_${handover.id}`,
    actor,
    oldExpectedAmount: handover.amount,
    oldActualAmount: handover.amount,
    oldPartnerName: handover.collectorName,
    editReason: [
      'حذف مبلغ (تسليم)',
      `الاسم: ${handover.collectorName}`,
      `التاريخ: ${handover.date}`,
      `المبلغ: ${formatIQDShort(handover.amount)}`,
      `المنفّذ: ${actor.name} (${actor.role})`,
      reason ? `السبب: ${reason}` : '',
    ]
      .filter(Boolean)
      .join(' | '),
  });

  if (!isFirebaseActive()) {
    const store = readDemoStore();
    store.handovers = store.handovers.filter((h) => h.id !== handover.id);
    if (!Array.isArray(store.auditLogs)) store.auditLogs = [];
    store.auditLogs.unshift(auditLog);
    writeDemoStore(store);
    notifyDemoListeners();
    return auditLog;
  }

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'handovers', handover.id));
    batch.set(doc(db, 'audit_logs', auditLog.id), auditLog);
    await batch.commit();
    return auditLog;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.DELETE, `handovers/${handover.id}`);
  }
}

export async function deleteExternalExpenseWithAudit({ expense, actor, reason = '' }) {
  assertStrictAdmin(actor);
  if (!expense?.id) throw new Error('معرّف المصروف غير صالح.');

  const auditLog = buildDeletionAuditLog({
    refId: `expense_${expense.id}`,
    actor,
    oldExpectedAmount: expense.amount,
    oldActualAmount: expense.amount,
    oldPartnerName: expense.createdBy || '',
    editReason: [
      'حذف مبلغ (حساب خارجي)',
      `الوصف: ${expense.description}`,
      `التاريخ: ${expense.date}`,
      `المبلغ: ${formatIQDShort(expense.amount)}`,
      `المنفّذ: ${actor.name} (${actor.role})`,
      reason ? `السبب: ${reason}` : '',
    ]
      .filter(Boolean)
      .join(' | '),
  });

  if (!isFirebaseActive()) {
    const store = readDemoStore();
    store.externalExpenses = store.externalExpenses.filter((e) => e.id !== expense.id);
    if (!Array.isArray(store.auditLogs)) store.auditLogs = [];
    store.auditLogs.unshift(auditLog);
    writeDemoStore(store);
    notifyDemoListeners();
    return auditLog;
  }

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'external_expenses', expense.id));
    batch.set(doc(db, 'audit_logs', auditLog.id), auditLog);
    await batch.commit();
    return auditLog;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.DELETE, `external_expenses/${expense.id}`);
  }
}

// ---------- Admin Trash Bin ("سلة الحذف") — Strictly admin 07711370408 ONLY ----------
function getCollectionNameForEntity(entityType) {
  switch (entityType) {
    case 'account':
      return 'accounts';
    case 'collection':
      return 'collections';
    case 'handover':
      return 'handovers';
    case 'expense':
      return 'external_expenses';
    default:
      throw new Error('نوع السجل غير مدعوم.');
  }
}

function getDemoArrayKeyForEntity(entityType) {
  switch (entityType) {
    case 'account':
      return 'accounts';
    case 'collection':
      return 'collections';
    case 'handover':
      return 'handovers';
    case 'expense':
      return 'externalExpenses';
    default:
      throw new Error('نوع السجل غير مدعوم.');
  }
}

function stripTransientFields(obj) {
  const copy = { ...(obj || {}) };
  delete copy._pending;
  delete copy.isDeleted;
  delete copy.deletedAt;
  delete copy.deletedBy;
  delete copy.deleteReason;
  return copy;
}

function buildTrashDoc({
  kind,
  entityType,
  originalId,
  displayName,
  amount = 0,
  date = '',
  subtitle = '',
  reason = '',
  originalData,
}) {
  return {
    id: `${entityType}:${String(originalId || '')}`,
    kind,
    entityType,
    originalId: String(originalId || ''),
    displayName: sanitizeStr(displayName, 120),
    amount: Math.max(0, Math.round(Number(amount) || 0)),
    date: sanitizeStr(date, 20),
    subtitle: sanitizeStr(subtitle, 300),
    deletedAt: new Date().toISOString(),
    deletedBy: '07711370408',
    deletedById: 'admin_main',
    deleteReason: sanitizeStr(reason, 500),
    originalData: stripTransientFields(originalData),
  };
}

async function moveDocToTrashWithAudit({ trashItem, auditLog }) {
  const colName = getCollectionNameForEntity(trashItem.entityType);
  const demoKey = getDemoArrayKeyForEntity(trashItem.entityType);
  const nowISO = new Date().toISOString();

  if (!isFirebaseActive()) {
    const store = readDemoStore();
    if (!Array.isArray(store[demoKey])) store[demoKey] = [];
    store[demoKey] = store[demoKey].map((x) =>
      x.id === trashItem.originalId
        ? {
            ...x,
            isDeleted: true,
            deletedAt: nowISO,
            deletedBy: '07711370408',
            deleteReason: trashItem.deleteReason || '',
          }
        : x
    );
    if (!Array.isArray(store.auditLogs)) store.auditLogs = [];
    store.auditLogs.unshift(auditLog);
    writeDemoStore(store);
    notifyDemoListeners();
    return trashItem;
  }

  // Soft-delete directly on the original document (no trash_items write or direct deleteDoc needed)
  try {
    await updateDoc(doc(db, colName, trashItem.originalId), {
      isDeleted: true,
      deletedAt: serverTimestamp(),
      deletedBy: '07711370408',
      deleteReason: trashItem.deleteReason || '',
    });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `${colName}/${trashItem.originalId}`);
  }

  // Record audit trail (best-effort so soft-delete succeeds cleanly even if audit rules differ)
  try {
    await setDoc(doc(db, 'audit_logs', auditLog.id), auditLog);
  } catch (auditErr) {
    handleFirestoreError(auditErr, OperationType.CREATE, `audit_logs/${auditLog.id}`);
  }

  return trashItem;
}

export async function moveAccountToTrashWithAudit({ targetAccount, actor, reason = '' }) {
  assertStrictAdmin(actor);
  if (!targetAccount?.id) throw new Error('معرّف الحساب غير صالح.');
  if (targetAccount.id === actor.id) {
    throw new Error('لا يمكنك حذف حسابك الحالي أثناء تسجيل الدخول.');
  }

  const trashItem = buildTrashDoc({
    kind: 'person',
    entityType: 'account',
    originalId: targetAccount.id,
    displayName: targetAccount.name,
    subtitle: `الهاتف: ${targetAccount.phone} · الصلاحية: ${targetAccount.role}`,
    actor,
    reason,
    originalData: targetAccount,
  });

  const auditLog = buildDeletionAuditLog({
    refId: `trash_account_${targetAccount.id}`,
    actor,
    oldPartnerName: targetAccount.name,
    editReason: [
      'نقل شخص إلى سلة الحذف',
      `الاسم: ${targetAccount.name}`,
      `الهاتف: ${targetAccount.phone}`,
      `الصلاحية: ${targetAccount.role}`,
      `المنفّذ: ${actor.name} (${actor.role})`,
      reason ? `السبب: ${reason}` : '',
    ]
      .filter(Boolean)
      .join(' | '),
  });

  return moveDocToTrashWithAudit({ trashItem, auditLog });
}

export async function moveCollectionToTrashWithAudit({ entry, actor, reason = '' }) {
  assertStrictAdmin(actor);
  if (!entry?.id) throw new Error('معرّف سجل الجباية غير صالح.');

  const trashItem = buildTrashDoc({
    kind: 'transaction',
    entityType: 'collection',
    originalId: entry.id,
    displayName: entry.collectorName,
    amount: entry.actualAmount,
    date: entry.date,
    subtitle: `${entry.housesCount} منزل · ${
      entry.collectionMode === 'pair' ? `مع ${entry.partnerName}` : 'لوحده'
    }`,
    actor,
    reason,
    originalData: entry,
  });

  const auditLog = buildDeletionAuditLog({
    refId: entry.id,
    actor,
    oldHousesCount: entry.housesCount,
    oldExpectedAmount: entry.expectedAmount,
    oldActualAmount: entry.actualAmount,
    oldCollectionMode: entry.collectionMode,
    oldPartnerName: entry.partnerName || entry.collectorName,
    editReason: [
      'نقل مبلغ (جباية) إلى سلة الحذف',
      `الاسم: ${entry.collectorName}`,
      `التاريخ: ${entry.date}`,
      `المبلغ: ${formatIQDShort(entry.actualAmount)}`,
      `المنازل: ${entry.housesCount}`,
      `المنفّذ: ${actor.name} (${actor.role})`,
      reason ? `السبب: ${reason}` : '',
    ]
      .filter(Boolean)
      .join(' | '),
  });

  return moveDocToTrashWithAudit({ trashItem, auditLog });
}

export async function moveHandoverToTrashWithAudit({ handover, actor, reason = '' }) {
  assertStrictAdmin(actor);
  if (!handover?.id) throw new Error('معرّف سجل التسليم غير صالح.');

  const trashItem = buildTrashDoc({
    kind: 'transaction',
    entityType: 'handover',
    originalId: handover.id,
    displayName: handover.collectorName,
    amount: handover.amount,
    date: handover.date,
    subtitle: handover.note || 'تسليم مبلغ للإدارة',
    actor,
    reason,
    originalData: handover,
  });

  const auditLog = buildDeletionAuditLog({
    refId: `trash_handover_${handover.id}`,
    actor,
    oldExpectedAmount: handover.amount,
    oldActualAmount: handover.amount,
    oldPartnerName: handover.collectorName,
    editReason: [
      'نقل مبلغ (تسليم) إلى سلة الحذف',
      `الاسم: ${handover.collectorName}`,
      `التاريخ: ${handover.date}`,
      `المبلغ: ${formatIQDShort(handover.amount)}`,
      `المنفّذ: ${actor.name} (${actor.role})`,
      reason ? `السبب: ${reason}` : '',
    ]
      .filter(Boolean)
      .join(' | '),
  });

  return moveDocToTrashWithAudit({ trashItem, auditLog });
}

export async function moveExternalExpenseToTrashWithAudit({ expense, actor, reason = '' }) {
  assertStrictAdmin(actor);
  if (!expense?.id) throw new Error('معرّف المصروف غير صالح.');

  const trashItem = buildTrashDoc({
    kind: 'transaction',
    entityType: 'expense',
    originalId: expense.id,
    displayName: expense.description,
    amount: expense.amount,
    date: expense.date,
    subtitle: expense.notes || `أضافه: ${expense.createdBy || ''}`,
    actor,
    reason,
    originalData: expense,
  });

  const auditLog = buildDeletionAuditLog({
    refId: `trash_expense_${expense.id}`,
    actor,
    oldExpectedAmount: expense.amount,
    oldActualAmount: expense.amount,
    oldPartnerName: expense.createdBy || '',
    editReason: [
      'نقل مبلغ (حساب خارجي) إلى سلة الحذف',
      `الوصف: ${expense.description}`,
      `التاريخ: ${expense.date}`,
      `المبلغ: ${formatIQDShort(expense.amount)}`,
      `المنفّذ: ${actor.name} (${actor.role})`,
      reason ? `السبب: ${reason}` : '',
    ]
      .filter(Boolean)
      .join(' | '),
  });

  return moveDocToTrashWithAudit({ trashItem, auditLog });
}

export async function restoreTrashItemWithAudit({ trashItem, actor }) {
  assertStrictAdmin(actor);
  if (!trashItem?.id || !trashItem?.originalId) {
    throw new Error('بيانات العنصر غير صالحة للاسترجاع.');
  }

  const colName = getCollectionNameForEntity(trashItem.entityType);
  const demoKey = getDemoArrayKeyForEntity(trashItem.entityType);
  const restoredData = stripTransientFields(trashItem.originalData);
  const oldHouses = Number(restoredData.housesCount) || 0;
  const oldExpected = Number(restoredData.expectedAmount) || Number(trashItem.amount) || 0;
  const oldActual = Number(restoredData.actualAmount) || Number(trashItem.amount) || 0;
  const mode = restoredData.collectionMode === 'pair' ? 'pair' : 'solo';

  const auditLog = {
    id: generateId('aud'),
    collectionId: sanitizeAuditRefId(`restore_${trashItem.entityType}_${trashItem.originalId}`),
    editorId: sanitizeStr(actor.id, 64),
    editorName: sanitizeStr(actor.name, 100),
    editedAt: new Date().toISOString(),
    oldHousesCount: 0,
    newHousesCount: Math.max(0, Math.floor(oldHouses)),
    oldExpectedAmount: 0,
    newExpectedAmount: Math.max(0, Math.round(oldExpected)),
    oldActualAmount: 0,
    newActualAmount: Math.max(0, Math.round(oldActual)),
    oldCollectionMode: mode,
    newCollectionMode: mode,
    oldPartnerName: 'سلة الحذف',
    newPartnerName: sanitizeStr(trashItem.displayName, 100),
    editReason: sanitizeStr(
      [
        'استرجاع من سلة الحذف',
        `البند: ${trashItem.displayName}`,
        `النوع: ${trashItem.entityType}`,
        trashItem.amount > 0 ? `المبلغ: ${formatIQDShort(trashItem.amount)}` : '',
        `المنفّذ: ${actor.name} (${actor.role})`,
      ]
        .filter(Boolean)
        .join(' | '),
      500
    ),
  };

  if (!isFirebaseActive()) {
    const store = readDemoStore();
    if (!Array.isArray(store[demoKey])) store[demoKey] = [];
    store[demoKey] = store[demoKey].map((x) => {
      if (x.id !== trashItem.originalId) return x;
      const cleaned = stripTransientFields(x);
      return { ...cleaned, isDeleted: false };
    });
    if (!Array.isArray(store.auditLogs)) store.auditLogs = [];
    store.auditLogs.unshift(auditLog);
    writeDemoStore(store);
    notifyDemoListeners();
    return auditLog;
  }

  // Restore directly on the original document by setting isDeleted: false and removing deleted metadata
  try {
    await updateDoc(doc(db, colName, trashItem.originalId), {
      isDeleted: false,
      deletedAt: deleteField(),
      deletedBy: deleteField(),
      deleteReason: deleteField(),
    });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `${colName}/${trashItem.originalId}`);
  }

  try {
    await setDoc(doc(db, 'audit_logs', auditLog.id), auditLog);
  } catch (auditErr) {
    handleFirestoreError(auditErr, OperationType.CREATE, `audit_logs/${auditLog.id}`);
  }

  return auditLog;
}

export async function permanentlyDeleteTrashItemWithAudit({
  trashItem,
  actor,
  reason = '',
}) {
  assertStrictAdmin(actor);
  if (!trashItem?.id || !trashItem?.originalId) {
    throw new Error('معرّف العنصر غير صالح.');
  }

  const colName = getCollectionNameForEntity(trashItem.entityType);
  const demoKey = getDemoArrayKeyForEntity(trashItem.entityType);
  const auditLog = buildDeletionAuditLog({
    refId: `perm_del_${trashItem.entityType}_${trashItem.originalId}`,
    actor,
    oldHousesCount: Number(trashItem.originalData?.housesCount) || 0,
    oldExpectedAmount: Number(trashItem.originalData?.expectedAmount) || trashItem.amount,
    oldActualAmount: Number(trashItem.originalData?.actualAmount) || trashItem.amount,
    oldCollectionMode: trashItem.originalData?.collectionMode,
    oldPartnerName: trashItem.displayName,
    editReason: [
      'حذف نهائي من سلة الحذف',
      `البند: ${trashItem.displayName}`,
      `النوع: ${trashItem.entityType}`,
      trashItem.amount > 0 ? `المبلغ: ${formatIQDShort(trashItem.amount)}` : '',
      `المنفّذ: ${actor.name} (${actor.role})`,
      reason ? `السبب: ${reason}` : '',
    ]
      .filter(Boolean)
      .join(' | '),
  });

  if (!isFirebaseActive()) {
    const store = readDemoStore();
    if (Array.isArray(store[demoKey])) {
      store[demoKey] = store[demoKey].filter((x) => x.id !== trashItem.originalId);
    }
    if (!Array.isArray(store.auditLogs)) store.auditLogs = [];
    store.auditLogs.unshift(auditLog);
    writeDemoStore(store);
    notifyDemoListeners();
    return auditLog;
  }

  // Permanent delete directly on the original document after strict confirmation
  try {
    await deleteDoc(doc(db, colName, trashItem.originalId));
  } catch (err) {
    throw handleFirestoreError(err, OperationType.DELETE, `${colName}/${trashItem.originalId}`);
  }

  try {
    await setDoc(doc(db, 'audit_logs', auditLog.id), auditLog);
  } catch (auditErr) {
    handleFirestoreError(auditErr, OperationType.CREATE, `audit_logs/${auditLog.id}`);
  }

  return auditLog;
}

// ---------- Admin Notifications Read Helpers ----------
export async function markNotificationRead(notificationId) {
  if (!isFirebaseActive()) {
    const store = readDemoStore();
    store.notifications = (store.notifications || []).map((n) =>
      n.id === notificationId ? { ...n, isRead: true } : n
    );
    writeDemoStore(store);
    notifyDemoListeners();
    return;
  }

  try {
    await updateDoc(doc(db, 'notifications', notificationId), { isRead: true });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function markAllNotificationsRead(unreadIds) {
  if (!unreadIds || unreadIds.length === 0) return;

  if (!isFirebaseActive()) {
    const setIds = new Set(unreadIds);
    const store = readDemoStore();
    store.notifications = (store.notifications || []).map((n) =>
      setIds.has(n.id) ? { ...n, isRead: true } : n
    );
    writeDemoStore(store);
    notifyDemoListeners();
    return;
  }

  try {
    const batch = writeBatch(db);
    unreadIds.slice(0, 100).forEach((id) => {
      batch.update(doc(db, 'notifications', id), { isRead: true });
    });
    await batch.commit();
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, 'notifications');
  }
}

// ---------- Management Alerts to Collectors ----------
export async function sendAdminAlert({
  title,
  message,
  priority,
  targetType,
  targetCollector,
  adminName,
}) {
  const isSpecific = targetType === 'specific' && targetCollector;
  const entry = {
    id: generateId('alr'),
    title: sanitizeStr(title, 200),
    message: sanitizeStr(message, 1500),
    priority: priority === 'urgent' ? 'urgent' : 'normal',
    targetType: isSpecific ? 'specific' : 'all',
    targetCollectorId: isSpecific ? targetCollector.id : '',
    targetCollectorName: isSpecific ? sanitizeStr(targetCollector.name, 100) : 'جميع الجباة',
    sentBy: sanitizeStr(adminName, 100),
    createdAt: new Date().toISOString(),
    readByIds: [],
    readReceipts: {},
  };

  if (!isFirebaseActive()) {
    const store = readDemoStore();
    if (!Array.isArray(store.alerts)) store.alerts = [];
    store.alerts.unshift(entry);
    writeDemoStore(store);
    notifyDemoListeners();
    return entry;
  }

  try {
    await setDoc(doc(db, 'alerts', entry.id), entry);
    return entry;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.CREATE, `alerts/${entry.id}`);
  }
}

export async function acknowledgeAlert({ alert, collectorId }) {
  const already = Array.isArray(alert.readByIds) && alert.readByIds.includes(collectorId);
  if (already) return;

  const now = new Date().toISOString();
  const nextIds = [...(alert.readByIds || []), collectorId];
  const nextReceipts = { ...(alert.readReceipts || {}), [collectorId]: now };

  if (!isFirebaseActive()) {
    const store = readDemoStore();
    store.alerts = (store.alerts || []).map((a) =>
      a.id === alert.id
        ? { ...a, readByIds: nextIds, readReceipts: nextReceipts }
        : a
    );
    writeDemoStore(store);
    notifyDemoListeners();
    return;
  }

  try {
    await updateDoc(doc(db, 'alerts', alert.id), {
      readByIds: nextIds,
      readReceipts: nextReceipts,
    });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `alerts/${alert.id}`);
  }
}

export async function deleteAdminAlert(alertId) {
  if (!isFirebaseActive()) {
    const store = readDemoStore();
    store.alerts = (store.alerts || []).filter((a) => a.id !== alertId);
    writeDemoStore(store);
    notifyDemoListeners();
    return;
  }

  try {
    await deleteDoc(doc(db, 'alerts', alertId));
  } catch (err) {
    throw handleFirestoreError(err, OperationType.DELETE, `alerts/${alertId}`);
  }
}

