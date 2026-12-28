import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import {
  addDays,
  formatReadableDate,
  getWeekBoundsEndingSaturday,
  LIMITS,
  toDateKey,
  type DailyLogRecord,
} from '../lib/types';
import {
  deleteDailyLog,
  fetchSleepLogsPage,
  PAGE_SIZES,
  saveDailyLog,
  updateSleepGoals,
} from '../lib/store';

interface SleepViewProps {
  uid: string;
  currentWeekLogs: DailyLogRecord[];
  sleepTargetHours: number;
  sleepFloorNights: number;
  onDataMutated: () => void;
}

export function SleepView({
  uid,
  currentWeekLogs,
  sleepTargetHours,
  sleepFloorNights,
  onDataMutated,
}: SleepViewProps) {
  const today = toDateKey();
  const [logs, setLogs] = useState<DailyLogRecord[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [dateInput, setDateInput] = useState(today);
  const [hoursInput, setHoursInput] = useState('7');
  const [noteInput, setNoteInput] = useState('');
  const [saving, setSaving] = useState(false);

  const [targetDraft, setTargetDraft] = useState(String(sleepTargetHours));
  const [floorDraft, setFloorDraft] = useState(String(sleepFloorNights));
  const [goalSaved, setGoalSaved] = useState(false);

  const loadFirstPage = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchSleepLogsPage(uid, null, PAGE_SIZES.SLEEP_LOGS);
      setLogs(res.items);
      setCursor(res.lastDoc);
      setHasMore(res.hasMore);
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    void loadFirstPage();
  }, [loadFirstPage]);

  async function handleLoadMore() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchSleepLogsPage(uid, cursor, PAGE_SIZES.SLEEP_LOGS);
      setLogs((prev) => {
        const seen = new Set(prev.map((l) => l.id));
        return [...prev, ...res.items.filter((l) => !seen.has(l.id))];
      });
      setCursor(res.lastDoc);
      setHasMore(res.hasMore);
    } finally {
      setLoadingMore(false);
    }
  }

  const sleepLogs = useMemo(
    () =>
      logs
        .filter((l) => typeof l.sleepHours === 'number')
        .sort((a, b) => b.date.localeCompare(a.date)),
    [logs],
  );

  const weekBounds = useMemo(() => getWeekBoundsEndingSaturday(today), [today]);

  const thisWeekLogs = useMemo(
    () =>
      currentWeekLogs.filter((l) => typeof l.sleepHours === 'number'),
    [currentWeekLogs],
  );

  const nightsAtTarget = thisWeekLogs.filter(
    (l) => (l.sleepHours ?? 0) >= sleepTargetHours,
  ).length;

  const avgWeek = thisWeekLogs.length
    ? thisWeekLogs.reduce((sum, l) => sum + (l.sleepHours ?? 0), 0) / thisWeekLogs.length
    : null;

  const last14Days = useMemo(() => {
    const out: { date: string; hours: number | null }[] = [];
    for (let i = 13; i >= 0; i -= 1) {
      const key = addDays(today, -i);
      const found = sleepLogs.find((l) => l.date === key);
      out.push({ date: key, hours: found?.sleepHours ?? null });
    }
    return out;
  }, [sleepLogs, today]);

  async function handleLogSleep(e: FormEvent) {
    e.preventDefault();
    const hours = Number(hoursInput);
    if (!Number.isFinite(hours) || hours < 0 || hours > 24 || saving) return;
    setSaving(true);
    try {
      const existing =
        logs.find((l) => l.date === dateInput) ??
        currentWeekLogs.find((l) => l.date === dateInput);
      const commentToSave = noteInput.trim() || existing?.comment || `Sleep ${hours}`;
      await saveDailyLog(
        uid,
        dateInput,
        {
          comment: commentToSave,
          sleepHours: hours,
          energy: existing?.energy,
        },
        existing ? true : undefined,
      );
      setNoteInput('');
      await loadFirstPage();
      onDataMutated();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(dateKey: string) {
    await deleteDailyLog(uid, dateKey);
    await loadFirstPage();
    onDataMutated();
  }

  async function handleSaveGoals(e: FormEvent) {
    e.preventDefault();
    const t = Number(targetDraft);
    const f = Number(floorDraft);
    if (!Number.isFinite(t) || !Number.isFinite(f)) return;
    await updateSleepGoals(uid, t, f);
    setGoalSaved(true);
    setTimeout(() => setGoalSaved(false), 2000);
  }

  const maxBarHours = Math.max(10, sleepTargetHours + 2);

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-[#E3E6EA]">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#11161A]">
          Sleep log
        </h1>
        <p className="text-sm text-[#525B63] mt-1">
          Start with one tracked habit. Target: {sleepTargetHours} hours or more. Floor for a bad week: {sleepTargetHours} hours on at least {sleepFloorNights} nights. Write the date beside every figure.
        </p>
      </div>

      {/* Summary strip */}
      <div className="grid sm:grid-cols-3 bg-white border border-[#E3E6EA] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-[#E3E6EA]">
        <div className="p-5">
          <p className="text-xs font-medium text-[#6E7780] mb-1">This week at target</p>
          <p className="font-display text-3xl font-semibold text-[#11161A] tabular-nums">
            {nightsAtTarget} <span className="text-sm font-sans font-normal text-[#525B63]">/ {sleepFloorNights} floor</span>
          </p>
          <p className="text-xs mt-1.5 font-medium text-[#525B63]">
            {nightsAtTarget >= sleepFloorNights ? (
              <span className="text-[#166534]">Weekly floor met</span>
            ) : (
              <span>{sleepFloorNights - nightsAtTarget} more night(s) to hit floor</span>
            )}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#6E7780] mb-1">Weekly average</p>
          <p className="font-display text-3xl font-semibold text-[#11161A] tabular-nums">
            {avgWeek !== null ? `${avgWeek.toFixed(1)}h` : '—'}
          </p>
          <p className="text-xs text-[#6E7780] mt-1.5 font-mono tabular-nums">
            {weekBounds.weekStart} to {weekBounds.weekEnd}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#6E7780] mb-1">Loaded nights</p>
          <p className="font-display text-3xl font-semibold text-[#11161A] tabular-nums">
            {sleepLogs.length}
          </p>
          <p className="text-xs text-[#6E7780] mt-1.5">
            {thisWeekLogs.length} logged this week
          </p>
        </div>
      </div>

      {/* Quick log + Goals */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleLogSleep} className="lg:col-span-8 bg-white border border-[#E3E6EA] rounded-xl p-5 space-y-4">
          <h2 className="font-display text-lg font-semibold text-[#11161A]">Record sleep figure</h2>
          <div className="grid sm:grid-cols-12 gap-3">
            <div className="sm:col-span-4">
              <label htmlFor="sleep-date" className="block text-xs font-medium text-[#525B63] mb-1.5">
                Date
              </label>
              <input
                id="sleep-date"
                type="date"
                value={dateInput}
                onChange={(e) => setDateInput(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg min-h-[42px]"
              />
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="sleep-hours" className="block text-xs font-medium text-[#525B63] mb-1.5">
                Hours slept
              </label>
              <input
                id="sleep-hours"
                type="number"
                step="0.5"
                min="0"
                max="24"
                value={hoursInput}
                onChange={(e) => setHoursInput(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg min-h-[42px]"
              />
            </div>
            <div className="sm:col-span-5">
              <label htmlFor="sleep-note" className="block text-xs font-medium text-[#525B63] mb-1.5">
                Optional daily comment
              </label>
              <input
                id="sleep-note"
                type="text"
                maxLength={LIMITS.DAILY_COMMENT_MAX}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Sleep 7, Energy 3"
                className="w-full px-3 py-2 text-sm bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg min-h-[42px]"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-medium text-white bg-[#1E5641] hover:bg-[#164232] disabled:opacity-60 rounded-lg cursor-pointer min-h-[40px]"
          >
            {saving ? 'Saving...' : 'Save sleep entry'}
          </button>
        </form>

        <form onSubmit={handleSaveGoals} className="lg:col-span-4 bg-white border border-[#E3E6EA] rounded-xl p-5 space-y-4">
          <h2 className="font-display text-lg font-semibold text-[#11161A]">Target & floor</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="goal-target" className="block text-xs font-medium text-[#525B63] mb-1.5">
                Target (hours)
              </label>
              <input
                id="goal-target"
                type="number"
                step="0.5"
                min="4"
                max="12"
                value={targetDraft}
                onChange={(e) => setTargetDraft(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg min-h-[42px]"
              />
            </div>
            <div>
              <label htmlFor="goal-floor" className="block text-xs font-medium text-[#525B63] mb-1.5">
                Floor (nights/wk)
              </label>
              <input
                id="goal-floor"
                type="number"
                step="1"
                min="1"
                max="7"
                value={floorDraft}
                onChange={(e) => setFloorDraft(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg min-h-[42px]"
              />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="px-3.5 py-2 text-xs font-medium text-[#1E5641] bg-[#EEF5F1] hover:bg-[#DCEAE3] rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              Update goals
            </button>
            {goalSaved && <span className="text-xs text-[#166534] font-medium">Updated</span>}
          </div>
        </form>
      </div>

      {/* Last 14 nights bar view */}
      <div className="bg-white border border-[#E3E6EA] rounded-xl p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
          <h2 className="font-display text-lg font-semibold text-[#11161A]">Last 14 nights</h2>
          <span className="text-xs text-[#6E7780] font-mono tabular-nums">
            Target line: {sleepTargetHours}h
          </span>
        </div>

        <div className="relative h-44 flex items-end gap-1.5 sm:gap-2.5 pt-4 pb-6">
          <div
            className="absolute left-0 right-0 border-t border-dashed border-[#1E5641]/60 pointer-events-none"
            style={{ bottom: `${Math.min(92, (sleepTargetHours / maxBarHours) * 78) + 18}%` }}
          />
          {last14Days.map((day) => {
            const pct = day.hours !== null ? Math.min(100, (day.hours / maxBarHours) * 100) : 0;
            const hit = day.hours !== null && day.hours >= sleepTargetHours;
            return (
              <div key={day.date} className="flex-1 flex flex-col items-center h-full justify-end min-w-0">
                <div className="w-full flex-1 flex items-end justify-center relative">
                  {day.hours !== null ? (
                    <div
                      className={`w-full max-w-[36px] rounded-t-md ${
                        hit ? 'bg-[#1E5641]' : 'bg-[#CBD2D9]'
                      }`}
                      style={{ height: `${Math.max(8, pct)}%` }}
                      title={`${day.date}: ${day.hours}h`}
                    />
                  ) : (
                    <div className="w-full max-w-[36px] h-[2px] bg-[#E3E6EA]" title={`${day.date}: not logged`} />
                  )}
                </div>
                <span className="text-[10px] font-mono tabular-nums text-[#6E7780] mt-2 truncate">
                  {day.date.slice(5)}
                </span>
                <span className="text-[10px] font-mono tabular-nums text-[#525B63] h-3.5">
                  {day.hours !== null ? `${day.hours}` : ''}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Paginated date-stamped ledger table */}
      <div className="bg-white border border-[#E3E6EA] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E3E6EA]">
          <h2 className="font-display text-lg font-semibold text-[#11161A]">Recorded entries</h2>
        </div>
        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            <div className="h-5 bg-[#F1F3F5] rounded w-full" />
            <div className="h-5 bg-[#F1F3F5] rounded w-2/3" />
          </div>
        ) : sleepLogs.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-[#11161A] mb-1">No sleep entries recorded yet</p>
            <p className="text-sm text-[#6E7780]">Use the form above to write your first date-stamped sleep figure.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F7F8F9] text-xs font-medium text-[#525B63] border-b border-[#E3E6EA]">
                <tr>
                  <th className="py-2.5 px-5 whitespace-nowrap">Date</th>
                  <th className="py-2.5 px-4 whitespace-nowrap text-right">Hours</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-4">Daily comment</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E6EA]">
                {sleepLogs.map((log) => {
                  const hours = log.sleepHours ?? 0;
                  const met = hours >= sleepTargetHours;
                  return (
                    <tr key={log.id} className="hover:bg-[#F7F8F9]/60">
                      <td className="py-3 px-5 whitespace-nowrap">
                        <span className="font-mono text-xs tabular-nums text-[#11161A]">{log.date}</span>
                        <span className="text-xs text-[#6E7780] ml-2 hidden sm:inline">
                          {formatReadableDate(log.date)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#11161A] whitespace-nowrap">
                        {hours.toFixed(1)}h
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs font-medium">
                        {met ? (
                          <span className="text-[#166534]">Target met</span>
                        ) : (
                          <span className="text-[#B45309]">Below target</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-[#525B63] max-w-xs truncate">
                        {log.comment || '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleDelete(log.date)}
                          aria-label={`Delete entry for ${log.date}`}
                          className="p-1.5 text-[#6E7780] hover:text-[#DC2626] rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {hasMore && (
        <button
          type="button"
          onClick={handleLoadMore}
          disabled={loadingMore}
          className="w-full py-2.5 text-xs font-medium text-[#1E5641] bg-white border border-[#E3E6EA] hover:bg-[#F7F8F9] disabled:opacity-60 rounded-lg cursor-pointer"
        >
          {loadingMore ? 'Loading older entries...' : 'Load 14 more days'}
        </button>
      )}
    </div>
  );
}
