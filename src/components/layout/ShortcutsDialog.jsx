import { Modal } from '../ui'

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '')
const MOD = IS_MAC ? '⌘' : 'Ctrl'

const GROUPS = [
  {
    title: 'General',
    items: [
      { keys: [MOD, 'K'], label: 'Open command palette and search' },
      { keys: ['?'], label: 'Show keyboard shortcuts' },
      { keys: ['Esc'], label: 'Close dialogs, menus and panels' },
    ],
  },
  {
    title: 'Navigate',
    items: [
      { keys: ['Alt', '1'], label: 'Dashboard' },
      { keys: ['Alt', '2'], label: 'Projects' },
      { keys: ['Alt', '3'], label: 'Tasks' },
      { keys: ['Alt', '4'], label: 'Team' },
      { keys: ['Alt', '5'], label: 'Messages' },
      { keys: ['Alt', '6'], label: 'Calendar' },
      { keys: ['Alt', '7'], label: 'Files' },
      { keys: ['Alt', '8'], label: 'Analytics' },
    ],
  },
  {
    title: 'Kanban board',
    items: [
      { keys: ['Tab'], label: 'Move focus to a task card' },
      { keys: ['Space'], label: 'Pick up or drop the focused card' },
      { keys: ['←', '→'], label: 'Move a picked-up card between columns' },
      { keys: ['↑', '↓'], label: 'Move a picked-up card within a column' },
      { keys: ['Esc'], label: 'Cancel a move' },
    ],
  },
]

export default function ShortcutsDialog({ open, onClose }) {
  return (
    <Modal open={open} onClose={onClose} title="Keyboard shortcuts" description="Work faster with the keyboard." size="lg">
      <div className="grid gap-6 sm:grid-cols-2">
        {GROUPS.map((g) => (
          <div key={g.title} className={g.title === 'Kanban board' ? 'sm:col-span-1' : undefined}>
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">{g.title}</h3>
            <ul className="space-y-1.5">
              {g.items.map((item) => (
                <li key={item.label} className="flex items-center justify-between gap-3 text-[13px]">
                  <span className="text-ink-muted">{item.label}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {item.keys.map((k) => (
                      <kbd key={k} className="min-w-[24px] rounded-md border border-line bg-surface-sunken px-1.5 py-0.5 text-center font-mono text-[11px] font-medium text-ink-muted shadow-xs">
                        {k}
                      </kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-6 rounded-lg bg-surface-sunken px-3 py-2 text-xs text-ink-faint">
        Shortcuts are ignored while typing in inputs and text areas, except for {MOD} K and Esc.
      </p>
    </Modal>
  )
}
