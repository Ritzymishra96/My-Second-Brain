import { useEffect, useState, type FormEvent } from 'react';
import { Bell, CalendarPlus, Plus, RotateCcw, Trash2, User, X } from 'lucide-react';
import { DEFAULT_DAILY_ROUTINE_TASKS, DEFAULT_REMINDER_TIME, LIMITS } from '../lib/types';
import { updateProfileAndRoutine } from '../lib/store';
import {
  downloadCalendarRemindersIcs,
  formatReminderTime,
  getNotificationStatus,
  requestNotificationPermission,
  showBrowserNotification,
  type NotificationStatus,
} from '../lib/reminders';

interface ProfileModalProps {
  uid: string;
  open: boolean;
  email: string;
  initialDisplayName: string;
  initialRoutineTasks: string[];
  initialSleepTargetHours: number;
  initialSleepFloorNights: number;
  initialReminderEnabled: boolean;
  initialReminderTime: string;
  onClose: () => void;
  onSaved: () => void;
}

export function ProfileModal({
  uid,
  open,
  email,
  initialDisplayName,
  initialRoutineTasks,
  initialSleepTargetHours,
  initialSleepFloorNights,
  initialReminderEnabled,
  initialReminderTime,
  onClose,
  onSaved,
}: ProfileModalProps) {
  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [routineTasks, setRoutineTasks] = useState<string[]>(initialRoutineTasks);
  const [newRoutineTitle, setNewRoutineTitle] = useState('');
  const [sleepTarget, setSleepTarget] = useState(String(initialSleepTargetHours));
  const [sleepFloor, setSleepFloor] = useState(String(initialSleepFloorNights));
  const [reminderEnabled, setReminderEnabled] = useState(initialReminderEnabled);
  const [reminderTime, setReminderTime] = useState(initialReminderTime || DEFAULT_REMINDER_TIME);
  const [notifStatus, setNotifStatus] = useState<NotificationStatus>('default');
  const [calendarDownloaded, setCalendarDownloaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDisplayName(initialDisplayName);
    setRoutineTasks(initialRoutineTasks);
    setNewRoutineTitle('');
    setSleepTarget(String(initialSleepTargetHours));
    setSleepFloor(String(initialSleepFloorNights));
    setReminderEnabled(initialReminderEnabled);
    setReminderTime(initialReminderTime || DEFAULT_REMINDER_TIME);
    setNotifStatus(getNotificationStatus());
    setCalendarDownloaded(false);
    setError(null);
  }, [
    open,
    initialDisplayName,
    initialRoutineTasks,
    initialSleepTargetHours,
    initialSleepFloorNights,
    initialReminderEnabled,
    initialReminderTime,
  ]);

  if (!open) return null;

  function handleAddRoutineItem() {
    const clean = newRoutineTitle.trim().slice(0, LIMITS.DAILY_ROUTINE_ITEM_MAX);
    if (!clean) return;
    if (routineTasks.length >= LIMITS.DAILY_ROUTINE_MAX) {
      setError(`You can keep up to ${LIMITS.DAILY_ROUTINE_MAX} daily routine tasks.`);
      return;
    }
    if (routineTasks.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setError('That task is already in your daily routine.');
      return;
    }
    setRoutineTasks((prev) => [...prev, clean]);
    setNewRoutineTitle('');
    setError(null);
  }

  function handleUpdateRoutineItem(index: number, value: string) {
    setRoutineTasks((prev) => prev.map((item, i) => (i === index ? value : item)));
  }

  function handleRemoveRoutineItem(index: number) {
    setRoutineTasks((prev) => prev.filter((_, i) => i !== index));
  }

  function handleResetDefault() {
    setRoutineTasks([...DEFAULT_DAILY_ROUTINE_TASKS]);
    setError(null);
  }

  async function handleToggleReminder(next: boolean) {
    setReminderEnabled(next);
    if (next) {
      const current = getNotificationStatus();
      if (current === 'default') {
        const requested = await requestNotificationPermission();
        setNotifStatus(requested);
      } else {
        setNotifStatus(current);
      }
    }
  }

  function handleDownloadCalendar() {
    downloadCalendarRemindersIcs({
      reminderTime,
      routineTasks,
    });
    setCalendarDownloaded(true);
  }

  function handleTestNotification() {
    showBrowserNotification(
      'My Second Brain — Reminder test',
      `Your daily reminder is set for ${formatReminderTime(reminderTime)}.`,
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const parsedTarget = Number(sleepTarget);
      const parsedFloor = Number(sleepFloor);
      await updateProfileAndRoutine(uid, {
        displayName,
        dailyRoutineTasks: routineTasks,
        sleepTargetHours: Number.isFinite(parsedTarget) ? parsedTarget : initialSleepTargetHours,
        sleepFloorNights: Number.isFinite(parsedFloor) ? parsedFloor : initialSleepFloorNights,
        dailyReminderEnabled: reminderEnabled,
        dailyReminderTime: reminderTime,
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#11161A]/35 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white border border-[#E3E6EA] rounded-2xl shadow-lg overflow-hidden max-h-[90dvh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#E3E6EA] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#EEF5F1] text-[#1E5641] flex items-center justify-center shrink-0">
              <User className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="profile-modal-title"
                className="font-display text-base font-semibold text-[#11161A]"
              >
                Profile &amp; daily routine
              </h2>
              <p className="text-xs text-[#6E7780] truncate">{email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile dialog"
            className="p-2 text-[#6E7780] hover:text-[#11161A] hover:bg-[#F7F8F9] rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-5 flex-1">
          <div>
            <label htmlFor="profile-name" className="block text-xs font-medium text-[#525B63] mb-1.5">
              Display name
            </label>
            <input
              id="profile-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={LIMITS.DISPLAY_NAME_MAX}
              placeholder="Your name"
              className="w-full px-3 py-2 text-sm text-[#11161A] bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg focus:outline-none focus:border-[#1E5641]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="profile-sleep-target"
                className="block text-xs font-medium text-[#525B63] mb-1.5"
              >
                Sleep target (hours)
              </label>
              <input
                id="profile-sleep-target"
                type="number"
                step="0.5"
                min="4"
                max="12"
                value={sleepTarget}
                onChange={(e) => setSleepTarget(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums text-[#11161A] bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg focus:outline-none focus:border-[#1E5641]"
              />
            </div>
            <div>
              <label
                htmlFor="profile-sleep-floor"
                className="block text-xs font-medium text-[#525B63] mb-1.5"
              >
                Weekly floor (nights)
              </label>
              <input
                id="profile-sleep-floor"
                type="number"
                step="1"
                min="1"
                max="7"
                value={sleepFloor}
                onChange={(e) => setSleepFloor(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums text-[#11161A] bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg focus:outline-none focus:border-[#1E5641]"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-[#525B63]">
                Daily routine tasks ({routineTasks.length}/{LIMITS.DAILY_ROUTINE_MAX})
              </label>
              <button
                type="button"
                onClick={handleResetDefault}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1E5641] hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset to 6 defaults
              </button>
            </div>

            <div className="space-y-2">
              {routineTasks.map((task, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="w-5 text-xs font-mono tabular-nums text-[#6E7780] text-right shrink-0">
                    {idx + 1}.
                  </span>
                  <input
                    type="text"
                    value={task}
                    onChange={(e) => handleUpdateRoutineItem(idx, e.target.value)}
                    maxLength={LIMITS.DAILY_ROUTINE_ITEM_MAX}
                    aria-label={`Daily routine task ${idx + 1}`}
                    className="flex-1 min-w-0 px-3 py-1.5 text-sm text-[#11161A] bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg focus:outline-none focus:border-[#1E5641]"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveRoutineItem(idx)}
                    aria-label={`Remove ${task}`}
                    className="p-2 text-[#6E7780] hover:text-[#DC2626] hover:bg-[#FEE2E2]/40 rounded-lg cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {routineTasks.length < LIMITS.DAILY_ROUTINE_MAX && (
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={newRoutineTitle}
                  onChange={(e) => setNewRoutineTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddRoutineItem();
                    }
                  }}
                  maxLength={LIMITS.DAILY_ROUTINE_ITEM_MAX}
                  placeholder="Add another daily task..."
                  className="flex-1 min-w-0 px-3 py-2 text-sm text-[#11161A] placeholder:text-[#6E7780] bg-white border border-[#E3E6EA] rounded-lg focus:outline-none focus:border-[#1E5641]"
                />
                <button
                  type="button"
                  onClick={handleAddRoutineItem}
                  disabled={!newRoutineTitle.trim()}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-[#1E5641] bg-[#EEF5F1] hover:bg-[#DCEAE3] disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
            )}
            <p className="text-xs text-[#6E7780]">
              These tasks can be added to any day in one click without creating duplicates.
            </p>
          </div>

          <div className="pt-4 border-t border-[#E3E6EA] space-y-3">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#1E5641]" />
              <h3 className="text-sm font-semibold text-[#11161A]">Daily &amp; weekly reminders</h3>
            </div>

            <div className="grid sm:grid-cols-2 gap-3 items-end">
              <div>
                <label
                  htmlFor="profile-reminder-time"
                  className="block text-xs font-medium text-[#525B63] mb-1.5"
                >
                  Daily check-in time
                </label>
                <input
                  id="profile-reminder-time"
                  type="time"
                  value={reminderTime}
                  onChange={(e) => setReminderTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums text-[#11161A] bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg focus:outline-none focus:border-[#1E5641]"
                />
              </div>

              <label className="flex items-center justify-between gap-3 px-3 py-2 bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg cursor-pointer min-h-[40px]">
                <span className="text-xs font-medium text-[#11161A]">In-app reminder</span>
                <input
                  type="checkbox"
                  checked={reminderEnabled}
                  onChange={(e) => void handleToggleReminder(e.target.checked)}
                  className="w-4 h-4 accent-[#1E5641] cursor-pointer"
                />
              </label>
            </div>

            {reminderEnabled && (
              <div className="text-xs text-[#525B63] bg-[#EEF5F1]/70 border border-[#DCEAE3] rounded-lg px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <span>
                  {notifStatus === 'granted'
                    ? `Alerts enabled for ${formatReminderTime(reminderTime)} while the app is open.`
                    : notifStatus === 'denied'
                      ? `Browser notifications are blocked — you’ll still see an in-app banner at ${formatReminderTime(reminderTime)}.`
                      : `An in-app banner will appear at ${formatReminderTime(reminderTime)} while this tab is open.`}
                </span>
                {notifStatus === 'granted' && (
                  <button
                    type="button"
                    onClick={handleTestNotification}
                    className="font-medium text-[#1E5641] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Test alert
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg p-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#11161A]">
                  Phone &amp; calendar alerts (.ics)
                </p>
                <p className="text-[11px] text-[#6E7780]">
                  Import once into Google or Apple Calendar for daily {formatReminderTime(reminderTime)} &amp; Saturday 10:00 AM alerts even when the app is closed.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadCalendar}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E5641] bg-[#EEF5F1] hover:bg-[#DCEAE3] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                {calendarDownloaded ? 'Downloaded .ics' : 'Download .ics'}
              </button>
            </div>
          </div>

          {error && (
            <p className="text-xs text-[#DC2626] bg-[#FEE2E2]/40 border border-[#FECACA] rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E3E6EA]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-[#525B63] hover:text-[#11161A] hover:bg-[#F7F8F9] rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1E5641] hover:bg-[#164232] disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {saving ? 'Saving...' : 'Save profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
