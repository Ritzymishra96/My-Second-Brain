import type { Timestamp } from 'firebase/firestore';

export type FolderId = 'journal' | 'projects' | 'areas' | 'resources' | 'archive';
export type TaskStatus = 'open' | 'done' | 'not_done';
export type NavView = 'daily' | 'notes' | 'sleep' | 'review' | 'rules' | 'plan';
export type MilestoneId = 'week1' | 'weeks2to5' | 'week6' | 'weeks7to8';

export const LIMITS = {
  TASK_TITLE_MAX: 200,
  BLOCKER_NOTE_MAX: 160,
  DAILY_COMMENT_MAX: 400,
  NOTE_TITLE_MAX: 160,
  NOTE_CONTENT_MAX: 20000,
  NOTE_TAGS_MAX: 8,
  NOTE_TAG_MAX: 40,
  REVIEW_TEXT_MAX: 4000,
  ONE_THING_MAX: 500,
  RULES_NOTE_MAX: 10000,
  DISPLAY_NAME_MAX: 80,
  DAILY_ROUTINE_MAX: 12,
  DAILY_ROUTINE_ITEM_MAX: 200,
} as const;

export interface TaskRecord {
  id: string;
  ownerId: string;
  title: string;
  scheduledDate: string;
  status: TaskStatus;
  blockerNote: string;
  folder: FolderId;
  sourceReviewId: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface DailyLogRecord {
  id: string;
  ownerId: string;
  date: string;
  comment: string;
  sleepHours?: number;
  energy?: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface NoteRecord {
  id: string;
  ownerId: string;
  title: string;
  folder: FolderId;
  content: string;
  noteDate: string;
  tags: string[];
  pinned: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface WeeklyReviewRecord {
  id: string;
  ownerId: string;
  weekStart: string;
  weekEnd: string;
  didWell: string;
  skipped: string;
  oneThingNextWeek: string;
  decisionSent: boolean;
  decisionTaskId: string;
  savedToJournalNoteId: string;
  completed: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface PreferencesRecord {
  ownerId: string;
  rulesNote: string;
  aiAllowedFolders: FolderId[];
  sleepTargetHours: number;
  sleepFloorNights: number;
  designFreezeUntil: string;
  completedMilestones: MilestoneId[];
  seeded: boolean;
  displayName?: string;
  dailyRoutineTasks?: string[];
  dailyReminderEnabled?: boolean;
  dailyReminderTime?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export const DEFAULT_REMINDER_TIME = '21:00';

export const DEFAULT_DAILY_ROUTINE_TASKS: string[] = [
  'Python 1hr',
  'Revision 1hr',
  'AI Learning 2hr',
  'DSA 1hr',
  'Sleep 7 hr',
  'Running 1hr',
];

export interface FolderMeta {
  id: FolderId;
  label: string;
  description: string;
}

export const FOLDERS: FolderMeta[] = [
  { id: 'journal', label: 'Journal', description: 'Anything tied to a date.' },
  { id: 'projects', label: 'Projects', description: 'Things that finish.' },
  { id: 'areas', label: 'Areas', description: 'Things that continue, such as health or money.' },
  { id: 'resources', label: 'Resources', description: 'Reference material.' },
  { id: 'archive', label: 'Archive', description: 'Finished items.' },
];

export const DEFAULT_RULES_NOTE = `My Second Brain Rules

What stays out of these notes:
- No passwords, PINs or ID numbers in notes.
- No employer or client data.
- No private matters belonging to other people.

How any AI helper must behave:
- An AI tool does not change or delete my tasks unless I ask.
- Share only the folders explicitly ticked below.
- Keep the system frozen for a month at a time before making changes.

Daily & weekly habit commitments:
- Daily check-in takes about 2 minutes: tick tasks and leave one comment.
- Saturday review takes about 10 minutes: answer three questions and send one decision back to the daily list.
- Sleep target: 7 hours or more. Floor for a bad week: 7 hours on at least 3 nights.`;

export const TIMELINE_STEPS: {
  id: MilestoneId;
  when: string;
  work: string;
  doneWhen: string;
}[] = [
  {
    id: 'week1',
    when: 'Week 1',
    work: 'Set up the app, five folders and five tasks',
    doneWhen: 'I can add a task from my phone',
  },
  {
    id: 'weeks2to5',
    when: 'Weeks 2 to 5',
    work: 'Daily comment and Saturday review by hand',
    doneWhen: 'At least 3 of 4 reviews are done',
  },
  {
    id: 'week6',
    when: 'Week 6',
    work: 'Automate the weekly review only',
    doneWhen: 'The summary reaches me where I will read it',
  },
  {
    id: 'weeks7to8',
    when: 'Weeks 7 and 8',
    work: 'Use it without redesigning',
    doneWhen: 'I have acted on the reviews',
  },
];

export const RISKS_TABLE: { risk: string; response: string }[] = [
  {
    risk: 'I keep improving the system instead of using it',
    response: 'Freeze the design for a month at a time',
  },
  {
    risk: 'Logging feels like work',
    response: 'Keep it to one comment',
  },
  {
    risk: 'An automated job runs but I never see the output',
    response: 'Check delivery in the first week',
  },
  {
    risk: 'Sensitive data reaches an AI service',
    response: 'Follow the rules above and share only chosen folders',
  },
];

export const SYSTEM_LAYERS: { layer: string; purpose: string; tool: string }[] = [
  { layer: 'Daily list', purpose: 'Tasks, ticks and one daily comment', tool: 'Daily view (phone & laptop)' },
  { layer: 'Record', purpose: 'Long-term notes, one home for each fact', tool: 'Five-folder Notes library' },
  { layer: 'Helper', purpose: 'Weekly review and reminders', tool: 'Manual Saturday review first' },
  { layer: 'Rules', purpose: 'What an AI may read, edit and never touch', tool: 'One-page Rules note' },
];

export function toDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(dateKey: string, days: number): string {
  const d = parseDateKey(dateKey);
  d.setDate(d.getDate() + days);
  return toDateKey(d);
}

export function formatReadableDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function formatFullDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function getWeekBoundsEndingSaturday(referenceKey: string = toDateKey()): {
  weekStart: string;
  weekEnd: string;
  days: string[];
} {
  const d = parseDateKey(referenceKey);
  const dayOfWeek = d.getDay(); // 0=Sun ... 6=Sat
  const weekStartDate = new Date(d);
  weekStartDate.setDate(d.getDate() - dayOfWeek);
  const weekStart = toDateKey(weekStartDate);
  const days: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    days.push(addDays(weekStart, i));
  }
  return { weekStart, weekEnd: days[6], days };
}

export function getFolderLabel(folderId: FolderId): string {
  return FOLDERS.find((f) => f.id === folderId)?.label ?? folderId;
}

export function sanitizeIdSegment(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return cleaned || `id_${Date.now()}`;
}
