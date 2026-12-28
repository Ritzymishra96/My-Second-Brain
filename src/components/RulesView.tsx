import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Lock } from 'lucide-react';
import { FOLDERS, LIMITS, type FolderId } from '../lib/types';
import { updateAiAllowedFolders, updateRulesNote } from '../lib/store';
import { checkSensitiveContent } from '../lib/privacy';

interface RulesViewProps {
  uid: string;
  rulesNote: string;
  aiAllowedFolders: FolderId[];
}

const CORE_RULES = [
  'No passwords, PINs or ID numbers in notes.',
  'No employer or client data.',
  'No private matters belonging to other people.',
  'An AI tool does not change or delete my tasks unless I ask.',
];

export function RulesView({ uid, rulesNote, aiAllowedFolders }: RulesViewProps) {
  const [draft, setDraft] = useState(rulesNote);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDraft(rulesNote);
  }, [rulesNote]);

  const privacyFindings = useMemo(() => checkSensitiveContent(draft), [draft]);

  async function handleToggleFolder(folderId: FolderId) {
    const exists = aiAllowedFolders.includes(folderId);
    const next = exists
      ? aiAllowedFolders.filter((f) => f !== folderId)
      : [...aiAllowedFolders, folderId];
    await updateAiAllowedFolders(uid, next);
  }

  async function handleSaveNote() {
    if (saving) return;
    setSaving(true);
    setSavedNotice(false);
    try {
      await updateRulesNote(uid, draft);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-[#E3E6EA]">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#11161A]">
          Rules
        </h1>
        <p className="text-sm text-[#525B63] mt-1">
          A one-page note defining what an AI tool may read, edit, and never touch.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 space-y-5">
          {/* Core 4 rules */}
          <div className="bg-white border border-[#E3E6EA] rounded-xl p-5 space-y-3">
            <h2 className="font-display text-lg font-semibold text-[#11161A]">Four core boundaries</h2>
            <ul className="divide-y divide-[#E3E6EA]">
              {CORE_RULES.map((rule) => (
                <li key={rule} className="py-3 text-sm text-[#11161A] flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-[#1E5641] shrink-0 mt-0.5" />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Folder allowlist */}
          <div className="bg-white border border-[#E3E6EA] rounded-xl p-5 space-y-3">
            <h2 className="font-display text-lg font-semibold text-[#11161A]">Folder sharing boundaries</h2>
            <p className="text-xs text-[#525B63] leading-relaxed">
              Mark which folders you would ever allow a future scheduled AI helper to read. By default, every folder stays private.
            </p>
            <div className="divide-y divide-[#E3E6EA] pt-1">
              {FOLDERS.map((folder) => {
                const allowed = aiAllowedFolders.includes(folder.id);
                return (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => handleToggleFolder(folder.id)}
                    className="w-full py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#11161A]">{folder.label}</p>
                      <p className="text-xs text-[#6E7780]">{folder.description}</p>
                    </div>
                    <span
                      className={`px-2.5 py-1 text-xs font-medium rounded-md shrink-0 whitespace-nowrap ${
                        allowed
                          ? 'bg-[#EEF5F1] text-[#1E5641]'
                          : 'bg-[#F7F8F9] text-[#525B63] border border-[#E3E6EA]'
                      }`}
                    >
                      {allowed ? 'Readable' : 'Never share'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Editable One-Page Rules Note */}
        <section className="lg:col-span-7 bg-white border border-[#E3E6EA] rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E3E6EA]">
            <h2 className="font-display text-lg font-semibold text-[#11161A]">One-page Rules note</h2>
            <div className="flex items-center gap-3">
              {savedNotice && (
                <span className="text-xs font-medium text-[#166534] inline-flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  Saved
                </span>
              )}
              <button
                type="button"
                onClick={handleSaveNote}
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-[#1E5641] hover:bg-[#164232] disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap shrink-0 min-h-[36px]"
              >
                {saving ? 'Saving...' : 'Save rules'}
              </button>
            </div>
          </div>

          {privacyFindings.length > 0 && (
            <div className="bg-[#FEF3C7]/60 border border-[#F59E0B]/40 rounded-lg px-3.5 py-2.5 text-xs text-[#92400E] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{privacyFindings[0].message}</span>
            </div>
          )}

          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={LIMITS.RULES_NOTE_MAX}
            rows={18}
            aria-label="Personal one-page Rules note"
            className="w-full text-sm leading-relaxed text-[#11161A] bg-[#F7F8F9] border border-[#E3E6EA] rounded-lg p-4 resize-y"
          />

          <p className="text-xs text-[#6E7780] tabular-nums">
            {draft.length.toLocaleString()} / {LIMITS.RULES_NOTE_MAX.toLocaleString()} characters
          </p>
        </section>
      </div>
    </div>
  );
}
