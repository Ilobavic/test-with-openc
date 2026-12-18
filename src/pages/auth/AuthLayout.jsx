import { BarChart3, Check, MessageSquare, SquareCheck } from 'lucide-react'
import { LogoMark } from '../../components/Logo'

const HIGHLIGHTS = [
  { icon: SquareCheck, title: 'Projects and tasks that stay in sync', body: 'Kanban, table and calendar views over the same source of truth.' },
  { icon: MessageSquare, title: 'Realtime collaboration', body: 'Messages, mentions and notifications the moment they happen.' },
  { icon: BarChart3, title: 'Insight without spreadsheets', body: 'Completion rates, workload and momentum — exported in one click.' },
]

export default function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="flex min-h-screen bg-surface">
      {/* Brand panel */}
      <aside className="relative hidden w-[46%] flex-col justify-between overflow-hidden bg-[#0f1024] p-10 text-white lg:flex xl:p-14">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.16]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,.14) 1px, transparent 1px)',
            backgroundSize: '44px 44px',
            maskImage: 'radial-gradient(ellipse 80% 60% at 30% 20%, black, transparent)',
          }}
          aria-hidden="true"
        />
        <div className="pointer-events-none absolute -right-32 -top-32 h-[420px] w-[420px] rounded-full bg-indigo-500/25 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-40 -left-24 h-[380px] w-[380px] rounded-full bg-violet-600/20 blur-3xl" aria-hidden="true" />

        <div className="relative flex items-center gap-2.5">
          <LogoMark className="h-8 w-8" />
          <span className="text-[17px] font-bold tracking-[-0.04em]">NEXUS</span>
          <span className="ml-2 rounded-full border border-white/15 px-2 py-0.5 text-[11px] font-medium text-white/70">Workspace OS</span>
        </div>

        <div className="relative max-w-md">
          <h2 className="text-balance text-[34px] font-semibold leading-[1.12] tracking-[-0.035em] xl:text-[40px]">
            The calm way to run projects and teams.
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed text-white/65">
            NEXUS brings projects, tasks, conversations, files and analytics together in one fast, focused workspace.
          </p>
          <ul className="mt-9 space-y-5">
            {HIGHLIGHTS.map((h) => (
              <li key={h.title} className="flex items-start gap-3.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.07]">
                  <h.icon className="h-4 w-4 text-indigo-300" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[14px] font-medium text-white">{h.title}</p>
                  <p className="mt-0.5 text-[13px] leading-relaxed text-white/55">{h.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative flex items-center gap-6 text-[12px] text-white/45">
          <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-indigo-300" aria-hidden="true" /> Workspace-level data isolation</span>
          <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-indigo-300" aria-hidden="true" /> Role-based permissions</span>
        </div>
      </aside>

      {/* Form panel */}
      <main className="flex flex-1 flex-col items-center justify-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-[400px]">
          <div className="mb-8 flex items-center gap-2 lg:hidden">
            <LogoMark className="h-8 w-8" />
            <span className="text-[17px] font-bold tracking-[-0.04em] text-ink">NEXUS</span>
          </div>
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.03em] text-ink">{title}</h1>
          {subtitle ? <p className="mt-1.5 text-[14px] leading-relaxed text-ink-muted">{subtitle}</p> : null}
          <div className="mt-7">{children}</div>
          {footer ? <div className="mt-6 text-center text-[13.5px] text-ink-muted">{footer}</div> : null}
        </div>
      </main>
    </div>
  )
}
