import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Pin,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import {
  FOLDERS,
  getFolderLabel,
  LIMITS,
  toDateKey,
  type FolderId,
  type NoteRecord,
} from '../lib/types';
import {
  createNote,
  deleteNote,
  fetchNoteById,
  fetchNotesPage,
  moveNoteFolder,
  PAGE_SIZES,
  toggleNotePinned,
  updateNote,
  type FolderCounts,
} from '../lib/store';
import { checkSensitiveContent } from '../lib/privacy';

interface NotesViewProps {
  uid: string;
  activeFolder: FolderId | 'all';
  onSelectFolder: (folder: FolderId | 'all') => void;
  selectedNoteId: string | null;
  onSelectNoteId: (id: string | null) => void;
  folderCounts: FolderCounts;
  onNotesChanged: () => void;
}

export function NotesView({
  uid,
  activeFolder,
  onSelectFolder,
  selectedNoteId,
  onSelectNoteId,
  folderCounts,
  onNotesChanged,
}: NotesViewProps) {
  const [notes, setNotes] = useState<NoteRecord[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [externalNote, setExternalNote] = useState<NoteRecord | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [creatingNew, setCreatingNew] = useState(false);

  const [titleDraft, setTitleDraft] = useState('');
  const [folderDraft, setFolderDraft] = useState<FolderId>(
    activeFolder === 'all' ? 'resources' : activeFolder,
  );
  const [dateDraft, setDateDraft] = useState(toDateKey());
  const [tagsDraft, setTagsDraft] = useState('');
  const [contentDraft, setContentDraft] = useState('');
  const [pinnedDraft, setPinnedDraft] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [dirty, setDirty] = useState(false);

  const loadFirstPage = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchNotesPage(uid, activeFolder, null, PAGE_SIZES.NOTES);
      setNotes(res.items);
      setCursor(res.lastDoc);
      setHasMore(res.hasMore);
    } finally {
      setLoading(false);
    }
  }, [uid, activeFolder]);

  useEffect(() => {
    void loadFirstPage();
  }, [loadFirstPage]);

  async function handleLoadMore() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchNotesPage(uid, activeFolder, cursor, PAGE_SIZES.NOTES);
      setNotes((prev) => {
        const seen = new Set(prev.map((n) => n.id));
        return [...prev, ...res.items.filter((n) => !seen.has(n.id))];
      });
      setCursor(res.lastDoc);
      setHasMore(res.hasMore);
    } finally {
      setLoadingMore(false);
    }
  }

  // If opened directly via Search or Review and not on the loaded page, fetch that single doc
  useEffect(() => {
    if (!selectedNoteId || creatingNew) {
      setExternalNote(null);
      return;
    }
    const found = notes.find((n) => n.id === selectedNoteId);
    if (found) {
      setExternalNote(null);
      return;
    }
    let active = true;
    void fetchNoteById(uid, selectedNoteId).then((fetched) => {
      if (active) setExternalNote(fetched);
    });
    return () => {
      active = false;
    };
  }, [uid, selectedNoteId, notes, creatingNew]);

  const selectedNote = useMemo(() => {
    if (!selectedNoteId) return null;
    return notes.find((n) => n.id === selectedNoteId) ?? externalNote;
  }, [notes, selectedNoteId, externalNote]);

  useEffect(() => {
    if (creatingNew) return;
    if (selectedNote) {
      setTitleDraft(selectedNote.title);
      setFolderDraft(selectedNote.folder);
      setDateDraft(selectedNote.noteDate);
      setTagsDraft(selectedNote.tags.join(', '));
      setContentDraft(selectedNote.content);
      setPinnedDraft(selectedNote.pinned);
      setDirty(false);
      setSaveMessage('');
    }
  }, [selectedNote, creatingNew]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter(
      (note) =>
        note.title.toLowerCase().includes(q) ||
        note.content.toLowerCase().includes(q) ||
        note.noteDate.includes(q) ||
        note.tags.some((t) => t.toLowerCase().includes(q)) ||
        getFolderLabel(note.folder).toLowerCase().includes(q),
    );
  }, [notes, searchQuery]);

  const privacyFindings = useMemo(
    () => checkSensitiveContent(`${titleDraft}\n${contentDraft}`),
    [titleDraft, contentDraft],
  );

  function startNewNote() {
    setCreatingNew(true);
    onSelectNoteId(null);
    setExternalNote(null);
    setTitleDraft('');
    setFolderDraft(activeFolder === 'all' ? 'resources' : activeFolder);
    setDateDraft(toDateKey());
    setTagsDraft('');
    setContentDraft('');
    setPinnedDraft(false);
    setDirty(false);
    setSaveMessage('');
  }

  async function handleSave() {
    if (!titleDraft.trim() || saving) return;
    setSaving(true);
    setSaveMessage('');
    const parsedTags = tagsDraft
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, LIMITS.NOTE_TAGS_MAX);

    try {
      if (creatingNew || !selectedNote) {
        const id = await createNote(uid, {
          title: titleDraft,
          folder: folderDraft,
          content: contentDraft,
          noteDate: dateDraft || toDateKey(),
          tags: parsedTags,
          pinned: pinnedDraft,
        });
        setCreatingNew(false);
        onSelectNoteId(id);
      } else {
        await updateNote(uid, selectedNote.id, {
          title: titleDraft,
          folder: folderDraft,
          content: contentDraft,
          noteDate: dateDraft || toDateKey(),
          tags: parsedTags,
          pinned: pinnedDraft,
        });
      }
      setDirty(false);
      setSaveMessage('Saved');
      setTimeout(() => setSaveMessage(''), 2000);
      await loadFirstPage();
      onNotesChanged();
    } finally {
      setSaving(false);
    }
  }

  async function handlePinToggle() {
    if (!selectedNote) return;
    await toggleNotePinned(uid, selectedNote.id, !selectedNote.pinned);
    setPinnedDraft(!selectedNote.pinned);
    await loadFirstPage();
    onNotesChanged();
  }

  async function handleArchive() {
    if (!selectedNote) return;
    await moveNoteFolder(uid, selectedNote.id, 'archive');
    setFolderDraft('archive');
    if (activeFolder !== 'all' && activeFolder !== 'archive') {
      onSelectNoteId(null);
    }
    await loadFirstPage();
    onNotesChanged();
  }

  async function handleDelete() {
    if (!selectedNote) return;
    await deleteNote(uid, selectedNote.id);
    onSelectNoteId(null);
    setExternalNote(null);
    setCreatingNew(false);
    await loadFirstPage();
    onNotesChanged();
  }

  const activeFolderMeta = FOLDERS.find((f) => f.id === activeFolder);
  const showingEditor = creatingNew || Boolean(selectedNote);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E3E6EA]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#11161A]">
            {activeFolderMeta ? activeFolderMeta.label : 'All notes'}
          </h1>
          <p className="text-sm text-[#525B63] mt-1">
            {activeFolderMeta
              ? activeFolderMeta.description
              : 'Long-term notes library: one home for each fact across five folders.'}
          </p>
        </div>

        <button
          type="button"
          onClick={startNewNote}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1E5641] hover:bg-[#164232] rounded-lg whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto min-h-[42px]"
        >
          <Plus className="w-4 h-4" />
          New note
        </button>
      </div>

      {/* Folder tabs + search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 overflow-x-auto pb-1 lg:pb-0">
          <button
            type="button"
            onClick={() => onSelectFolder('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
              activeFolder === 'all'
                ? 'bg-[#1E5641] text-white'
                : 'bg-white border border-[#E3E6EA] text-[#525B63] hover:text-[#11161A]'
            }`}
          >
            All ({folderCounts.all})
          </button>
          {FOLDERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => onSelectFolder(f.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                activeFolder === f.id
                  ? 'bg-[#1E5641] text-white'
                  : 'bg-white border border-[#E3E6EA] text-[#525B63] hover:text-[#11161A]'
              }`}
            >
              {f.label} ({folderCounts[f.id] ?? 0})
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72 shrink-0">
          <Search className="w-4 h-4 text-[#6E7780] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter loaded notes..."
            aria-label="Filter notes"
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E3E6EA] rounded-lg text-[#11161A] placeholder:text-[#6E7780] min-h-[40px]"
          />
        </div>
      </div>

      {/* Split panel: Paginated List + Editor */}
      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <div
          className={`lg:col-span-5 space-y-3 ${showingEditor ? 'hidden lg:block' : 'block'}`}
        >
          <div className="bg-white border border-[#E3E6EA] rounded-xl divide-y divide-[#E3E6EA]">
            {loading ? (
              <div className="p-5 space-y-3 animate-pulse">
                <div className="h-4 bg-[#F1F3F5] rounded w-2/3" />
                <div className="h-3 bg-[#F1F3F5] rounded w-1/2" />
                <div className="h-4 bg-[#F1F3F5] rounded w-3/4 mt-4" />
              </div>
            ) : filteredNotes.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm font-medium text-[#11161A] mb-1">
                  {searchQuery ? 'No matching notes in loaded page' : 'This folder is empty'}
                </p>
                <p className="text-sm text-[#6E7780] mb-4">
                  {searchQuery
                    ? 'Load more notes below or try a different word.'
                    : 'Save one clear fact here so you can find it in under a minute.'}
                </p>
                <button
                  type="button"
                  onClick={startNewNote}
                  className="px-3.5 py-2 text-xs font-medium text-[#1E5641] bg-[#EEF5F1] hover:bg-[#DCEAE3] rounded-lg cursor-pointer"
                >
                  Create first note
                </button>
              </div>
            ) : (
              filteredNotes.map((note) => {
                const isSelected = !creatingNew && note.id === selectedNoteId;
                return (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => {
                      setCreatingNew(false);
                      onSelectNoteId(note.id);
                    }}
                    className={`w-full text-left p-4 block cursor-pointer ${
                      isSelected ? 'bg-[#EEF5F1]/70' : 'hover:bg-[#F7F8F9]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-[#11161A] truncate">{note.title}</p>
                      {note.pinned && <Pin className="w-3.5 h-3.5 text-[#1E5641] shrink-0 mt-0.5" />}
                    </div>
                    <p className="text-xs text-[#6E7780] mt-1 flex flex-wrap items-center gap-x-2">
                      <span>{getFolderLabel(note.folder)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{note.noteDate}</span>
                      {note.tags.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{note.tags.join(', ')}</span>
                        </>
                      )}
                    </p>
                    {note.content && (
                      <p className="text-xs text-[#525B63] mt-1.5 line-clamp-2 leading-relaxed">
                        {note.content}
                      </p>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {hasMore && (
            <button
              type="button"
              onClick={handleLoadMore}
              disabled={loadingMore}
              className="w-full py-2.5 text-xs font-medium text-[#1E5641] bg-white border border-[#E3E6EA] hover:bg-[#F7F8F9] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {loadingMore ? 'Loading more notes...' : 'Load more notes'}
            </button>
          )}
        </div>

        {/* Editor */}
        <div
          className={`lg:col-span-7 bg-white border border-[#E3E6EA] rounded-xl ${
            showingEditor ? 'block' : 'hidden lg:block'
          }`}
        >
          {!showingEditor ? (
            <div className="p-12 text-center">
              <p className="font-display text-lg font-semibold text-[#11161A] mb-1">
                Select a note or start a new one
              </p>
              <p className="text-sm text-[#6E7780] max-w-sm mx-auto">
                Keep one clear home for each fact. Finished project notes move smoothly into Archive.
              </p>
            </div>
          ) : (
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E3E6EA]">
                <button
                  type="button"
                  onClick={() => {
                    setCreatingNew(false);
                    onSelectNoteId(null);
                  }}
                  className="lg:hidden inline-flex items-center gap-1 text-xs font-medium text-[#525B63] hover:text-[#11161A] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back
                </button>

                <div className="flex items-center gap-2 ml-auto">
                  {selectedNote && !creatingNew && (
                    <>
                      <button
                        type="button"
                        onClick={handlePinToggle}
                        aria-label={selectedNote.pinned ? 'Unpin note' : 'Pin note'}
                        className={`p-2 rounded-lg cursor-pointer ${
                          selectedNote.pinned
                            ? 'bg-[#EEF5F1] text-[#1E5641]'
                            : 'text-[#6E7780] hover:bg-[#F7F8F9] hover:text-[#11161A]'
                        }`}
                      >
                        <Pin className="w-4 h-4" />
                      </button>
                      {selectedNote.folder !== 'archive' && (
                        <button
                          type="button"
                          onClick={handleArchive}
                          title="Move to Archive"
                          className="p-2 text-[#6E7780] hover:bg-[#F7F8F9] hover:text-[#11161A] rounded-lg cursor-pointer"
                        >
                          <Archive className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleDelete}
                        aria-label="Delete note"
                        className="p-2 text-[#6E7780] hover:bg-[#FEE2E2]/50 hover:text-[#DC2626] rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={!titleDraft.trim() || saving}
                    className="px-4 py-2 text-xs font-medium text-white bg-[#1E5641] hover:bg-[#164232] disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap shrink-0 min-h-[36px]"
                  >
                    {saving ? 'Saving...' : creatingNew ? 'Create note' : 'Save note'}
                  </button>
                </div>
              </div>

              <input
                type="text"
                value={titleDraft}
                onChange={(e) => {
                  setTitleDraft(e.target.value);
                  setDirty(true);
                }}
                maxLength={LIMITS.NOTE_TITLE_MAX}
                placeholder="Note title"
                className="w-full font-display text-xl sm:text-2xl font-semibold text-[#11161A] placeholder:text-[#9AA3AC] bg-transparent focus:outline-none"
              />

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="note-folder" className="block text-xs text-[#6E7780] mb-1">
                    Folder
                  </label>
                  <select
                    id="note-folder"
                    value={folderDraft}
                    onChange={(e) => {
                      setFolderDraft(e.target.value as FolderId);
                      setDirty(true);
                    }}
                    className="w-full px-2.5 py-2 text-xs font-medium text-[#11161A] bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg"
                  >
                    {FOLDERS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="note-date" className="block text-xs text-[#6E7780] mb-1">
                    Date
                  </label>
                  <input
                    id="note-date"
                    type="date"
                    value={dateDraft}
                    onChange={(e) => {
                      setDateDraft(e.target.value);
                      setDirty(true);
                    }}
                    className="w-full px-2.5 py-2 text-xs font-mono tabular-nums text-[#11161A] bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg"
                  />
                </div>

                <div>
                  <label htmlFor="note-tags" className="block text-xs text-[#6E7780] mb-1">
                    Keywords (comma-separated)
                  </label>
                  <input
                    id="note-tags"
                    type="text"
                    value={tagsDraft}
                    onChange={(e) => {
                      setTagsDraft(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="health, reference"
                    className="w-full px-2.5 py-2 text-xs text-[#11161A] bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg"
                  />
                </div>
              </div>

              {privacyFindings.length > 0 && (
                <div className="bg-[#FEF3C7]/60 border border-[#F59E0B]/40 rounded-lg px-3.5 py-2.5 text-xs text-[#92400E] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Rule check: {privacyFindings.map((f) => f.label).join(', ')}</p>
                    <p className="mt-0.5">{privacyFindings[0].message}</p>
                  </div>
                </div>
              )}

              <textarea
                value={contentDraft}
                onChange={(e) => {
                  setContentDraft(e.target.value);
                  setDirty(true);
                }}
                maxLength={LIMITS.NOTE_CONTENT_MAX}
                rows={13}
                placeholder="Write clearly so future you finds what matters in under a minute..."
                aria-label="Note content"
                className="w-full text-sm sm:text-[15px] leading-relaxed text-[#11161A] placeholder:text-[#9AA3AC] bg-transparent focus:outline-none resize-y max-w-[75ch]"
              />

              <div className="flex items-center justify-between text-xs text-[#6E7780] pt-3 border-t border-[#E3E6EA]">
                <span className="tabular-nums">
                  {contentDraft.length.toLocaleString()} / {LIMITS.NOTE_CONTENT_MAX.toLocaleString()} chars
                </span>
                <span>
                  {saveMessage ? (
                    <span className="text-[#166534] font-medium">{saveMessage}</span>
                  ) : dirty ? (
                    'Unsaved changes'
                  ) : (
                    'Synced'
                  )}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
