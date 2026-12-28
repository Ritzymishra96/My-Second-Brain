import { useEffect, useMemo, useState } from 'react';
import { Check, Snowflake } from 'lucide-react';
import {
  addDays,
  getWeekBoundsEndingSaturday,
  RISKS_TABLE,
  SYSTEM_LAYERS,
  TIMELINE_STEPS,
  toDateKey,
  type DailyLogRecord,
  type MilestoneId,
  type TaskRecord,
} from '../lib/types';
import {
  fetchReviewCounts,
  fetchReviewsPage,
  fetchTasksRange,
  PAGE_SIZES,
  updateCompletedMilestones,
  updateDesignFreezeUntil,
  type ReviewCounts,
} from '../lib/store';

interface PlanViewProps {
  uid: string;
  currentWeekLogs: DailyLogRecord[];
  totalNotesCount: number;
  completedMilestones: MilestoneId[];
  designFreezeUntil: string;
  onOpenSearch: () => void;
}

export function PlanView({
  uid,
  currentWeekLogs,
  totalNotesCount,
  completedMilestones,
  designFreezeUntil,
  onOpenSearch,
}: PlanViewProps) {
  const today = toDateKey();
  const weekBounds = useMemo(() => getWeekBoundsEndingSaturday(today), [today]);

  const [weekTasks, setWeekTasks] = useState<TaskRecord[]>([]);
  const [reviewCounts, setReviewCounts] = useState<ReviewCounts>({ total: 0, completed: 0 });
  const [reviewsWithDecision, setReviewsWithDecision] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchTasksRange(uid, weekBounds.weekStart, weekBounds.weekEnd),
      fetchReviewCounts(uid),
      fetchReviewsPage(uid, null, PAGE_SIZES.REVIEWS),
    ]).then(([tasksRes, countsRes, recentReviews]) => {
      if (!active) return;
      setWeekTasks(tasksRes);
      setReviewCounts(countsRes);
      const decided = recentReviews.items.filter(
        (r) => r.completed && (r.decisionSent || r.oneThingNextWeek.trim().length > 0),
      ).length;
      setReviewsWithDecision(decided);
    });
    return () => {
      active = false;
    };
  }, [uid, weekBounds.weekStart, weekBounds.weekEnd]);

  const activeDaysThisWeek = useMemo(() => {
    const dates = new Set<string>();
    for (const log of currentWeekLogs) {
      dates.add(log.date);
    }
    for (const t of weekTasks) {
      if (t.status !== 'open') dates.add(t.scheduledDate);
    }
    return dates.size;
  }, [currentWeekLogs, weekTasks]);

  const isFrozen = Boolean(designFreezeUntil && designFreezeUntil >= today);

  async function toggleMilestone(id: MilestoneId) {
    const next = completedMilestones.includes(id)
      ? completedMilestones.filter((m) => m !== id)
      : [...completedMilestones, id];
    await updateCompletedMilestones(uid, next);
  }

  async function handleFreezeToggle() {
    if (isFrozen) {
      await updateDesignFreezeUntil(uid, '');
    } else {
      await updateDesignFreezeUntil(uid, addDays(today, 30));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E3E6EA]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#11161A]">
            Plan & progress
          </h1>
          <p className="text-sm text-[#525B63] mt-1">
            Goal: one trusted place outside your head that stores what matters and reminds you at the right time.
          </p>
        </div>

        <button
          type="button"
          onClick={handleFreezeToggle}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto min-h-[38px] ${
            isFrozen
              ? 'bg-[#EEF5F1] text-[#1E5641] border border-[#DCEAE3]'
              : 'bg-white border border-[#E3E6EA] text-[#11161A] hover:bg-[#F7F8F9]'
          }`}
        >
          <Snowflake className="w-3.5 h-3.5" />
          {isFrozen ? `Design frozen until ${designFreezeUntil}` : 'Freeze design for 30 days'}
        </button>
      </div>

      {/* Success Measures (server aggregates + current-week reads only) */}
      <div className="grid sm:grid-cols-3 bg-white border border-[#E3E6EA] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-[#E3E6EA]">
        <div className="p-5">
          <p className="text-xs text-[#6E7780] mb-1">Active days this week</p>
          <p className="font-display text-3xl font-semibold text-[#11161A] tabular-nums">
            {activeDaysThisWeek} <span className="text-sm font-sans font-normal text-[#525B63]">/ 5 target</span>
          </p>
          <p className="text-xs text-[#525B63] mt-1.5">
            I open the daily app on at least 5 days a week.
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-[#6E7780] mb-1">Saved facts indexed</p>
          <p className="font-display text-3xl font-semibold text-[#11161A] tabular-nums">
            {totalNotesCount}
          </p>
          <p className="text-xs text-[#525B63] mt-1.5">
            Find any fact in under a minute.{' '}
            <button type="button" onClick={onOpenSearch} className="text-[#1E5641] font-medium hover:underline cursor-pointer">
              Search now
            </button>
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-[#6E7780] mb-1">Reviews leading to a decision</p>
          <p className="font-display text-3xl font-semibold text-[#11161A] tabular-nums">
            {reviewsWithDecision} <span className="text-sm font-sans font-normal text-[#525B63]">of {reviewCounts.completed}</span>
          </p>
          <p className="text-xs text-[#525B63] mt-1.5">
            Each weekly review leads to one decision.
          </p>
        </div>
      </div>

      {/* 8-week Timeline */}
      <section className="bg-white border border-[#E3E6EA] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E3E6EA]">
          <h2 className="font-display text-lg font-semibold text-[#11161A]">Eight-week timeline</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#F7F8F9] text-xs font-medium text-[#525B63] border-b border-[#E3E6EA]">
              <tr>
                <th className="py-2.5 px-5 w-12">Done</th>
                <th className="py-2.5 px-4 whitespace-nowrap">When</th>
                <th className="py-2.5 px-4">Work</th>
                <th className="py-2.5 px-5">Done when</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3E6EA]">
              {TIMELINE_STEPS.map((step) => {
                const checked = completedMilestones.includes(step.id);
                return (
                  <tr key={step.id} className="hover:bg-[#F7F8F9]/60">
                    <td className="py-3.5 px-5">
                      <button
                        type="button"
                        onClick={() => toggleMilestone(step.id)}
                        aria-label={`Mark ${step.when} as ${checked ? 'incomplete' : 'complete'}`}
                        className={`w-6 h-6 rounded-md border flex items-center justify-center cursor-pointer ${
                          checked
                            ? 'bg-[#1E5641] border-[#1E5641] text-white'
                            : 'bg-white border-[#CBD2D9] hover:border-[#1E5641]'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5" />}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 font-medium text-[#11161A] whitespace-nowrap">{step.when}</td>
                    <td className={`py-3.5 px-4 ${checked ? 'line-through text-[#6E7780]' : 'text-[#11161A]'}`}>
                      {step.work}
                    </td>
                    <td className="py-3.5 px-5 text-[#525B63]">{step.doneWhen}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Design Layers & Risks */}
      <div className="grid lg:grid-cols-2 gap-6 items-start">
        <section className="bg-white border border-[#E3E6EA] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E3E6EA]">
            <h2 className="font-display text-lg font-semibold text-[#11161A]">System design</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F7F8F9] text-xs font-medium text-[#525B63] border-b border-[#E3E6EA]">
                <tr>
                  <th className="py-2.5 px-5">Layer</th>
                  <th className="py-2.5 px-4">Purpose</th>
                  <th className="py-2.5 px-5">First version</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E6EA]">
                {SYSTEM_LAYERS.map((row) => (
                  <tr key={row.layer}>
                    <td className="py-3 px-5 font-medium text-[#11161A] whitespace-nowrap">{row.layer}</td>
                    <td className="py-3 px-4 text-[#525B63]">{row.purpose}</td>
                    <td className="py-3 px-5 text-[#525B63]">{row.tool}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="px-5 py-3.5 border-t border-[#E3E6EA] text-xs text-[#6E7780]">
            Left for later: automation, email sorting, money tracking, and connecting several AI tools.
          </p>
        </section>

        <section className="bg-white border border-[#E3E6EA] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E3E6EA]">
            <h2 className="font-display text-lg font-semibold text-[#11161A]">Risks & responses</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F7F8F9] text-xs font-medium text-[#525B63] border-b border-[#E3E6EA]">
                <tr>
                  <th className="py-2.5 px-5">Risk</th>
                  <th className="py-2.5 px-5">Response</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E6EA]">
                {RISKS_TABLE.map((row) => (
                  <tr key={row.risk}>
                    <td className="py-3 px-5 text-[#11161A]">{row.risk}</td>
                    <td className="py-3 px-5 text-[#525B63]">{row.response}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
