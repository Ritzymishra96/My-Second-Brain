import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, CheckSquare, MessageSquare, Search, X } from 'lucide-react';
import {
  getFolderLabel,
  type DailyLogRecord,
  type NoteRecord,
  type TaskRecord,
} from '../lib/types';
import { fetchSearchSnapshot } from '../lib/store';

interface QuickSearchModalProps {
  uid: string;
  open: boolean;
  onClose: () => void;
  cacheVersion: number;
  onSelectNote: (note: NoteRecord) => void;
  onSelectDaily: () => void;
}

export function QuickSearchModal({
  uid,
  open,
  onClose,
  cacheVersion,
  onSelectNote,
  onSelectDaily,
}: QuickSearchModalProps) {
  const [queryText, setQueryText] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadedVersion, setLoadedVersion] = useState(-1);
  const [notes, setNotes] = useState<NoteRecord[]>([]);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [dailyLogs, setDailyLogs] = useState<DailyLogRecord[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQueryText('');
    setTimeout(() => inputRef.current?.focus(), 20);

    if (loadedVersion === cacheVersion) return;

    let active = true;
    setLoading(true);
    void fetchSearchSnapshot(uid)
      .then((snap) => {
        if (!active) return;
        setNotes(snap.notes);
        setTasks(snap.tasks);
        setDailyLogs(snap.dailyLogs);
        setLoadedVersion(cacheVersion);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, uid, cacheVersion, loadedVersion]);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && open) onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const results = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    const matchedNotes = notes
      .filter(
        (n) =>
          !q ||
          n.title.toLowerCase().includes(q) ||
          n.content.toLowerCase().includes(q) ||
          n.noteDate.includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q)) ||
          getFolderLabel(n.folder).toLowerCase().includes(q),
      )
      .slice(0, 8);

    const matchedTasks = q
      ? tasks
          .filter(
            (t) =>
              t.title.toLowerCase().includes(q) ||
              t.blockerNote.toLowerCase().includes(q) ||
              t.scheduledDate.includes(q),
          )
          .slice(0, 5)
      : [];

    const matchedLogs = q
      ? dailyLogs
          .filter((l) => l.comment.toLowerCase().includes(q) || l.date.includes(q))
          .slice(0, 4)
      : [];

    return { matchedNotes, matchedTasks, matchedLogs };
  }, [queryText, notes, tasks, dailyLogs]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/35 flex items-start justify-center p-4 pt-16 sm:pt-24"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Find a saved fact"
    >
      <div
        className="w-full max-w-xl bg-white border border-[#E3E6EA] rounded-xl shadow-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[#E3E6EA]">
          <Search className="w-4 h-4 text-[#6E7780] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Find a saved fact, task, date, or daily comment..."
            className="flex-1 min-w-0 text-sm text-[#11161A] placeholder:text-[#6E7780] bg-transparent focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1 text-[#6E7780] hover:text-[#11161A] rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto divide-y divide-[#E3E6EA]">
          {loading ? (
            <div className="p-6 text-center text-sm text-[#6E7780]">Loading recent records...</div>
          ) : (
            <>
              {results.matchedNotes.length > 0 && (
                <div className="p-2">
                  <p className="px-2.5 py-1 text-[11px] font-medium text-[#6E7780]">Notes</p>
                  {results.matchedNotes.map((note) => (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => {
                        onSelectNote(note);
                        onClose();
                      }}
                      className="w-full text-left px-2.5 py-2.5 rounded-lg hover:bg-[#EEF5F1]/60 flex items-start gap-2.5 cursor-pointer"
                    >
                      <BookOpen className="w-4 h-4 text-[#1E5641] mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#11161A] truncate">{note.title}</p>
                        <p className="text-xs text-[#6E7780] font-mono tabular-nums">
                          {getFolderLabel(note.folder)} · {note.noteDate}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {results.matchedTasks.length > 0 && (
                <div className="p-2">
                  <p className="px-2.5 py-1 text-[11px] font-medium text-[#6E7780]">Tasks</p>
                  {results.matchedTasks.map((task) => (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => {
                        onSelectDaily();
                        onClose();
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[#F7F8F9] flex items-start gap-2.5 cursor-pointer"
                    >
                      <CheckSquare className="w-4 h-4 text-[#525B63] mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm text-[#11161A] truncate">{task.title}</p>
                        <p className="text-xs text-[#6E7780] font-mono tabular-nums">
                          {task.scheduledDate} · {task.status === 'not_done' ? 'Not done' : task.status}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {results.matchedLogs.length > 0 && (
                <div className="p-2">
                  <p className="px-2.5 py-1 text-[11px] font-medium text-[#6E7780]">Daily comments</p>
                  {results.matchedLogs.map((log) => (
                    <button
                      key={log.id}
                      type="button"
                      onClick={() => {
                        onSelectDaily();
                        onClose();
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[#F7F8F9] flex items-start gap-2.5 cursor-pointer"
                    >
                      <MessageSquare className="w-4 h-4 text-[#525B63] mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm text-[#11161A] truncate">{log.comment || 'Sleep entry'}</p>
                        <p className="text-xs text-[#6E7780] font-mono tabular-nums">{log.date}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {results.matchedNotes.length === 0 &&
                results.matchedTasks.length === 0 &&
                results.matchedLogs.length === 0 && (
                  <div className="p-8 text-center text-sm text-[#6E7780]">
                    No matches found for “{queryText}”.
                  </div>
                )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
