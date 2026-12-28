import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  ListPlus,
  MessageSquare,
  Minus,
  Moon,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  addDays,
  FOLDERS,
  formatFullDate,
  formatReadableDate,
  getFolderLabel,
  getWeekBoundsEndingSaturday,
  LIMITS,
  toDateKey,
  type DailyLogRecord,
  type FolderId,
  type TaskRecord,
  type TaskStatus,
} from '../lib/types';
import { formatReminderTime } from '../lib/reminders';
import {
  addRoutineTasksForDate,
  createTask,
  deleteTask,
  saveDailyLog,
  seedWeekOneStarter,
  subscribeSingleDailyLog,
  subscribeTasksForDate,
  updateTaskBlocker,
  updateTaskDetails,
  updateTaskStatus,
} from '../lib/store';

interface DailyViewProps {
  uid: string;
  currentWeekLogs: DailyLogRecord[];
  earlierOpenTasks: TaskRecord[];
  dailyRoutineTasks: string[];
  dailyReminderEnabled: boolean;
  dailyReminderTime: string;
  sleepTargetHours: number;
  sleepFloorNights: number;
  seeded: boolean;
  totalNotesCount: number;
  onNotesChanged: () => void;
  onDataMutated: () => void;
  onOpenProfile: () => void;
  onJumpToView: (view: 'sleep' | 'review' | 'notes') => void;
}

export function DailyView({
  uid,
  currentWeekLogs,
  earlierOpenTasks,
  dailyRoutineTasks,
  dailyReminderEnabled,
  dailyReminderTime,
  sleepTargetHours,
  sleepFloorNights,
  seeded,
  totalNotesCount,
  onNotesChanged,
  onDataMutated,
  onOpenProfile,
  onJumpToView,
}: DailyViewProps) {
  const today = toDateKey();
  const [selectedDate, setSelectedDate] = useState(today);
  const [dateTasks, setDateTasks] = useState<TaskRecord[]>([]);
  const [tasksLoading, setTasksLoading] = useState(true);
  const [externalLog, setExternalLog] = useState<DailyLogRecord | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [newFolder, setNewFolder] = useState<FolderId>('projects');
  const [adding, setAdding] = useState(false);

  const [editingBlockerId, setEditingBlockerId] = useState<string | null>(null);
  const [blockerDraft, setBlockerDraft] = useState('');

  const [commentDraft, setCommentDraft] = useState('');
  const [sleepDraft, setSleepDraft] = useState('');
  const [energyDraft, setEnergyDraft] = useState<number | null>(null);
  const [savingLog, setSavingLog] = useState(false);
  const [logSavedNotice, setLogSavedNotice] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [loadingRoutine, setLoadingRoutine] = useState(false);

  const currentWeekBounds = useMemo(() => getWeekBoundsEndingSaturday(today), [today]);
  const isInCurrentWeek =
    selectedDate >= currentWeekBounds.weekStart && selectedDate <= currentWeekBounds.weekEnd;

  // Scoped listener: reads ONLY tasks scheduled for selectedDate
  useEffect(() => {
    setTasksLoading(true);
    const unsub = subscribeTasksForDate(uid, selectedDate, (items) => {
      setDateTasks(items);
      setTasksLoading(false);
    });
    return unsub;
  }, [uid, selectedDate]);

  // Only open a single-doc listener when browsing a date outside the already-loaded current week
  useEffect(() => {
    if (isInCurrentWeek) {
      setExternalLog(null);
      return;
    }
    const unsub = subscribeSingleDailyLog(uid, selectedDate, setExternalLog);
    return unsub;
  }, [uid, selectedDate, isInCurrentWeek]);

  const activeLog = useMemo(() => {
    if (isInCurrentWeek) {
      return currentWeekLogs.find((l) => l.date === selectedDate) ?? null;
    }
    return externalLog;
  }, [isInCurrentWeek, currentWeekLogs, selectedDate, externalLog]);

  useEffect(() => {
    setCommentDraft(activeLog?.comment ?? '');
    setSleepDraft(typeof activeLog?.sleepHours === 'number' ? String(activeLog.sleepHours) : '');
    setEnergyDraft(typeof activeLog?.energy === 'number' ? activeLog.energy : null);
    setLogSavedNotice(false);
  }, [activeLog, selectedDate]);

  const weekSleepHitCount = useMemo(() => {
    return currentWeekLogs.filter(
      (l) => typeof l.sleepHours === 'number' && l.sleepHours >= sleepTargetHours,
    ).length;
  }, [currentWeekLogs, sleepTargetHours]);

  const doneCount = dateTasks.filter((t) => t.status === 'done').length;
  const notDoneCount = dateTasks.filter((t) => t.status === 'not_done').length;
  const blockedCount = dateTasks.filter((t) => t.blockerNote.trim().length > 0).length;
  const missingRoutineTasks = useMemo(() => {
    const existingSet = new Set(dateTasks.map((t) => t.title.trim().toLowerCase()));
    return dailyRoutineTasks.filter((t) => t.trim() && !existingSet.has(t.trim().toLowerCase()));
  }, [dailyRoutineTasks, dateTasks]);

  const hasAnyData =
    dateTasks.length > 0 ||
    earlierOpenTasks.length > 0 ||
    currentWeekLogs.length > 0 ||
    totalNotesCount > 0;

  async function handleAddTask(e: FormEvent) {
    e.preventDefault();
    if (!newTitle.trim() || adding) return;
    setAdding(true);
    try {
      await createTask(uid, {
        title: newTitle,
        scheduledDate: selectedDate,
        folder: newFolder,
      });
      setNewTitle('');
      onDataMutated();
    } finally {
      setAdding(false);
    }
  }

  async function handleToggleDone(task: TaskRecord) {
    const next: TaskStatus = task.status === 'done' ? 'open' : 'done';
    await updateTaskStatus(uid, task.id, next);
    onDataMutated();
  }

  async function handleToggleNotDone(task: TaskRecord) {
    const next: TaskStatus = task.status === 'not_done' ? 'open' : 'not_done';
    await updateTaskStatus(uid, task.id, next);
    onDataMutated();
  }

  async function handleSaveBlocker(taskId: string) {
    await updateTaskBlocker(uid, taskId, blockerDraft);
    setEditingBlockerId(null);
    setBlockerDraft('');
    onDataMutated();
  }

  async function handleMoveToToday(task: TaskRecord) {
    await updateTaskDetails(uid, task.id, {
      title: task.title,
      scheduledDate: today,
      status: task.status,
      blockerNote: task.blockerNote,
      folder: task.folder,
    });
    onDataMutated();
  }

  async function handleDeleteTask(taskId: string) {
    await deleteTask(uid, taskId);
    onDataMutated();
  }

  async function handleSaveDailyLog(e: FormEvent) {
    e.preventDefault();
    if (savingLog) return;
    setSavingLog(true);
    setLogSavedNotice(false);
    try {
      const parsedSleep = sleepDraft.trim() === '' ? undefined : Number(sleepDraft);
      // Pass known existence hint so Firestore skips a redundant getDoc before writing
      await saveDailyLog(
        uid,
        selectedDate,
        {
          comment: commentDraft,
          sleepHours: Number.isFinite(parsedSleep) ? parsedSleep : undefined,
          energy: energyDraft ?? undefined,
        },
        Boolean(activeLog),
      );
      setLogSavedNotice(true);
      onDataMutated();
    } finally {
      setSavingLog(false);
    }
  }

  async function handleSeedStarter() {
    if (seeding) return;
    setSeeding(true);
    try {
      await seedWeekOneStarter(uid, seeded, dailyRoutineTasks);
      onNotesChanged();
      onDataMutated();
    } finally {
      setSeeding(false);
    }
  }

  async function handleLoadRoutine() {
    if (loadingRoutine || missingRoutineTasks.length === 0) return;
    setLoadingRoutine(true);
    try {
      await addRoutineTasksForDate(
        uid,
        selectedDate,
        dailyRoutineTasks,
        dateTasks.map((t) => t.title),
      );
      onDataMutated();
    } finally {
      setLoadingRoutine(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Date switcher bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E3E6EA]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#11161A]">
            {selectedDate === today ? 'Today' : formatReadableDate(selectedDate)}
          </h1>
          <p className="text-sm text-[#525B63] mt-1 flex flex-wrap items-center gap-x-2">
            <span>{formatFullDate(selectedDate)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-xs tabular-nums">{selectedDate}</span>
            {dateTasks.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {doneCount} done, {notDoneCount} cleared{blockedCount > 0 ? `, ${blockedCount} blocked` : ''}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-1 bg-white border border-[#E3E6EA] rounded-lg p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSelectedDate(addDays(selectedDate, -1))}
            className="p-2 text-[#525B63] hover:text-[#11161A] hover:bg-[#F7F8F9] rounded-md cursor-pointer"
            aria-label="Previous day"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate(today)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
              selectedDate === today ? 'bg-[#EEF5F1] text-[#1E5641]' : 'text-[#525B63] hover:bg-[#F7F8F9]'
            }`}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate(addDays(selectedDate, 1))}
            className="p-2 text-[#525B63] hover:text-[#11161A] hover:bg-[#F7F8F9] rounded-md cursor-pointer"
            aria-label="Next day"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main 2-column desktop layout */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left: Daily tasks */}
        <section className="lg:col-span-7 space-y-5">
          <form
            onSubmit={handleAddTask}
            className="bg-white border border-[#E3E6EA] rounded-xl p-3 flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              maxLength={LIMITS.TASK_TITLE_MAX}
              placeholder="Add a task for this day..."
              aria-label="New task title"
              className="flex-1 min-w-0 px-3 py-2 text-sm text-[#11161A] placeholder:text-[#6E7780] bg-transparent rounded-lg focus:outline-none focus:bg-[#F7F8F9] min-h-[42px]"
            />
            <div className="flex items-center gap-2 shrink-0">
              <select
                value={newFolder}
                onChange={(e) => setNewFolder(e.target.value as FolderId)}
                aria-label="Task folder"
                className="px-2.5 py-2 text-xs font-medium text-[#525B63] bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg min-h-[42px] cursor-pointer"
              >
                {FOLDERS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={!newTitle.trim() || adding}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1E5641] hover:bg-[#164232] disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer min-h-[42px]"
              >
                <Plus className="w-4 h-4" />
                Add task
              </button>
            </div>
          </form>

          {/* Daily routine quick-load toolbar */}
          {dailyRoutineTasks.length > 0 && (seeded || hasAnyData) && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                {missingRoutineTasks.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleLoadRoutine}
                    disabled={loadingRoutine}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E5641] bg-[#EEF5F1] hover:bg-[#DCEAE3] disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <ListPlus className="w-3.5 h-3.5" />
                    {loadingRoutine
                      ? 'Adding routine...'
                      : `Load daily routine (${missingRoutineTasks.length})`}
                  </button>
                ) : (
                  <span className="text-xs text-[#166534] font-medium">
                    All {dailyRoutineTasks.length} routine tasks loaded for {selectedDate === today ? 'today' : selectedDate}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onOpenProfile}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#525B63] hover:text-[#11161A] hover:bg-white border border-transparent hover:border-[#E3E6EA] rounded-lg cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Edit profile &amp; routine
              </button>
            </div>
          )}

          {/* Starter prompt for brand-new accounts */}
          {!seeded && !tasksLoading && !hasAnyData && (
            <div className="bg-[#EEF5F1] border border-[#DCEAE3] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-[#113527] mb-1">Start with your daily routine</h2>
                <p className="text-sm text-[#1E5641]/90">
                  Add your {dailyRoutineTasks.length} daily tasks ({dailyRoutineTasks.slice(0, 3).join(', ')}...) and one guide note in each of your five folders.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSeedStarter}
                disabled={seeding}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1E5641] hover:bg-[#164232] disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
              >
                <Sparkles className="w-4 h-4" />
                {seeding ? 'Setting up...' : 'Load routine & folders'}
              </button>
            </div>
          )}

          {/* Task rows */}
          <div className="bg-white border border-[#E3E6EA] rounded-xl divide-y divide-[#E3E6EA]">
            {tasksLoading ? (
              <div className="p-6 space-y-3 animate-pulse">
                <div className="h-5 bg-[#F1F3F5] rounded w-3/4" />
                <div className="h-5 bg-[#F1F3F5] rounded w-1/2" />
              </div>
            ) : dateTasks.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm font-medium text-[#11161A] mb-1">No tasks scheduled for {selectedDate}</p>
                <p className="text-sm text-[#6E7780]">
                  Add a quick task above, or bring one forward from your Saturday review.
                </p>
              </div>
            ) : (
              dateTasks.map((task) => {
                const isDone = task.status === 'done';
                const isNotDone = task.status === 'not_done';
                const isEditingBlocker = editingBlockerId === task.id;
                return (
                  <div key={task.id} className="p-4 hover:bg-[#F7F8F9]/60">
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => handleToggleDone(task)}
                        aria-label={isDone ? 'Mark as open' : 'Mark as done'}
                        className={`mt-0.5 w-6 h-6 rounded-md border flex items-center justify-center shrink-0 cursor-pointer ${
                          isDone
                            ? 'bg-[#1E5641] border-[#1E5641] text-white'
                            : 'bg-white border-[#CBD2D9] hover:border-[#1E5641]'
                        }`}
                      >
                        {isDone && <Check className="w-3.5 h-3.5" />}
                      </button>

                      <div className="flex-1 min-w-0">
                        <p
                          className={`text-sm leading-snug ${
                            isDone
                              ? 'line-through text-[#6E7780]'
                              : isNotDone
                                ? 'line-through text-[#525B63]'
                                : 'text-[#11161A]'
                          }`}
                        >
                          {task.title}
                        </p>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#6E7780]">
                          <span>{getFolderLabel(task.folder)}</span>
                          {isDone && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#166534] font-medium">Done</span>
                            </>
                          )}
                          {isNotDone && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#475569] font-medium">Not done</span>
                            </>
                          )}
                          {task.sourceReviewId && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">From review {task.sourceReviewId}</span>
                            </>
                          )}
                          {task.blockerNote && !isEditingBlocker && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#B45309] inline-flex items-center gap-1 font-medium">
                                <AlertCircle className="w-3 h-3" />
                                {task.blockerNote}
                              </span>
                            </>
                          )}
                        </div>

                        {isEditingBlocker && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void handleSaveBlocker(task.id);
                            }}
                            className="mt-2.5 flex items-center gap-2"
                          >
                            <input
                              type="text"
                              value={blockerDraft}
                              onChange={(e) => setBlockerDraft(e.target.value)}
                              maxLength={LIMITS.BLOCKER_NOTE_MAX}
                              placeholder="Blocker note (e.g. travel, fever)"
                              autoFocus
                              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-[#F7F8F9] border border-[#E3E6EA] rounded-md text-[#11161A]"
                            />
                            <button
                              type="submit"
                              className="px-2.5 py-1.5 text-xs font-medium text-white bg-[#1E5641] rounded-md cursor-pointer whitespace-nowrap shrink-0"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingBlockerId(null)}
                              className="px-2 py-1.5 text-xs text-[#525B63] hover:text-[#11161A] cursor-pointer whitespace-nowrap shrink-0"
                            >
                              Cancel
                            </button>
                          </form>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleNotDone(task)}
                          title='Tick with "not done" (cleared without doing it)'
                          className={`px-2 py-1.5 text-xs rounded-md inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${
                            isNotDone
                              ? 'bg-[#E2E8F0] text-[#1E293B] font-medium'
                              : 'text-[#6E7780] hover:bg-[#F1F5F9] hover:text-[#11161A]'
                          }`}
                        >
                          <Minus className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Not done</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingBlockerId(task.id);
                            setBlockerDraft(task.blockerNote);
                          }}
                          title="Add blocker comment (e.g. travel, fever)"
                          aria-label="Edit blocker note"
                          className="p-2 text-[#6E7780] hover:text-[#B45309] hover:bg-[#FEF3C7]/40 rounded-md cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTask(task.id)}
                          aria-label="Delete task"
                          className="p-2 text-[#6E7780] hover:text-[#DC2626] hover:bg-[#FEE2E2]/40 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Carryover open tasks (only shown when viewing Today) */}
          {selectedDate === today && earlierOpenTasks.length > 0 && (
            <div className="pt-2">
              <h2 className="text-xs font-semibold text-[#525B63] mb-2.5 px-1">
                Earlier open tasks ({earlierOpenTasks.length})
              </h2>
              <div className="bg-white border border-[#E3E6EA] rounded-xl divide-y divide-[#E3E6EA]">
                {earlierOpenTasks.map((task) => (
                  <div key={task.id} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm text-[#11161A] truncate">{task.title}</p>
                      <p className="text-xs text-[#6E7780] font-mono tabular-nums mt-0.5">
                        {task.scheduledDate} · {getFolderLabel(task.folder)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleMoveToToday(task)}
                        className="px-2.5 py-1.5 text-xs font-medium text-[#1E5641] bg-[#EEF5F1] hover:bg-[#DCEAE3] rounded-md cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Move to today
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleNotDone(task)}
                        className="px-2.5 py-1.5 text-xs text-[#525B63] hover:bg-[#F1F5F9] rounded-md cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Not done
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Legend */}
          <p className="text-xs text-[#6E7780] px-1">
            Tick means done · “Not done” clears it without doing it · A short comment such as “travel” or “fever” marks a blocker.
          </p>
        </section>

        {/* Right: One Daily Comment & Sleep */}
        <aside className="lg:col-span-5 space-y-5">
          <form onSubmit={handleSaveDailyLog} className="bg-white border border-[#E3E6EA] rounded-xl p-5 space-y-4">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-[#11161A]">Daily check-in</h2>
              <span className="font-mono text-xs text-[#6E7780] tabular-nums">{selectedDate}</span>
            </div>
            <p className="text-sm text-[#525B63] -mt-2">
              About 2 minutes: leave one daily comment and log last night’s sleep.
            </p>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label htmlFor="daily-sleep" className="block text-xs font-medium text-[#525B63] mb-1.5">
                  Sleep (hours)
                </label>
                <input
                  id="daily-sleep"
                  type="number"
                  step="0.5"
                  min="0"
                  max="24"
                  value={sleepDraft}
                  onChange={(e) => setSleepDraft(e.target.value)}
                  placeholder="7"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums text-[#11161A] bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg min-h-[42px]"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-[#525B63] mb-1.5">Energy (1–5)</span>
                <div className="grid grid-cols-5 gap-1">
                  {[1, 2, 3, 4, 5].map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setEnergyDraft(energyDraft === lvl ? null : lvl)}
                      className={`min-h-[42px] text-xs font-mono tabular-nums rounded-lg border cursor-pointer ${
                        energyDraft === lvl
                          ? 'bg-[#1E5641] border-[#1E5641] text-white font-medium'
                          : 'bg-[#F7F8F9] border-[#E3E6EA] text-[#525B63] hover:text-[#11161A]'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="daily-comment" className="block text-xs font-medium text-[#525B63] mb-1.5">
                One daily comment
              </label>
              <textarea
                id="daily-comment"
                rows={3}
                value={commentDraft}
                onChange={(e) => setCommentDraft(e.target.value)}
                maxLength={LIMITS.DAILY_COMMENT_MAX}
                placeholder="Sleep 7, Energy 3"
                className="w-full px-3 py-2.5 text-sm text-[#11161A] placeholder:text-[#6E7780] bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg resize-y"
              />
              <p className="text-xs text-[#6E7780] mt-1 tabular-nums">
                {commentDraft.length} / {LIMITS.DAILY_COMMENT_MAX} characters
              </p>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="submit"
                disabled={savingLog}
                className="px-4 py-2 text-sm font-medium text-white bg-[#1E5641] hover:bg-[#164232] disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap shrink-0 min-h-[40px]"
              >
                {savingLog ? 'Saving...' : 'Save check-in'}
              </button>
              {logSavedNotice && (
                <span className="text-xs font-medium text-[#166534]">Saved for {selectedDate}</span>
              )}
            </div>
          </form>

          {/* Compact Sleep habit snapshot (current week) */}
          <div className="bg-white border border-[#E3E6EA] rounded-xl p-5">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#11161A]">
                <Moon className="w-4 h-4 text-[#1E5641]" />
                Sleep this week
              </span>
              <button
                type="button"
                onClick={() => onJumpToView('sleep')}
                className="text-xs font-medium text-[#1E5641] hover:underline cursor-pointer whitespace-nowrap shrink-0"
              >
                Open log
              </button>
            </div>
            <p className="text-2xl font-display font-semibold text-[#11161A] tabular-nums">
              {weekSleepHitCount}{' '}
              <span className="text-sm font-sans font-normal text-[#525B63]">
                of 7 nights at {sleepTargetHours}h+
              </span>
            </p>
            <p className="text-xs text-[#6E7780] mt-1.5 tabular-nums">
              Week {currentWeekBounds.weekStart} to {currentWeekBounds.weekEnd} · Floor: {sleepFloorNights} nights
              {weekSleepHitCount >= sleepFloorNights ? ' (floor met)' : ''}
            </p>
          </div>

          {/* Weekly loop reminder */}
          <div className="bg-white border border-[#E3E6EA] rounded-xl p-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[#11161A]">Saturday review</p>
              <p className="text-xs text-[#525B63] mt-0.5">
                Three questions, 10 minutes, one decision back to your list.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onJumpToView('review')}
              className="px-3 py-2 text-xs font-medium text-[#1E5641] bg-[#EEF5F1] hover:bg-[#DCEAE3] rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              Review
            </button>
          </div>

          {/* Daily reminder shortcut */}
          <div className="bg-white border border-[#E3E6EA] rounded-xl p-5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#11161A] inline-flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-[#1E5641]" />
                Reminders
              </p>
              <p className="text-xs text-[#525B63] mt-0.5">
                {dailyReminderEnabled
                  ? `Daily alert at ${formatReminderTime(dailyReminderTime)} (plus .ics for phone).`
                  : 'Set a daily alert time or add recurring phone calendar reminders.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenProfile}
              className="px-3 py-2 text-xs font-medium text-[#1E5641] bg-[#EEF5F1] hover:bg-[#DCEAE3] rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              {dailyReminderEnabled ? 'Manage' : 'Set up'}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
