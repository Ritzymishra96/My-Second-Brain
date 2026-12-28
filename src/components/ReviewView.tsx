import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import {
  addDays,
  formatReadableDate,
  getWeekBoundsEndingSaturday,
  LIMITS,
  toDateKey,
  type DailyLogRecord,
  type TaskRecord,
  type WeeklyReviewRecord,
} from '../lib/types';
import {
  archiveReviewToJournal,
  fetchDailyLogsRange,
  fetchReviewByWeekEnd,
  fetchReviewsPage,
  fetchTasksRange,
  PAGE_SIZES,
  saveWeeklyReview,
  sendReviewDecisionToDaily,
} from '../lib/store';

interface ReviewViewProps {
  uid: string;
  sleepTargetHours: number;
  sleepFloorNights: number;
  onOpenNote: (noteId: string) => void;
  onOpenDaily: () => void;
  onNotesChanged: () => void;
  onDataMutated: () => void;
}

export function ReviewView({
  uid,
  sleepTargetHours,
  sleepFloorNights,
  onOpenNote,
  onOpenDaily,
  onNotesChanged,
  onDataMutated,
}: ReviewViewProps) {
  const today = toDateKey();
  const [anchorDate, setAnchorDate] = useState(today);
  const weekBounds = useMemo(() => getWeekBoundsEndingSaturday(anchorDate), [anchorDate]);

  const [weekTasks, setWeekTasks] = useState<TaskRecord[]>([]);
  const [weekLogs, setWeekLogs] = useState<DailyLogRecord[]>([]);
  const [activeReview, setActiveReview] = useState<WeeklyReviewRecord | null>(null);
  const [loadingWeek, setLoadingWeek] = useState(true);

  const [pastReviews, setPastReviews] = useState<WeeklyReviewRecord[]>([]);
  const [reviewsCursor, setReviewsCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMoreReviews, setHasMoreReviews] = useState(false);
  const [loadingMoreReviews, setLoadingMoreReviews] = useState(false);

  const [didWell, setDidWell] = useState('');
  const [skipped, setSkipped] = useState('');
  const [oneThing, setOneThing] = useState('');
  const [completed, setCompleted] = useState(false);

  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [notice, setNotice] = useState('');

  const loadWeekData = useCallback(async () => {
    setLoadingWeek(true);
    try {
      const [tasksRes, logsRes, reviewRes] = await Promise.all([
        fetchTasksRange(uid, weekBounds.weekStart, weekBounds.weekEnd),
        fetchDailyLogsRange(uid, weekBounds.weekStart, weekBounds.weekEnd),
        fetchReviewByWeekEnd(uid, weekBounds.weekEnd),
      ]);
      setWeekTasks(tasksRes);
      setWeekLogs(logsRes.sort((a, b) => a.date.localeCompare(b.date)));
      setActiveReview(reviewRes);
    } finally {
      setLoadingWeek(false);
    }
  }, [uid, weekBounds.weekStart, weekBounds.weekEnd]);

  const loadPastReviews = useCallback(async () => {
    const res = await fetchReviewsPage(uid, null, PAGE_SIZES.REVIEWS);
    setPastReviews(res.items);
    setReviewsCursor(res.lastDoc);
    setHasMoreReviews(res.hasMore);
  }, [uid]);

  useEffect(() => {
    void loadWeekData();
  }, [loadWeekData]);

  useEffect(() => {
    void loadPastReviews();
  }, [loadPastReviews]);

  useEffect(() => {
    setDidWell(activeReview?.didWell ?? '');
    setSkipped(activeReview?.skipped ?? '');
    setOneThing(activeReview?.oneThingNextWeek ?? '');
    setCompleted(activeReview?.completed ?? false);
    setNotice('');
  }, [activeReview, weekBounds.weekEnd]);

  async function handleLoadMoreReviews() {
    if (!reviewsCursor || loadingMoreReviews) return;
    setLoadingMoreReviews(true);
    try {
      const res = await fetchReviewsPage(uid, reviewsCursor, PAGE_SIZES.REVIEWS);
      setPastReviews((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...res.items.filter((r) => !seen.has(r.id))];
      });
      setReviewsCursor(res.lastDoc);
      setHasMoreReviews(res.hasMore);
    } finally {
      setLoadingMoreReviews(false);
    }
  }

  const doneTasks = weekTasks.filter((t) => t.status === 'done');
  const clearedTasks = weekTasks.filter((t) => t.status === 'not_done');
  const blockedTasks = weekTasks.filter((t) => t.blockerNote.trim().length > 0);
  const openTasks = weekTasks.filter((t) => t.status === 'open');

  const sleepHitNights = weekLogs.filter(
    (l) => typeof l.sleepHours === 'number' && l.sleepHours >= sleepTargetHours,
  ).length;

  const sleepLoggedNights = weekLogs.filter((l) => typeof l.sleepHours === 'number').length;

  const nextWeekStartDate = addDays(weekBounds.weekEnd, 1);

  async function handleSave(markComplete?: boolean) {
    if (saving) return;
    setSaving(true);
    setNotice('');
    const nextDone = typeof markComplete === 'boolean' ? markComplete : completed;
    try {
      await saveWeeklyReview(
        uid,
        weekBounds.weekStart,
        weekBounds.weekEnd,
        {
          didWell,
          skipped,
          oneThingNextWeek: oneThing,
          completed: nextDone,
        },
        Boolean(activeReview),
      );
      setCompleted(nextDone);
      setNotice(nextDone ? 'Weekly review marked done.' : 'Draft saved.');
      await Promise.all([loadWeekData(), loadPastReviews()]);
      onDataMutated();
    } finally {
      setSaving(false);
    }
  }

  async function handleSendDecision() {
    if (!oneThing.trim() || sending) return;
    setSending(true);
    setNotice('');
    try {
      const target = nextWeekStartDate < today ? today : nextWeekStartDate;
      await sendReviewDecisionToDaily(
        uid,
        weekBounds.weekStart,
        weekBounds.weekEnd,
        oneThing,
        target,
        Boolean(activeReview),
      );
      setNotice(`Sent to Daily list for ${target}.`);
      await Promise.all([loadWeekData(), loadPastReviews()]);
      onDataMutated();
    } finally {
      setSending(false);
    }
  }

  async function handleArchiveToJournal() {
    if (archiving) return;
    setArchiving(true);
    setNotice('');
    try {
      const sleepLine = `Sleep: ${sleepHitNights} of ${sleepLoggedNights} logged nights at ${sleepTargetHours}h+ (floor: ${sleepFloorNights})`;
      // Single atomic writeBatch: saves review + creates Journal note + links note ID
      const noteId = await archiveReviewToJournal(
        uid,
        {
          weekStart: weekBounds.weekStart,
          weekEnd: weekBounds.weekEnd,
          didWell,
          skipped,
          oneThingNextWeek: oneThing,
          completed,
        },
        sleepLine,
        Boolean(activeReview),
      );
      onNotesChanged();
      onDataMutated();
      setNotice('Saved a copy to your Journal folder.');
      onOpenNote(noteId);
    } finally {
      setArchiving(false);
    }
  }

  function insertSummaryIntoQ1() {
    if (doneTasks.length === 0) return;
    const bullets = doneTasks.map((t) => `- ${t.title}`).join('\n');
    setDidWell((prev) => (prev.trim() ? `${prev.trim()}\n${bullets}` : bullets));
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E3E6EA]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#11161A]">
            Saturday review
          </h1>
          <p className="text-sm text-[#525B63] mt-1 flex flex-wrap items-center gap-x-2">
            <span>About 10 minutes</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-xs tabular-nums">
              {weekBounds.weekStart} to {weekBounds.weekEnd}
            </span>
            {activeReview?.completed && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#166534] font-medium inline-flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  Completed
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-1 bg-white border border-[#E3E6EA] rounded-lg p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setAnchorDate(addDays(anchorDate, -7))}
            className="p-2 text-[#525B63] hover:text-[#11161A] hover:bg-[#F7F8F9] rounded-md cursor-pointer"
            aria-label="Previous week"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setAnchorDate(today)}
            className="px-3 py-1.5 text-xs font-medium text-[#525B63] hover:bg-[#F7F8F9] rounded-md cursor-pointer whitespace-nowrap shrink-0"
          >
            This week
          </button>
          <button
            type="button"
            onClick={() => setAnchorDate(addDays(anchorDate, 7))}
            className="p-2 text-[#525B63] hover:text-[#11161A] hover:bg-[#F7F8F9] rounded-md cursor-pointer"
            aria-label="Next week"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left: Three Questions */}
        <section className="lg:col-span-7 bg-white border border-[#E3E6EA] rounded-xl p-5 sm:p-6 space-y-5">
          <div>
            <div className="flex items-baseline justify-between gap-2 mb-1.5">
              <label htmlFor="review-q1" className="text-sm font-semibold text-[#11161A]">
                1. What did I do?
              </label>
              {doneTasks.length > 0 && (
                <button
                  type="button"
                  onClick={insertSummaryIntoQ1}
                  className="text-xs font-medium text-[#1E5641] hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  Insert {doneTasks.length} done task{doneTasks.length === 1 ? '' : 's'}
                </button>
              )}
            </div>
            <textarea
              id="review-q1"
              rows={4}
              value={didWell}
              onChange={(e) => setDidWell(e.target.value)}
              maxLength={LIMITS.REVIEW_TEXT_MAX}
              placeholder="List what actually moved forward this week..."
              className="w-full px-3.5 py-2.5 text-sm leading-relaxed text-[#11161A] bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg resize-y"
            />
          </div>

          <div>
            <label htmlFor="review-q2" className="block text-sm font-semibold text-[#11161A] mb-1.5">
              2. What did I skip?
            </label>
            <textarea
              id="review-q2"
              rows={4}
              value={skipped}
              onChange={(e) => setSkipped(e.target.value)}
              maxLength={LIMITS.REVIEW_TEXT_MAX}
              placeholder="Note cleared tasks, blockers like travel or fever, or missed check-ins..."
              className="w-full px-3.5 py-2.5 text-sm leading-relaxed text-[#11161A] bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg resize-y"
            />
          </div>

          <div>
            <label htmlFor="review-q3" className="block text-sm font-semibold text-[#11161A] mb-1.5">
              3. What is the one thing for next week?
            </label>
            <input
              id="review-q3"
              type="text"
              value={oneThing}
              onChange={(e) => setOneThing(e.target.value)}
              maxLength={LIMITS.ONE_THING_MAX}
              placeholder="One concrete task or decision to carry into next week"
              className="w-full px-3.5 py-2.5 text-sm text-[#11161A] bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg min-h-[44px]"
            />
            {activeReview?.decisionSent && (
              <p className="text-xs text-[#166534] mt-1.5 flex items-center gap-2">
                <span>Decision already sent back to your Daily list.</span>
                <button
                  type="button"
                  onClick={onOpenDaily}
                  className="font-medium underline cursor-pointer"
                >
                  Open Daily list
                </button>
              </p>
            )}
          </div>

          <div className="pt-2 border-t border-[#E3E6EA] flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleSave(true)}
              disabled={saving || loadingWeek}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1E5641] hover:bg-[#164232] disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Check className="w-4 h-4" />
              {saving ? 'Saving...' : 'Complete review'}
            </button>

            <button
              type="button"
              onClick={() => handleSave(false)}
              disabled={saving || loadingWeek}
              className="px-3.5 py-2 text-sm font-medium text-[#11161A] bg-white border border-[#E3E6EA] hover:bg-[#F7F8F9] rounded-lg cursor-pointer whitespace-nowrap shrink-0 min-h-[40px]"
            >
              Save draft
            </button>

            <button
              type="button"
              onClick={handleSendDecision}
              disabled={!oneThing.trim() || sending || loadingWeek}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#1E5641] bg-[#EEF5F1] hover:bg-[#DCEAE3] disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <span>{sending ? 'Sending...' : 'Send decision to Daily'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleArchiveToJournal}
              disabled={archiving || loadingWeek}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm text-[#525B63] hover:text-[#11161A] hover:bg-[#F7F8F9] rounded-lg cursor-pointer whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <BookOpen className="w-4 h-4" />
              <span>{archiving ? 'Saving...' : 'Copy to Journal'}</span>
            </button>
          </div>

          {notice && <p className="text-xs font-medium text-[#166534]">{notice}</p>}
        </section>

        {/* Right: Evidence snapshot for the week */}
        <aside className="lg:col-span-5 space-y-5">
          <div className="bg-white border border-[#E3E6EA] rounded-xl p-5 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[#11161A]">Week snapshot</h2>

            {loadingWeek ? (
              <div className="space-y-3 animate-pulse">
                <div className="h-12 bg-[#F1F3F5] rounded" />
                <div className="h-12 bg-[#F1F3F5] rounded" />
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-y-3 gap-x-4 text-sm border-b border-[#E3E6EA] pb-4">
                  <div>
                    <p className="text-xs text-[#6E7780]">Done tasks</p>
                    <p className="font-mono text-xl font-medium text-[#166534] tabular-nums">{doneTasks.length}</p>
                  </div>
                  <div>
                    <p className="text-xs text-[#6E7780]">Not done (cleared)</p>
                    <p className="font-mono text-xl font-medium text-[#475569] tabular-nums">{clearedTasks.length}</p>
                  </div>
                  <div>
                    <p className="text-xs text-[#6E7780]">Still open / blocked</p>
                    <p className="font-mono text-xl font-medium text-[#11161A] tabular-nums">
                      {openTasks.length}
                      {blockedTasks.length > 0 && (
                        <span className="text-xs text-[#B45309] ml-1.5">({blockedTasks.length} blocked)</span>
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#6E7780]">Sleep nights {sleepTargetHours}h+</p>
                    <p className="font-mono text-xl font-medium text-[#11161A] tabular-nums">
                      {sleepHitNights}
                      <span className="text-xs text-[#6E7780] ml-1">/ {sleepFloorNights} floor</span>
                    </p>
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-[#525B63] mb-2">Daily comments ({weekLogs.length})</h3>
                  {weekLogs.length === 0 ? (
                    <p className="text-xs text-[#6E7780]">No daily comments logged this week.</p>
                  ) : (
                    <ul className="space-y-2">
                      {weekLogs.map((log) => (
                        <li key={log.id} className="text-xs flex items-baseline gap-2.5">
                          <span className="font-mono tabular-nums text-[#6E7780] shrink-0">
                            {log.date.slice(5)}
                          </span>
                          <span className="text-[#11161A] min-w-0">
                            {log.comment || '—'}
                            {typeof log.sleepHours === 'number' && (
                              <span className="text-[#6E7780] font-mono tabular-nums ml-1.5">
                                ({log.sleepHours}h sleep)
                              </span>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Past reviews ledger (paginated) */}
          <div className="bg-white border border-[#E3E6EA] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E3E6EA]">
              <h2 className="text-sm font-semibold text-[#11161A]">Past Saturday reviews</h2>
            </div>
            {pastReviews.length === 0 ? (
              <p className="p-5 text-xs text-[#6E7780]">
                Completed reviews will appear here so you can check your Weeks 2–5 goal (at least 3 of 4 done).
              </p>
            ) : (
              <ul className="divide-y divide-[#E3E6EA]">
                {pastReviews.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => setAnchorDate(r.weekEnd)}
                      className="w-full px-5 py-3 text-left hover:bg-[#F7F8F9] flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-mono tabular-nums text-[#11161A]">
                          Week ending {r.weekEnd} · {formatReadableDate(r.weekEnd)}
                        </p>
                        {r.oneThingNextWeek && (
                          <p className="text-xs text-[#525B63] truncate mt-0.5">{r.oneThingNextWeek}</p>
                        )}
                      </div>
                      <span
                        className={`text-xs font-medium shrink-0 ${
                          r.completed ? 'text-[#166534]' : 'text-[#6E7780]'
                        }`}
                      >
                        {r.completed ? 'Done' : 'Draft'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {hasMoreReviews && (
            <button
              type="button"
              onClick={handleLoadMoreReviews}
              disabled={loadingMoreReviews}
              className="w-full py-2.5 text-xs font-medium text-[#1E5641] bg-white border border-[#E3E6EA] hover:bg-[#F7F8F9] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {loadingMoreReviews ? 'Loading older reviews...' : 'Load more reviews'}
            </button>
          )}
        </aside>
      </div>
    </div>
  );
}
