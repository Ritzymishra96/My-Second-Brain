import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_DAILY_ROUTINE_TASKS,
  DEFAULT_REMINDER_TIME,
  DEFAULT_RULES_NOTE,
  FOLDERS,
  LIMITS,
  toDateKey,
  type DailyLogRecord,
  type FolderId,
  type MilestoneId,
  type NoteRecord,
  type PreferencesRecord,
  type TaskRecord,
  type TaskStatus,
  type WeeklyReviewRecord,
} from './types';

export interface PageResult<T> {
  items: T[];
  lastDoc: QueryDocumentSnapshot | null;
  hasMore: boolean;
}

export interface FolderCounts {
  all: number;
  journal: number;
  projects: number;
  areas: number;
  resources: number;
  archive: number;
}

export interface ReviewCounts {
  total: number;
  completed: number;
}

export const PAGE_SIZES = {
  NOTES: 20,
  SLEEP_LOGS: 14,
  REVIEWS: 12,
  DAILY_TASKS: 50,
  EARLIER_OPEN_TASKS: 50,
  WEEK_TASKS: 100,
} as const;

function userPath(uid: string, sub: string) {
  return `users/${uid}/${sub}`;
}

function mapDocs<T>(docs: QueryDocumentSnapshot[]): (T & { id: string })[] {
  return docs.map((d) => ({
    id: d.id,
    ...(d.data() as T),
  }));
}

// --- Scoped real-time listeners (Daily view + Preferences only) ---

export function subscribePreferences(
  uid: string,
  onData: (result: { exists: boolean; data: PreferencesRecord | null }) => void,
): Unsubscribe {
  const path = `${userPath(uid, 'settings')}/preferences`;
  return onSnapshot(
    doc(db, path),
    (snap) => {
      onData({
        exists: snap.exists(),
        data: snap.exists() ? (snap.data() as PreferencesRecord) : null,
      });
    },
    (error) => handleFirestoreError(error, OperationType.GET, path),
  );
}

export function subscribeTasksForDate(
  uid: string,
  scheduledDate: string,
  onData: (tasks: TaskRecord[]) => void,
): Unsubscribe {
  const path = userPath(uid, 'tasks');
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    where('scheduledDate', '==', scheduledDate),
    orderBy('createdAt', 'asc'),
    orderBy(documentId(), 'asc'),
    limit(PAGE_SIZES.DAILY_TASKS),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(mapDocs<Omit<TaskRecord, 'id'>>(snap.docs));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export function subscribeEarlierOpenTasks(
  uid: string,
  todayKey: string,
  onData: (tasks: TaskRecord[]) => void,
): Unsubscribe {
  const path = userPath(uid, 'tasks');
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    where('status', '==', 'open'),
    where('scheduledDate', '<', todayKey),
    orderBy('scheduledDate', 'desc'),
    orderBy(documentId(), 'desc'),
    limit(PAGE_SIZES.EARLIER_OPEN_TASKS),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(mapDocs<Omit<TaskRecord, 'id'>>(snap.docs));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export function subscribeDailyLogsRange(
  uid: string,
  startDate: string,
  endDate: string,
  onData: (logs: DailyLogRecord[]) => void,
): Unsubscribe {
  const path = userPath(uid, 'dailyLogs');
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    where('date', '>=', startDate),
    where('date', '<=', endDate),
    orderBy('date', 'desc'),
    orderBy(documentId(), 'desc'),
    limit(7),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(mapDocs<Omit<DailyLogRecord, 'id'>>(snap.docs));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export function subscribeSingleDailyLog(
  uid: string,
  dateKey: string,
  onData: (log: DailyLogRecord | null) => void,
): Unsubscribe {
  const path = `${userPath(uid, 'dailyLogs')}/${dateKey}`;
  return onSnapshot(
    doc(db, path),
    (snap) => {
      onData(
        snap.exists()
          ? ({ id: snap.id, ...(snap.data() as Omit<DailyLogRecord, 'id'>) } as DailyLogRecord)
          : null,
      );
    },
    (error) => handleFirestoreError(error, OperationType.GET, path),
  );
}

// --- On-demand paginated queries & range reads ---

export async function fetchTasksRange(
  uid: string,
  startDate: string,
  endDate: string,
): Promise<TaskRecord[]> {
  const path = userPath(uid, 'tasks');
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      where('scheduledDate', '>=', startDate),
      where('scheduledDate', '<=', endDate),
      orderBy('scheduledDate', 'desc'),
      orderBy(documentId(), 'desc'),
      limit(PAGE_SIZES.WEEK_TASKS),
    );
    const snap = await getDocs(q);
    return mapDocs<Omit<TaskRecord, 'id'>>(snap.docs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchDailyLogsRange(
  uid: string,
  startDate: string,
  endDate: string,
): Promise<DailyLogRecord[]> {
  const path = userPath(uid, 'dailyLogs');
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      where('date', '>=', startDate),
      where('date', '<=', endDate),
      orderBy('date', 'desc'),
      orderBy(documentId(), 'desc'),
      limit(31),
    );
    const snap = await getDocs(q);
    return mapDocs<Omit<DailyLogRecord, 'id'>>(snap.docs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchSleepLogsPage(
  uid: string,
  cursor: QueryDocumentSnapshot | null = null,
  pageSize: number = PAGE_SIZES.SLEEP_LOGS,
): Promise<PageResult<DailyLogRecord>> {
  const path = userPath(uid, 'dailyLogs');
  try {
    const constraints = [
      where('ownerId', '==', uid),
      orderBy('date', 'desc'),
      orderBy(documentId(), 'desc'),
      ...(cursor ? [startAfter(cursor)] : []),
      limit(pageSize + 1),
    ];
    const snap = await getDocs(query(collection(db, path), ...constraints));
    const hasMore = snap.docs.length > pageSize;
    const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    return {
      items: mapDocs<Omit<DailyLogRecord, 'id'>>(pageDocs),
      lastDoc: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : cursor,
      hasMore,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchNotesPage(
  uid: string,
  folder: FolderId | 'all',
  cursor: QueryDocumentSnapshot | null = null,
  pageSize: number = PAGE_SIZES.NOTES,
): Promise<PageResult<NoteRecord>> {
  const path = userPath(uid, 'notes');
  try {
    const constraints = [
      where('ownerId', '==', uid),
      ...(folder !== 'all' ? [where('folder', '==', folder)] : []),
      orderBy('pinned', 'desc'),
      orderBy('updatedAt', 'desc'),
      orderBy(documentId(), 'desc'),
      ...(cursor ? [startAfter(cursor)] : []),
      limit(pageSize + 1),
    ];
    const snap = await getDocs(query(collection(db, path), ...constraints));
    const hasMore = snap.docs.length > pageSize;
    const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    return {
      items: mapDocs<Omit<NoteRecord, 'id'>>(pageDocs),
      lastDoc: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : cursor,
      hasMore,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchNoteById(uid: string, noteId: string): Promise<NoteRecord | null> {
  const path = `${userPath(uid, 'notes')}/${noteId}`;
  try {
    const snap = await getDoc(doc(db, path));
    return snap.exists()
      ? ({ id: snap.id, ...(snap.data() as Omit<NoteRecord, 'id'>) } as NoteRecord)
      : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchReviewsPage(
  uid: string,
  cursor: QueryDocumentSnapshot | null = null,
  pageSize: number = PAGE_SIZES.REVIEWS,
): Promise<PageResult<WeeklyReviewRecord>> {
  const path = userPath(uid, 'reviews');
  try {
    const constraints = [
      where('ownerId', '==', uid),
      orderBy('weekEnd', 'desc'),
      orderBy(documentId(), 'desc'),
      ...(cursor ? [startAfter(cursor)] : []),
      limit(pageSize + 1),
    ];
    const snap = await getDocs(query(collection(db, path), ...constraints));
    const hasMore = snap.docs.length > pageSize;
    const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    return {
      items: mapDocs<Omit<WeeklyReviewRecord, 'id'>>(pageDocs),
      lastDoc: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : cursor,
      hasMore,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchReviewByWeekEnd(
  uid: string,
  weekEnd: string,
): Promise<WeeklyReviewRecord | null> {
  const path = `${userPath(uid, 'reviews')}/${weekEnd}`;
  try {
    const snap = await getDoc(doc(db, path));
    return snap.exists()
      ? ({ id: snap.id, ...(snap.data() as Omit<WeeklyReviewRecord, 'id'>) } as WeeklyReviewRecord)
      : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchSearchSnapshot(uid: string): Promise<{
  notes: NoteRecord[];
  tasks: TaskRecord[];
  dailyLogs: DailyLogRecord[];
}> {
  try {
    const notesPath = userPath(uid, 'notes');
    const tasksPath = userPath(uid, 'tasks');
    const logsPath = userPath(uid, 'dailyLogs');
    const [notesSnap, tasksSnap, logsSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, notesPath),
          where('ownerId', '==', uid),
          orderBy('pinned', 'desc'),
          orderBy('updatedAt', 'desc'),
          orderBy(documentId(), 'desc'),
          limit(50),
        ),
      ),
      getDocs(
        query(
          collection(db, tasksPath),
          where('ownerId', '==', uid),
          orderBy('scheduledDate', 'desc'),
          orderBy(documentId(), 'desc'),
          limit(40),
        ),
      ),
      getDocs(
        query(
          collection(db, logsPath),
          where('ownerId', '==', uid),
          orderBy('date', 'desc'),
          orderBy(documentId(), 'desc'),
          limit(30),
        ),
      ),
    ]);
    return {
      notes: mapDocs<Omit<NoteRecord, 'id'>>(notesSnap.docs),
      tasks: mapDocs<Omit<TaskRecord, 'id'>>(tasksSnap.docs),
      dailyLogs: mapDocs<Omit<DailyLogRecord, 'id'>>(logsSnap.docs),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, userPath(uid, 'notes'));
  }
}

// --- Server-side aggregate counts (getCountFromServer) ---

export async function fetchFolderCounts(uid: string): Promise<FolderCounts> {
  const path = userPath(uid, 'notes');
  try {
    const col = collection(db, path);
    const counts = await Promise.all(
      FOLDERS.map(async (f) => {
        const snap = await getCountFromServer(
          query(col, where('ownerId', '==', uid), where('folder', '==', f.id)),
        );
        return [f.id, snap.data().count] as const;
      }),
    );
    const result: FolderCounts = {
      all: 0,
      journal: 0,
      projects: 0,
      areas: 0,
      resources: 0,
      archive: 0,
    };
    for (const [id, count] of counts) {
      result[id] = count;
      result.all += count;
    }
    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchReviewCounts(uid: string): Promise<ReviewCounts> {
  const path = userPath(uid, 'reviews');
  try {
    const col = collection(db, path);
    const [totalSnap, completedSnap] = await Promise.all([
      getCountFromServer(query(col, where('ownerId', '==', uid))),
      getCountFromServer(
        query(col, where('ownerId', '==', uid), where('completed', '==', true)),
      ),
    ]);
    return {
      total: totalSnap.data().count,
      completed: completedSnap.data().count,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// --- Tasks ---

export async function createTask(
  uid: string,
  input: {
    title: string;
    scheduledDate: string;
    folder?: FolderId;
    blockerNote?: string;
    sourceReviewId?: string;
  },
): Promise<string> {
  const cleanTitle = input.title.trim().slice(0, LIMITS.TASK_TITLE_MAX);
  if (!cleanTitle) throw new Error('Task title cannot be empty.');
  const path = userPath(uid, 'tasks');
  const ref = doc(collection(db, path));
  try {
    await setDoc(ref, {
      ownerId: uid,
      title: cleanTitle,
      scheduledDate: input.scheduledDate,
      status: 'open' as TaskStatus,
      blockerNote: (input.blockerNote ?? '').trim().slice(0, LIMITS.BLOCKER_NOTE_MAX),
      folder: input.folder ?? 'projects',
      sourceReviewId: (input.sourceReviewId ?? '').slice(0, 10),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${path}/${ref.id}`);
  }
}

export async function updateTaskStatus(
  uid: string,
  taskId: string,
  status: TaskStatus,
): Promise<void> {
  const path = `${userPath(uid, 'tasks')}/${taskId}`;
  try {
    await updateDoc(doc(db, path), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTaskBlocker(
  uid: string,
  taskId: string,
  blockerNote: string,
): Promise<void> {
  const path = `${userPath(uid, 'tasks')}/${taskId}`;
  try {
    await updateDoc(doc(db, path), {
      blockerNote: blockerNote.trim().slice(0, LIMITS.BLOCKER_NOTE_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTaskDetails(
  uid: string,
  taskId: string,
  input: {
    title: string;
    scheduledDate: string;
    status: TaskStatus;
    blockerNote: string;
    folder: FolderId;
  },
): Promise<void> {
  const cleanTitle = input.title.trim().slice(0, LIMITS.TASK_TITLE_MAX);
  if (!cleanTitle) throw new Error('Task title cannot be empty.');
  const path = `${userPath(uid, 'tasks')}/${taskId}`;
  try {
    await updateDoc(doc(db, path), {
      title: cleanTitle,
      scheduledDate: input.scheduledDate,
      status: input.status,
      blockerNote: input.blockerNote.trim().slice(0, LIMITS.BLOCKER_NOTE_MAX),
      folder: input.folder,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTask(uid: string, taskId: string): Promise<void> {
  const path = `${userPath(uid, 'tasks')}/${taskId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Daily Logs (0 extra reads when caller passes existsHint) ---

export async function saveDailyLog(
  uid: string,
  dateKey: string,
  input: {
    comment: string;
    sleepHours?: number;
    energy?: number;
  },
  existsHint?: boolean,
): Promise<void> {
  const path = `${userPath(uid, 'dailyLogs')}/${dateKey}`;
  const ref = doc(db, path);
  try {
    const exists = typeof existsHint === 'boolean' ? existsHint : (await getDoc(ref)).exists();
    const payload: Record<string, unknown> = {
      comment: input.comment.trim().slice(0, LIMITS.DAILY_COMMENT_MAX),
      updatedAt: serverTimestamp(),
    };
    if (typeof input.sleepHours === 'number' && Number.isFinite(input.sleepHours)) {
      payload.sleepHours = Math.max(0, Math.min(24, Math.round(input.sleepHours * 10) / 10));
    }
    if (typeof input.energy === 'number' && Number.isFinite(input.energy)) {
      payload.energy = Math.max(1, Math.min(5, Math.round(input.energy)));
    }
    if (exists) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        date: dateKey,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteDailyLog(uid: string, dateKey: string): Promise<void> {
  const path = `${userPath(uid, 'dailyLogs')}/${dateKey}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Notes ---

function normalizeTags(tags: string[]): string[] {
  return Array.from(
    new Set(
      tags
        .map((t) => t.trim().slice(0, LIMITS.NOTE_TAG_MAX))
        .filter((t) => t.length > 0),
    ),
  ).slice(0, LIMITS.NOTE_TAGS_MAX);
}

export async function createNote(
  uid: string,
  input: {
    title: string;
    folder: FolderId;
    content: string;
    noteDate: string;
    tags?: string[];
    pinned?: boolean;
  },
): Promise<string> {
  const cleanTitle = input.title.trim().slice(0, LIMITS.NOTE_TITLE_MAX);
  if (!cleanTitle) throw new Error('Note title cannot be empty.');
  const path = userPath(uid, 'notes');
  const ref = doc(collection(db, path));
  try {
    await setDoc(ref, {
      ownerId: uid,
      title: cleanTitle,
      folder: input.folder,
      content: input.content.slice(0, LIMITS.NOTE_CONTENT_MAX),
      noteDate: input.noteDate,
      tags: normalizeTags(input.tags ?? []),
      pinned: Boolean(input.pinned),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${path}/${ref.id}`);
  }
}

export async function updateNote(
  uid: string,
  noteId: string,
  input: {
    title: string;
    folder: FolderId;
    content: string;
    noteDate: string;
    tags: string[];
    pinned: boolean;
  },
): Promise<void> {
  const cleanTitle = input.title.trim().slice(0, LIMITS.NOTE_TITLE_MAX);
  if (!cleanTitle) throw new Error('Note title cannot be empty.');
  const path = `${userPath(uid, 'notes')}/${noteId}`;
  try {
    await updateDoc(doc(db, path), {
      title: cleanTitle,
      folder: input.folder,
      content: input.content.slice(0, LIMITS.NOTE_CONTENT_MAX),
      noteDate: input.noteDate,
      tags: normalizeTags(input.tags),
      pinned: Boolean(input.pinned),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleNotePinned(uid: string, noteId: string, pinned: boolean): Promise<void> {
  const path = `${userPath(uid, 'notes')}/${noteId}`;
  try {
    await updateDoc(doc(db, path), { pinned, updatedAt: serverTimestamp() });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function moveNoteFolder(uid: string, noteId: string, folder: FolderId): Promise<void> {
  const path = `${userPath(uid, 'notes')}/${noteId}`;
  try {
    await updateDoc(doc(db, path), { folder, updatedAt: serverTimestamp() });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteNote(uid: string, noteId: string): Promise<void> {
  const path = `${userPath(uid, 'notes')}/${noteId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Weekly Reviews (0 extra reads with existsHint + atomic writeBatch archiving) ---

export async function saveWeeklyReview(
  uid: string,
  weekStart: string,
  weekEnd: string,
  input: {
    didWell: string;
    skipped: string;
    oneThingNextWeek: string;
    completed: boolean;
  },
  existsHint?: boolean,
): Promise<void> {
  const path = `${userPath(uid, 'reviews')}/${weekEnd}`;
  const ref = doc(db, path);
  try {
    const exists = typeof existsHint === 'boolean' ? existsHint : (await getDoc(ref)).exists();
    if (exists) {
      await updateDoc(ref, {
        didWell: input.didWell.slice(0, LIMITS.REVIEW_TEXT_MAX),
        skipped: input.skipped.slice(0, LIMITS.REVIEW_TEXT_MAX),
        oneThingNextWeek: input.oneThingNextWeek.slice(0, LIMITS.ONE_THING_MAX),
        completed: input.completed,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        weekStart,
        weekEnd,
        didWell: input.didWell.slice(0, LIMITS.REVIEW_TEXT_MAX),
        skipped: input.skipped.slice(0, LIMITS.REVIEW_TEXT_MAX),
        oneThingNextWeek: input.oneThingNextWeek.slice(0, LIMITS.ONE_THING_MAX),
        decisionSent: false,
        decisionTaskId: '',
        savedToJournalNoteId: '',
        completed: input.completed,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function sendReviewDecisionToDaily(
  uid: string,
  weekStart: string,
  weekEnd: string,
  decisionText: string,
  targetDate: string,
  reviewExistsHint?: boolean,
): Promise<string> {
  const cleanDecision = decisionText.trim().slice(0, LIMITS.TASK_TITLE_MAX);
  if (!cleanDecision) throw new Error('Write your one thing for next week first.');

  const reviewPath = `${userPath(uid, 'reviews')}/${weekEnd}`;
  const taskPath = userPath(uid, 'tasks');
  const taskRef = doc(collection(db, taskPath));
  const reviewRef = doc(db, reviewPath);

  try {
    const exists =
      typeof reviewExistsHint === 'boolean' ? reviewExistsHint : (await getDoc(reviewRef)).exists();
    const batch = writeBatch(db);
    batch.set(taskRef, {
      ownerId: uid,
      title: cleanDecision,
      scheduledDate: targetDate,
      status: 'open' as TaskStatus,
      blockerNote: '',
      folder: 'projects' as FolderId,
      sourceReviewId: weekEnd,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (exists) {
      batch.update(reviewRef, {
        oneThingNextWeek: decisionText.trim().slice(0, LIMITS.ONE_THING_MAX),
        decisionSent: true,
        decisionTaskId: taskRef.id,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(reviewRef, {
        ownerId: uid,
        weekStart,
        weekEnd,
        didWell: '',
        skipped: '',
        oneThingNextWeek: decisionText.trim().slice(0, LIMITS.ONE_THING_MAX),
        decisionSent: true,
        decisionTaskId: taskRef.id,
        savedToJournalNoteId: '',
        completed: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return taskRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, reviewPath);
  }
}

export async function archiveReviewToJournal(
  uid: string,
  review: {
    weekStart: string;
    weekEnd: string;
    didWell: string;
    skipped: string;
    oneThingNextWeek: string;
    completed: boolean;
  },
  sleepSummaryLine: string,
  reviewExistsHint?: boolean,
): Promise<string> {
  const noteContent = [
    `Week: ${review.weekStart} to ${review.weekEnd}`,
    sleepSummaryLine,
    '',
    'What did I do?',
    review.didWell.trim() || '(Not answered yet)',
    '',
    'What did I skip?',
    review.skipped.trim() || '(Not answered yet)',
    '',
    'What is the one thing for next week?',
    review.oneThingNextWeek.trim() || '(Not decided yet)',
  ].join('\n');

  const noteRef = doc(collection(db, userPath(uid, 'notes')));
  const reviewPath = `${userPath(uid, 'reviews')}/${review.weekEnd}`;
  const reviewRef = doc(db, reviewPath);

  try {
    const exists =
      typeof reviewExistsHint === 'boolean' ? reviewExistsHint : (await getDoc(reviewRef)).exists();
    const batch = writeBatch(db);

    batch.set(noteRef, {
      ownerId: uid,
      title: `Weekly Review — ${review.weekEnd}`,
      folder: 'journal' as FolderId,
      content: noteContent.slice(0, LIMITS.NOTE_CONTENT_MAX),
      noteDate: review.weekEnd,
      tags: ['weekly-review'],
      pinned: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (exists) {
      batch.update(reviewRef, {
        didWell: review.didWell.slice(0, LIMITS.REVIEW_TEXT_MAX),
        skipped: review.skipped.slice(0, LIMITS.REVIEW_TEXT_MAX),
        oneThingNextWeek: review.oneThingNextWeek.slice(0, LIMITS.ONE_THING_MAX),
        savedToJournalNoteId: noteRef.id,
        completed: review.completed,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(reviewRef, {
        ownerId: uid,
        weekStart: review.weekStart,
        weekEnd: review.weekEnd,
        didWell: review.didWell.slice(0, LIMITS.REVIEW_TEXT_MAX),
        skipped: review.skipped.slice(0, LIMITS.REVIEW_TEXT_MAX),
        oneThingNextWeek: review.oneThingNextWeek.slice(0, LIMITS.ONE_THING_MAX),
        decisionSent: false,
        decisionTaskId: '',
        savedToJournalNoteId: noteRef.id,
        completed: review.completed,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return noteRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, reviewPath);
  }
}

// --- Preferences (initialized only once when listener reports !exists) ---

function normalizeRoutineTasks(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of items) {
    const clean = raw.trim().slice(0, LIMITS.DAILY_ROUTINE_ITEM_MAX);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
    if (result.length >= LIMITS.DAILY_ROUTINE_MAX) break;
  }
  return result;
}

export async function createDefaultPreferences(
  uid: string,
  initialDisplayName = '',
): Promise<void> {
  const path = `${userPath(uid, 'settings')}/preferences`;
  try {
    await setDoc(doc(db, path), {
      ownerId: uid,
      rulesNote: DEFAULT_RULES_NOTE,
      aiAllowedFolders: [] as FolderId[],
      sleepTargetHours: 7,
      sleepFloorNights: 3,
      designFreezeUntil: '',
      completedMilestones: [] as MilestoneId[],
      seeded: false,
      displayName: initialDisplayName.trim().slice(0, LIMITS.DISPLAY_NAME_MAX),
      dailyRoutineTasks: DEFAULT_DAILY_ROUTINE_TASKS,
      dailyReminderEnabled: false,
      dailyReminderTime: DEFAULT_REMINDER_TIME,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProfileAndRoutine(
  uid: string,
  input: {
    displayName: string;
    dailyRoutineTasks: string[];
    sleepTargetHours: number;
    sleepFloorNights: number;
    dailyReminderEnabled: boolean;
    dailyReminderTime: string;
  },
): Promise<void> {
  const path = `${userPath(uid, 'settings')}/preferences`;
  const validTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(input.dailyReminderTime)
    ? input.dailyReminderTime
    : DEFAULT_REMINDER_TIME;
  try {
    await updateDoc(doc(db, path), {
      displayName: input.displayName.trim().slice(0, LIMITS.DISPLAY_NAME_MAX),
      dailyRoutineTasks: normalizeRoutineTasks(input.dailyRoutineTasks),
      sleepTargetHours: Math.max(4, Math.min(12, Math.round(input.sleepTargetHours * 2) / 2)),
      sleepFloorNights: Math.max(1, Math.min(7, Math.round(input.sleepFloorNights))),
      dailyReminderEnabled: Boolean(input.dailyReminderEnabled),
      dailyReminderTime: validTime,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addRoutineTasksForDate(
  uid: string,
  scheduledDate: string,
  routineTitles: string[],
  existingTitles: string[],
): Promise<number> {
  const existingSet = new Set(existingTitles.map((t) => t.trim().toLowerCase()));
  const missing = normalizeRoutineTasks(routineTitles).filter(
    (title) => !existingSet.has(title.toLowerCase()),
  );
  if (missing.length === 0) return 0;

  const path = userPath(uid, 'tasks');
  const batch = writeBatch(db);
  for (const title of missing) {
    const ref = doc(collection(db, path));
    batch.set(ref, {
      ownerId: uid,
      title,
      scheduledDate,
      status: 'open' as TaskStatus,
      blockerNote: '',
      folder: 'areas' as FolderId,
      sourceReviewId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return missing.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateRulesNote(uid: string, rulesNote: string): Promise<void> {
  const path = `${userPath(uid, 'settings')}/preferences`;
  try {
    await updateDoc(doc(db, path), {
      rulesNote: rulesNote.slice(0, LIMITS.RULES_NOTE_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateAiAllowedFolders(uid: string, folders: FolderId[]): Promise<void> {
  const path = `${userPath(uid, 'settings')}/preferences`;
  try {
    await updateDoc(doc(db, path), {
      aiAllowedFolders: Array.from(new Set(folders)).slice(0, 5),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSleepGoals(
  uid: string,
  sleepTargetHours: number,
  sleepFloorNights: number,
): Promise<void> {
  const path = `${userPath(uid, 'settings')}/preferences`;
  try {
    await updateDoc(doc(db, path), {
      sleepTargetHours: Math.max(4, Math.min(12, Math.round(sleepTargetHours * 2) / 2)),
      sleepFloorNights: Math.max(1, Math.min(7, Math.round(sleepFloorNights))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateDesignFreezeUntil(uid: string, dateKey: string): Promise<void> {
  const path = `${userPath(uid, 'settings')}/preferences`;
  try {
    await updateDoc(doc(db, path), {
      designFreezeUntil: dateKey,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCompletedMilestones(
  uid: string,
  completedMilestones: MilestoneId[],
): Promise<void> {
  const path = `${userPath(uid, 'settings')}/preferences`;
  try {
    await updateDoc(doc(db, path), {
      completedMilestones: Array.from(new Set(completedMilestones)).slice(0, 8),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Explicit one-click Week 1 starter setup (single atomic writeBatch) ---

export async function seedWeekOneStarter(
  uid: string,
  alreadySeeded: boolean,
  routineTitles: string[] = DEFAULT_DAILY_ROUTINE_TASKS,
): Promise<void> {
  if (alreadySeeded) return;
  const prefsPath = `${userPath(uid, 'settings')}/preferences`;
  const today = toDateKey();
  const cleanRoutine = normalizeRoutineTasks(
    routineTitles.length > 0 ? routineTitles : DEFAULT_DAILY_ROUTINE_TASKS,
  );

  const existingTasksSnap = await getDocs(
    query(collection(db, userPath(uid, 'tasks')), where('ownerId', '==', uid), limit(1)),
  );
  if (!existingTasksSnap.empty) {
    await updateDoc(doc(db, prefsPath), {
      seeded: true,
      dailyRoutineTasks: cleanRoutine,
      updatedAt: serverTimestamp(),
    });
    return;
  }

  const batch = writeBatch(db);

  for (const title of cleanRoutine) {
    const ref = doc(collection(db, userPath(uid, 'tasks')));
    batch.set(ref, {
      ownerId: uid,
      title,
      scheduledDate: today,
      status: 'open' as TaskStatus,
      blockerNote: '',
      folder: 'areas' as FolderId,
      sourceReviewId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const starterNotes: { title: string; folder: FolderId; content: string; tags: string[] }[] = [
    {
      title: 'How Journal works',
      folder: 'journal',
      content:
        'Anything tied to a specific date lives here: daily check-ins, trip logs, medical visit dates, and saved Saturday weekly reviews.',
      tags: ['guide'],
    },
    {
      title: 'How Projects works',
      folder: 'projects',
      content:
        'Things that have a clear finish line. Once a project is done, move its note to Archive so this folder stays short.',
      tags: ['guide'],
    },
    {
      title: 'How Areas works',
      folder: 'areas',
      content:
        'Ongoing responsibilities that never really end: health, sleep, family, home, and long-term finances (without storing passwords or account PINs).',
      tags: ['guide', 'health'],
    },
    {
      title: 'How Resources works',
      folder: 'resources',
      content:
        'Reference material you want to find in under a minute: recipes, manuals, reading notes, checklists, and evergreen facts.',
      tags: ['guide'],
    },
    {
      title: 'How Archive works',
      folder: 'archive',
      content:
        'Finished projects and old notes you want to keep out of the way without deleting.',
      tags: ['guide'],
    },
  ];

  for (const n of starterNotes) {
    const ref = doc(collection(db, userPath(uid, 'notes')));
    batch.set(ref, {
      ownerId: uid,
      title: n.title,
      folder: n.folder,
      content: n.content,
      noteDate: today,
      tags: n.tags,
      pinned: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, prefsPath), {
    seeded: true,
    dailyRoutineTasks: cleanRoutine,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath(uid, 'tasks'));
  }
}
