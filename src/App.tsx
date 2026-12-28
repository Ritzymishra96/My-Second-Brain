import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  Bell,
  BookOpen,
  CheckSquare,
  Compass,
  Folder,
  LogOut,
  Moon,
  RefreshCw,
  Search,
  Shield,
  User as UserIcon,
  X,
} from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import {
  createDefaultPreferences,
  fetchFolderCounts,
  fetchNoteById,
  subscribeDailyLogsRange,
  subscribeEarlierOpenTasks,
  subscribePreferences,
  type FolderCounts,
} from './lib/store';
import {
  DEFAULT_DAILY_ROUTINE_TASKS,
  DEFAULT_REMINDER_TIME,
  DEFAULT_RULES_NOTE,
  FOLDERS,
  getWeekBoundsEndingSaturday,
  toDateKey,
  type DailyLogRecord,
  type FolderId,
  type NavView,
  type PreferencesRecord,
  type TaskRecord,
} from './lib/types';
import { AuthGate } from './components/AuthGate';
import { DailyView } from './components/DailyView';
import { NotesView } from './components/NotesView';
import { SleepView } from './components/SleepView';
import { ReviewView } from './components/ReviewView';
import { RulesView } from './components/RulesView';
import { PlanView } from './components/PlanView';
import { QuickSearchModal } from './components/QuickSearchModal';
import { ProfileModal } from './components/ProfileModal';
import {
  formatReminderTime,
  getMinutesOfDay,
  normalizeReminderTime,
  showBrowserNotification,
} from './lib/reminders';

const NAV_ITEMS: { id: NavView; label: string; icon: typeof CheckSquare }[] = [
  { id: 'daily', label: 'Daily', icon: CheckSquare },
  { id: 'notes', label: 'Notes', icon: BookOpen },
  { id: 'sleep', label: 'Sleep', icon: Moon },
  { id: 'review', label: 'Review', icon: RefreshCw },
  { id: 'rules', label: 'Rules', icon: Shield },
  { id: 'plan', label: 'Plan', icon: Compass },
];

const EMPTY_COUNTS: FolderCounts = {
  all: 0,
  journal: 0,
  projects: 0,
  areas: 0,
  resources: 0,
  archive: 0,
};

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<NavView>('daily');
  const [activeFolder, setActiveFolder] = useState<FolderId | 'all'>('all');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [reminderBannerOpen, setReminderBannerOpen] = useState(false);

  const [prefs, setPrefs] = useState<PreferencesRecord | null>(null);
  const [dataReady, setDataReady] = useState(false);
  const [currentWeekLogs, setCurrentWeekLogs] = useState<DailyLogRecord[]>([]);
  const [earlierOpenTasks, setEarlierOpenTasks] = useState<TaskRecord[]>([]);
  const [folderCounts, setFolderCounts] = useState<FolderCounts>(EMPTY_COUNTS);
  const [searchCacheVersion, setSearchCacheVersion] = useState(0);
  const initPrefsStartedRef = useRef(false);
  const userDisplayNameRef = useRef('');

  const today = toDateKey();
  const currentWeekBounds = useMemo(() => getWeekBoundsEndingSaturday(today), [today]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      userDisplayNameRef.current = nextUser?.displayName ?? '';
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setPrefs(null);
        setCurrentWeekLogs([]);
        setEarlierOpenTasks([]);
        setFolderCounts(EMPTY_COUNTS);
        setDataReady(false);
        setProfileOpen(false);
        setReminderBannerOpen(false);
        initPrefsStartedRef.current = false;
      }
    });
    return unsub;
  }, []);

  const uid = user?.uid ?? null;

  const refreshFolderCounts = useCallback(async () => {
    if (!uid) return;
    const counts = await fetchFolderCounts(uid);
    setFolderCounts(counts);
  }, [uid]);

  const bumpSearchCache = useCallback(() => {
    setSearchCacheVersion((v) => v + 1);
  }, []);

  // Scoped boot listeners: preferences (1 doc), current week dailyLogs (<=7 docs), earlier open tasks
  useEffect(() => {
    if (!authReady || !uid) return;

    const unsubPrefs = subscribePreferences(uid, ({ exists, data }) => {
      if (!exists) {
        if (!initPrefsStartedRef.current) {
          initPrefsStartedRef.current = true;
          void createDefaultPreferences(uid, userDisplayNameRef.current);
        }
        return;
      }
      setPrefs(data);
      setDataReady(true);
    });

    const unsubWeekLogs = subscribeDailyLogsRange(
      uid,
      currentWeekBounds.weekStart,
      currentWeekBounds.weekEnd,
      setCurrentWeekLogs,
    );

    const unsubEarlier = subscribeEarlierOpenTasks(uid, today, setEarlierOpenTasks);

    void fetchFolderCounts(uid).then(setFolderCounts);

    return () => {
      unsubPrefs();
      unsubWeekLogs();
      unsubEarlier();
    };
  }, [authReady, uid, currentWeekBounds.weekStart, currentWeekBounds.weekEnd, today]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  async function handleSignIn() {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      setAuthError(
        error instanceof Error
          ? error.message
          : 'Could not complete Google sign-in. Please try again.',
      );
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSignOut() {
    await signOut(auth);
  }

  function openFolder(folderId: FolderId) {
    setActiveFolder(folderId);
    setSelectedNoteId(null);
    setActiveView('notes');
  }

  async function openNoteById(noteId: string) {
    if (!uid) return;
    const found = await fetchNoteById(uid, noteId);
    if (found) setActiveFolder(found.folder);
    else setActiveFolder('journal');
    setSelectedNoteId(noteId);
    setActiveView('notes');
  }

  function handleNotesChanged() {
    void refreshFolderCounts();
    bumpSearchCache();
  }

  const dailyReminderEnabled = prefs?.dailyReminderEnabled ?? false;
  const dailyReminderTime = normalizeReminderTime(prefs?.dailyReminderTime ?? DEFAULT_REMINDER_TIME);

  // Local-only reminder timer (0 Firestore reads/writes; fires once per day when tab is open)
  useEffect(() => {
    if (!uid || !dailyReminderEnabled) {
      setReminderBannerOpen(false);
      return;
    }

    const storageKey = `msb_last_reminder_${uid}`;

    function checkReminder() {
      const now = new Date();
      const todayKey = toDateKey(now);
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      const targetMinutes = getMinutesOfDay(dailyReminderTime);
      if (nowMinutes < targetMinutes) return;

      let lastSent = '';
      try {
        lastSent = window.localStorage.getItem(storageKey) ?? '';
      } catch {
        // ignore storage access restrictions
      }
      if (lastSent === todayKey) return;

      try {
        window.localStorage.setItem(storageKey, todayKey);
      } catch {
        // ignore storage access restrictions
      }

      setReminderBannerOpen(true);
      showBrowserNotification(
        'My Second Brain — Daily check-in',
        'Time to tick off today’s tasks and log your sleep & energy.',
      );
    }

    checkReminder();
    const timer = window.setInterval(checkReminder, 30_000);
    return () => window.clearInterval(timer);
  }, [uid, dailyReminderEnabled, dailyReminderTime]);

  if (!authReady) {
    return (
      <div className="min-h-dvh bg-[#F7F8F9] flex items-center justify-center">
        <p className="text-sm text-[#6E7780]">Loading workspace...</p>
      </div>
    );
  }

  if (!user || !uid) {
    return <AuthGate onSignIn={handleSignIn} signingIn={signingIn} error={authError} />;
  }

  const sleepTargetHours = prefs?.sleepTargetHours ?? 7;
  const sleepFloorNights = prefs?.sleepFloorNights ?? 3;
  const rulesNote = prefs?.rulesNote ?? DEFAULT_RULES_NOTE;
  const aiAllowedFolders = prefs?.aiAllowedFolders ?? [];
  const completedMilestones = prefs?.completedMilestones ?? [];
  const designFreezeUntil = prefs?.designFreezeUntil ?? '';
  const profileDisplayName = prefs?.displayName?.trim() || user?.displayName || 'Personal account';
  const dailyRoutineTasks = prefs?.dailyRoutineTasks ?? DEFAULT_DAILY_ROUTINE_TASKS;

  return (
    <div className="min-h-dvh bg-[#F7F8F9] text-[#11161A] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-[240px] md:shrink-0 md:flex-col bg-white border-r border-[#E3E6EA] sticky top-0 h-dvh">
        <div className="px-5 pt-5 pb-4">
          <button
            type="button"
            onClick={() => setActiveView('daily')}
            className="font-display text-lg font-semibold tracking-tight text-[#11161A] whitespace-nowrap cursor-pointer"
          >
            My Second Brain
          </button>
        </div>

        <div className="px-3 pb-3">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="w-full px-3 py-2 text-xs text-[#6E7780] bg-[#F7F8F9] border border-[#E3E6EA] hover:border-[#CBD2D9] rounded-lg flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <Search className="w-3.5 h-3.5" />
              Find a fact
            </span>
            <span className="font-mono text-[10px]">⌘K</span>
          </button>
        </div>

        <nav className="px-3 space-y-0.5" aria-label="Primary navigation">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeView === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveView(id)}
                className={`w-full px-3 py-2 rounded-lg text-sm flex items-center gap-2.5 whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#EEF5F1] text-[#1E5641] font-semibold'
                    : 'text-[#525B63] hover:bg-[#F7F8F9] hover:text-[#11161A] font-medium'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {label}
              </button>
            );
          })}
        </nav>

        {/* Five Folders quick shortcuts (server aggregate counts) */}
        <div className="px-3 mt-6 pt-5 border-t border-[#E3E6EA] flex-1 overflow-y-auto">
          <p className="px-3 mb-1.5 text-[11px] font-semibold text-[#6E7780]">Five folders</p>
          <div className="space-y-0.5">
            {FOLDERS.map((folder) => {
              const count = folderCounts[folder.id] ?? 0;
              const isSelected = activeView === 'notes' && activeFolder === folder.id;
              return (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => openFolder(folder.id)}
                  className={`w-full px-3 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 cursor-pointer ${
                    isSelected
                      ? 'bg-[#F7F8F9] text-[#11161A] font-semibold'
                      : 'text-[#525B63] hover:bg-[#F7F8F9] hover:text-[#11161A]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <Folder className="w-3.5 h-3.5 text-[#6E7780] shrink-0" />
                    {folder.label}
                  </span>
                  <span className="font-mono tabular-nums text-[#6E7780]">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Account footer */}
        <div className="p-3 border-t border-[#E3E6EA]">
          <div className="px-1 py-1 flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              className="min-w-0 flex-1 text-left px-2 py-1 rounded-lg hover:bg-[#F7F8F9] cursor-pointer"
              title="Edit profile & daily routine"
            >
              <p className="text-xs font-medium text-[#11161A] truncate">
                {profileDisplayName}
              </p>
              <p className="text-[11px] text-[#6E7780] truncate">{user.email}</p>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              title="Sign out"
              aria-label="Sign out"
              className="p-2 text-[#6E7780] hover:text-[#11161A] hover:bg-[#F7F8F9] rounded-lg shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact mobile top bar */}
        <header className="md:hidden sticky top-0 z-30 bg-white border-b border-[#E3E6EA] px-4 h-13 flex items-center justify-between gap-3">
          <span className="font-display text-base font-semibold tracking-tight text-[#11161A] whitespace-nowrap shrink-0">
            My Second Brain
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Find a saved fact"
              className="p-2 text-[#525B63] hover:text-[#11161A] rounded-lg cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              aria-label="Profile and daily routine"
              className="p-2 text-[#525B63] hover:text-[#11161A] rounded-lg cursor-pointer"
            >
              <UserIcon className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              className="p-2 text-[#525B63] hover:text-[#11161A] rounded-lg cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1080px] mx-auto px-4 sm:px-6 lg:px-10 py-6 lg:py-9 pb-24 md:pb-12">
          {reminderBannerOpen && (
            <div className="mb-5 bg-[#EEF5F1] border border-[#DCEAE3] rounded-xl px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Bell className="w-4 h-4 text-[#1E5641] shrink-0" />
                <p className="text-sm text-[#113527]">
                  <span className="font-semibold">Daily check-in reminder ({formatReminderTime(dailyReminderTime)}):</span>{' '}
                  Tick off today’s tasks and add your sleep &amp; energy note.
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setActiveView('daily');
                    setReminderBannerOpen(false);
                  }}
                  className="px-2.5 py-1.5 text-xs font-medium text-white bg-[#1E5641] hover:bg-[#164232] rounded-lg cursor-pointer whitespace-nowrap"
                >
                  Open Daily
                </button>
                <button
                  type="button"
                  onClick={() => setReminderBannerOpen(false)}
                  aria-label="Dismiss reminder"
                  className="p-1.5 text-[#1E5641] hover:bg-[#DCEAE3] rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
          {!dataReady ? (
            <div className="space-y-4 animate-pulse">
              <div className="h-8 w-44 bg-[#E3E6EA] rounded-lg" />
              <div className="h-32 w-full bg-white border border-[#E3E6EA] rounded-xl" />
            </div>
          ) : (
            <>
              {activeView === 'daily' && (
                <DailyView
                  uid={uid}
                  currentWeekLogs={currentWeekLogs}
                  earlierOpenTasks={earlierOpenTasks}
                  dailyRoutineTasks={dailyRoutineTasks}
                  dailyReminderEnabled={dailyReminderEnabled}
                  dailyReminderTime={dailyReminderTime}
                  sleepTargetHours={sleepTargetHours}
                  sleepFloorNights={sleepFloorNights}
                  seeded={prefs?.seeded ?? false}
                  totalNotesCount={folderCounts.all}
                  onNotesChanged={handleNotesChanged}
                  onDataMutated={bumpSearchCache}
                  onOpenProfile={() => setProfileOpen(true)}
                  onJumpToView={(view) => setActiveView(view)}
                />
              )}
              {activeView === 'notes' && (
                <NotesView
                  uid={uid}
                  activeFolder={activeFolder}
                  onSelectFolder={setActiveFolder}
                  selectedNoteId={selectedNoteId}
                  onSelectNoteId={setSelectedNoteId}
                  folderCounts={folderCounts}
                  onNotesChanged={handleNotesChanged}
                />
              )}
              {activeView === 'sleep' && (
                <SleepView
                  uid={uid}
                  currentWeekLogs={currentWeekLogs}
                  sleepTargetHours={sleepTargetHours}
                  sleepFloorNights={sleepFloorNights}
                  onDataMutated={bumpSearchCache}
                />
              )}
              {activeView === 'review' && (
                <ReviewView
                  uid={uid}
                  sleepTargetHours={sleepTargetHours}
                  sleepFloorNights={sleepFloorNights}
                  onOpenNote={(id) => void openNoteById(id)}
                  onOpenDaily={() => setActiveView('daily')}
                  onNotesChanged={handleNotesChanged}
                  onDataMutated={bumpSearchCache}
                />
              )}
              {activeView === 'rules' && (
                <RulesView
                  uid={uid}
                  rulesNote={rulesNote}
                  aiAllowedFolders={aiAllowedFolders}
                />
              )}
              {activeView === 'plan' && (
                <PlanView
                  uid={uid}
                  currentWeekLogs={currentWeekLogs}
                  totalNotesCount={folderCounts.all}
                  completedMilestones={completedMilestones}
                  designFreezeUntil={designFreezeUntil}
                  onOpenSearch={() => setSearchOpen(true)}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-[#E3E6EA] grid grid-cols-6 h-14"
      >
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeView === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveView(id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
                active ? 'text-[#1E5641]' : 'text-[#6E7780]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      <QuickSearchModal
        uid={uid}
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        cacheVersion={searchCacheVersion}
        onSelectNote={(note) => {
          setActiveFolder(note.folder);
          setSelectedNoteId(note.id);
          setActiveView('notes');
        }}
        onSelectDaily={() => setActiveView('daily')}
      />

      <ProfileModal
        uid={uid}
        open={profileOpen}
        email={user.email ?? ''}
        initialDisplayName={prefs?.displayName ?? user.displayName ?? ''}
        initialRoutineTasks={dailyRoutineTasks}
        initialSleepTargetHours={sleepTargetHours}
        initialSleepFloorNights={sleepFloorNights}
        initialReminderEnabled={dailyReminderEnabled}
        initialReminderTime={dailyReminderTime}
        onClose={() => setProfileOpen(false)}
        onSaved={bumpSearchCache}
      />
    </div>
  );
}
