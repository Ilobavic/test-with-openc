import { useNavigate } from 'react-router-dom'
import { Compass } from 'lucide-react'
import { Button, EmptyState } from '../components/ui'

export default function NotFound() {
  const navigate = useNavigate()
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="card w-full max-w-md">
        <EmptyState
          icon={Compass}
          title="Page not found"
          description="The page you're looking for doesn't exist or may have been moved. Let's get you back to familiar ground."
          action={<Button onClick={() => navigate('/dashboard')}>Back to dashboard</Button>}
        />
        <p className="pb-6 text-center text-xs text-ink-faint">
          Or press <kbd className="rounded border border-line bg-surface-sunken px-1.5 py-0.5 font-mono text-[10.5px]">Ctrl/⌘ K</kbd> to search the workspace.
        </p>
      </div>
    </div>
  )
}
