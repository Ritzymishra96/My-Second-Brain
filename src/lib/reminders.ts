import { DEFAULT_REMINDER_TIME } from './types';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidTimeString(value: string): boolean {
  return TIME_PATTERN.test(value);
}

export function normalizeReminderTime(value?: string): string {
  if (value && isValidTimeString(value)) return value;
  return DEFAULT_REMINDER_TIME;
}

export function formatReminderTime(hhmm: string): string {
  const safe = normalizeReminderTime(hhmm);
  const [hStr, mStr] = safe.split(':');
  const h = Number(hStr);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${mStr} ${suffix}`;
}

export function getMinutesOfDay(hhmm: string): number {
  const safe = normalizeReminderTime(hhmm);
  const [h, m] = safe.split(':').map(Number);
  return h * 60 + m;
}

export type NotificationStatus =
  | 'granted'
  | 'default'
  | 'denied'
  | 'unsupported';

export function getNotificationStatus(): NotificationStatus {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationStatus> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

export function showBrowserNotification(title: string, body: string): boolean {
  if (getNotificationStatus() !== 'granted') return false;
  try {
    const n = new Notification(title, {
      body,
      tag: 'my-second-brain-daily-reminder',
    });
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore focus restrictions in embedded frames
      }
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}

function escapeIcsText(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatFloatingLocalDateTime(date: Date): string {
  return (
    `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}` +
    `T${pad2(date.getHours())}${pad2(date.getMinutes())}00`
  );
}

function formatUtcStamp(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}` +
    `T${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}${pad2(date.getUTCSeconds())}Z`
  );
}

function getNextSaturday(base: Date): Date {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 10, 0, 0, 0);
  const diff = (6 - d.getDay() + 7) % 7;
  d.setDate(d.getDate() + (diff === 0 && base.getHours() >= 10 ? 7 : diff));
  return d;
}

export function buildCalendarRemindersIcs(options: {
  reminderTime: string;
  routineTasks: string[];
  appUrl?: string;
}): string {
  const safeTime = normalizeReminderTime(options.reminderTime);
  const [hour, minute] = safeTime.split(':').map(Number);
  const now = new Date();
  const dtStamp = formatUtcStamp(now);

  const dailyStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    hour,
    minute,
    0,
    0,
  );
  const dailyEnd = new Date(dailyStart.getTime() + 15 * 60 * 1000);

  const satStart = getNextSaturday(now);
  const satEnd = new Date(satStart.getTime() + 15 * 60 * 1000);

  const appUrl = options.appUrl?.trim() || (typeof window !== 'undefined' ? window.location.origin : '');
  const taskLines =
    options.routineTasks.length > 0
      ? options.routineTasks.map((t, i) => `${i + 1}. ${t}`).join('\n')
      : 'Tick off your tasks and log your sleep & energy.';

  const dailyDescription = [
    '2-minute daily check-in in My Second Brain:',
    taskLines,
    '',
    'Mark each task done / not done, add one daily comment, and log sleep hours.',
    appUrl ? `Open app: ${appUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const reviewDescription = [
    '10-minute Saturday weekly review:',
    '1. What did I do?',
    '2. What did I skip?',
    '3. What is the one thing for next week?',
    appUrl ? `\nOpen app: ${appUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//My Second Brain//Daily & Weekly Reminders//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:second-brain-daily-${dtStamp}@my-second-brain`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${formatFloatingLocalDateTime(dailyStart)}`,
    `DTEND:${formatFloatingLocalDateTime(dailyEnd)}`,
    'RRULE:FREQ=DAILY',
    `SUMMARY:${escapeIcsText('My Second Brain — Daily task check-in')}`,
    `DESCRIPTION:${escapeIcsText(dailyDescription)}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText('Time to tick off today’s tasks and log sleep.')}`,
    'TRIGGER:PT0S',
    'END:VALARM',
    'END:VEVENT',
    'BEGIN:VEVENT',
    `UID:second-brain-weekly-review-${dtStamp}@my-second-brain`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${formatFloatingLocalDateTime(satStart)}`,
    `DTEND:${formatFloatingLocalDateTime(satEnd)}`,
    'RRULE:FREQ=WEEKLY;BYDAY=SA',
    `SUMMARY:${escapeIcsText('My Second Brain — Saturday weekly review')}`,
    `DESCRIPTION:${escapeIcsText(reviewDescription)}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText('10-minute weekly review: pick one thing for next week.')}`,
    'TRIGGER:PT0S',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return `${lines.join('\r\n')}\r\n`;
}

export function downloadCalendarRemindersIcs(options: {
  reminderTime: string;
  routineTasks: string[];
  appUrl?: string;
}): void {
  const ics = buildCalendarRemindersIcs(options);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'my-second-brain-reminders.ics';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
