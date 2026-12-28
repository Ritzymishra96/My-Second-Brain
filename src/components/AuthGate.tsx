import { ArrowRight, BookOpen, CheckSquare, Moon, RefreshCw, Shield } from 'lucide-react';

interface AuthGateProps {
  onSignIn: () => void;
  signingIn: boolean;
  error: string | null;
}

export function AuthGate({ onSignIn, signingIn, error }: AuthGateProps) {
  return (
    <div className="min-h-dvh bg-[#F7F8F9] text-[#11161A] flex flex-col">
      <header className="w-full max-w-5xl mx-auto px-6 py-6 flex items-center justify-between gap-8">
        <span className="font-display text-lg font-semibold tracking-tight whitespace-nowrap shrink-0">
          My Second Brain
        </span>
        <button
          type="button"
          onClick={onSignIn}
          disabled={signingIn}
          className="px-4 py-2 text-sm font-medium text-white bg-[#1E5641] hover:bg-[#164232] disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          {signingIn ? 'Signing in...' : 'Sign in with Google'}
        </button>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-6 py-10 lg:py-16 flex flex-col justify-center">
        <div className="grid lg:grid-cols-12 gap-12 lg:gap-16 items-start">
          <div className="lg:col-span-7">
            <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-[#11161A] leading-[1.08] mb-5">
              One trusted place outside your head.
            </h1>
            <p className="text-base sm:text-lg text-[#525B63] leading-relaxed max-w-xl mb-8">
              Store daily tasks, keep long-term facts in five calm folders, track sleep by date, and close every week with a ten-minute Saturday review that sends one clear decision back to tomorrow.
            </p>

            <div className="flex flex-col sm:flex-row sm:items-center gap-4 mb-6">
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium text-white bg-[#1E5641] hover:bg-[#164232] disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
              >
                <span>{signingIn ? 'Connecting your account...' : 'Open my workspace'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <span className="text-xs text-[#6E7780]">
                Private to your Google account · Syncs between phone and laptop
              </span>
            </div>

            {error && (
              <p role="alert" className="text-sm text-[#B45309] bg-[#FEF3C7]/60 border border-[#F59E0B]/30 rounded-lg px-4 py-3 max-w-xl">
                {error}
              </p>
            )}

            <div className="mt-10 pt-8 border-t border-[#E3E6EA] text-sm text-[#525B63]">
              <p className="font-medium text-[#11161A] mb-2">The weekly loop</p>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>Daily list</span>
                <span aria-hidden="true" className="text-[#6E7780]">→</span>
                <span>Saturday review</span>
                <span aria-hidden="true" className="text-[#6E7780]">→</span>
                <span>Five-folder notes</span>
                <span aria-hidden="true" className="text-[#6E7780]">→</span>
                <span className="text-[#1E5641] font-medium">One decision back to daily</span>
              </p>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-[#E3E6EA] rounded-xl divide-y divide-[#E3E6EA]">
            <div className="p-5 flex items-start gap-3.5">
              <CheckSquare className="w-4 h-4 text-[#1E5641] mt-1 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-[#11161A] mb-0.5">Daily check-in (~2 min)</h2>
                <p className="text-sm text-[#525B63]">Tick done, clear as not done, log a blocker, and write one daily comment.</p>
              </div>
            </div>
            <div className="p-5 flex items-start gap-3.5">
              <BookOpen className="w-4 h-4 text-[#1E5641] mt-1 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-[#11161A] mb-0.5">Five-folder library</h2>
                <p className="text-sm text-[#525B63]">Journal, Projects, Areas, Resources, and Archive. One clear home for each fact.</p>
              </div>
            </div>
            <div className="p-5 flex items-start gap-3.5">
              <Moon className="w-4 h-4 text-[#1E5641] mt-1 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-[#11161A] mb-0.5">Sleep habit log</h2>
                <p className="text-sm text-[#525B63]">Target 7+ hours. Floor for a bad week: 3 nights. Date beside every figure.</p>
              </div>
            </div>
            <div className="p-5 flex items-start gap-3.5">
              <RefreshCw className="w-4 h-4 text-[#1E5641] mt-1 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-[#11161A] mb-0.5">Saturday review (~10 min)</h2>
                <p className="text-sm text-[#525B63]">Answer three questions and push one next-week decision directly onto your list.</p>
              </div>
            </div>
            <div className="p-5 flex items-start gap-3.5">
              <Shield className="w-4 h-4 text-[#1E5641] mt-1 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-[#11161A] mb-0.5">One-page Rules note</h2>
                <p className="text-sm text-[#525B63]">Clear boundaries for passwords, client data, and which folders stay private.</p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
