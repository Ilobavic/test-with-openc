import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Download, File as FileIcon, FileImage, FileSpreadsheet, FileText, FolderOpen, Plus, Trash2, UploadCloud, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { api, downloadWorkspaceFile, fetchFileBlob } from '../lib/api'
import { cn, fmtBytes, fmtDate, timeAgo } from '../lib/utils'
import { FILE_ACCEPT, ROLE_RANK } from '../lib/constants'
import { Avatar, Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Modal, PageHeader, SearchInput, Select, Skeleton } from '../components/ui'

function kindOf(file) {
  const m = (file.mimeType || '').toLowerCase()
  const name = (file.name || '').toLowerCase()
  if (file.category === 'image' || m.startsWith('image/')) return 'image'
  if (m.includes('pdf') || name.endsWith('.pdf')) return 'pdf'
  if (m.includes('sheet') || m.includes('excel') || name.endsWith('.csv') || name.endsWith('.xlsx') || name.endsWith('.xls')) return 'sheet'
  return 'doc'
}
function KindIcon({ kind, className }) {
  const map = { image: FileImage, pdf: FileText, sheet: FileSpreadsheet, doc: FileText }
  const Icon = map[kind] || FileIcon
  return <Icon className={className} aria-hidden="true" />
}
function typeLabel(kind) { return ({ image: 'Image', pdf: 'PDF', sheet: 'Spreadsheet', doc: 'Document' }[kind] || 'File') }

export default function Files() {
  const { activeWorkspaceId, activeWorkspace, user } = useAuth()
  const { toast } = useToast()
  const location = useLocation()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const rank = ROLE_RANK[activeWorkspace?.role] || 0

  const [items, setItems] = useState([])
  const [stats, setStats] = useState(null)
  const [limits, setLimits] = useState(null)
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [projectFilter, setProjectFilter] = useState(() => params.get('project') || '')
  const [typeFilter, setTypeFilter] = useState('')

  const [uploadOpen, setUploadOpen] = useState(false)
  const [uploadProject, setUploadProject] = useState('')
  const [uploadFile, setUploadFile] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const inputRef = useRef(null)

  const [preview, setPreview] = useState(null) // file
  const [previewUrl, setPreviewUrl] = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState('')

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  const syncUrlProject = (value) => {
    setProjectFilter(value)
    setParams((prev) => { const n = new URLSearchParams(prev); if (value) n.set('project', value); else n.delete('project'); return n }, { replace: true })
  }

  const load = useCallback(async () => {
    if (!activeWorkspaceId) return
    setLoading(true); setError('')
    try {
      const qs = new URLSearchParams()
      if (search.trim()) qs.set('search', search.trim())
      if (projectFilter) qs.set('projectId', projectFilter)
      if (typeFilter) qs.set('type', typeFilter)
      const res = await api.get(`/workspaces/${activeWorkspaceId}/files${qs.toString() ? `?${qs}` : ''}`)
      setItems(res.items || [])
      setStats(res.stats || null)
      setLimits(res.limits || null)
    } catch (err) { setError(err.message || 'Could not load files') }
    finally { setLoading(false) }
  }, [activeWorkspaceId, search, projectFilter, typeFilter])

  useEffect(() => { load() }, [load])
  useEffect(() => { if (!activeWorkspaceId) return; api.get(`/workspaces/${activeWorkspaceId}/projects?pageSize=50&archived=all&sort=name&order=asc`).then(r => setProjects(r.items || [])).catch(() => {}) }, [activeWorkspaceId])

  useEffect(() => {
    if (location.state?.upload) {
      setUploadProject(projectFilter || '')
      setUploadOpen(true)
      navigate(location.pathname + location.search, { replace: true, state: null })
    }
  }, [location.state, location.pathname, location.search, navigate, projectFilter])

  // Open a specific file via ?file=
  useEffect(() => {
    const fileId = params.get('file')
    if (!fileId || !items.length) return
    const f = items.find((x) => x.id === fileId)
    if (f) openPreview(f)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, items.length])

  const filtered = items // server already filtered; keep for clarity

  const openPreview = async (file) => {
    setPreview(file)
    setPreviewUrl('')
    setPreviewError('')
    const kind = kindOf(file)
    if (kind === 'image' || kind === 'pdf') {
      setPreviewLoading(true)
      try {
        const blob = await fetchFileBlob(activeWorkspaceId, file.id, { inline: true })
        const url = URL.createObjectURL(blob)
        setPreviewUrl(url)
      } catch (err) { setPreviewError(err.message || 'Could not load preview') }
      finally { setPreviewLoading(false) }
    }
  }
  const closePreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setPreview(null); setPreviewUrl(''); setPreviewError('')
    if (params.get('file')) setParams((prev) => { const n = new URLSearchParams(prev); n.delete('file'); return n }, { replace: true })
  }

  const pickFile = (f) => {
    if (!f) return
    const max = (limits?.maxMb || 10) * 1024 * 1024
    if (f.size > max) { toast.error(`That file is too large. The limit is ${limits?.maxMb || 10} MB.`); return }
    setUploadFile(f)
  }

  const onDrop = (e) => {
    e.preventDefault(); setDragOver(false)
    const f = e.dataTransfer?.files?.[0]
    if (f) pickFile(f)
  }

  const doUpload = async () => {
    if (!uploadFile) { toast.error('Choose a file to upload'); return }
    setUploading(true)
    try {
      const fd = new FormData()
      fd.append('file', uploadFile)
      if (uploadProject) fd.append('projectId', uploadProject)
      const res = await api.post(`/workspaces/${activeWorkspaceId}/files`, undefined, { formData: fd })
      toast.success(`Uploaded “${res.file?.name || uploadFile.name}”`)
      setUploadOpen(false); setUploadFile(null); setUploadProject('')
      load()
    } catch (err) { toast.error(err.message || 'Upload failed') }
    finally { setUploading(false) }
  }

  const onDelete = async () => {
    if (!deleteTarget) return
    setDeleteBusy(true)
    try {
      await api.delete(`/workspaces/${activeWorkspaceId}/files/${deleteTarget.id}`)
      toast.success('File deleted')
      if (preview?.id === deleteTarget.id) closePreview()
      setDeleteTarget(null)
      load()
    } catch (err) { toast.error(err.message || 'Could not delete the file') }
    finally { setDeleteBusy(false) }
  }

  const canDelete = (f) => f.uploadedBy?.id === user?.id || rank >= 3

  const download = async (f) => {
    try { await downloadWorkspaceFile(activeWorkspaceId, f) } catch (err) { toast.error(err.message || 'Download failed') }
  }

  const maxMb = limits?.maxMb || 10

  return (
    <div className="space-y-5">
      <PageHeader title="Files" description="Upload and share documents, images and exports with your workspace." actions={<Button icon={Plus} onClick={() => { setUploadProject(projectFilter || ''); setUploadOpen(true) }}>Upload file</Button>}>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-ink-muted">
          <span>{stats?.total ?? items.length} files</span>
          <span className="text-ink-faint">·</span>
          <span>{fmtBytes(stats?.totalBytes || 0)} used</span>
        </div>
      </PageHeader>

      <Card className="p-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <SearchInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search files by name…" className="w-full sm:max-w-xs" aria-label="Search files" />
          <Select aria-label="Filter by project" value={projectFilter} onChange={(e) => syncUrlProject(e.target.value)} className="w-full sm:w-[220px]">
            <option value="">All projects</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Select aria-label="Filter by type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="w-full sm:w-[180px]">
            <option value="">All types</option>
            <option value="image">Images</option>
            <option value="pdf">PDFs</option>
            <option value="document">Documents</option>
            <option value="text">Text / data</option>
            <option value="other">Other</option>
          </Select>
          {(search || projectFilter || typeFilter) ? <button type="button" onClick={() => { setSearch(''); setTypeFilter(''); syncUrlProject('') }} className="focus-ring rounded-lg px-2 py-1.5 text-[13px] font-medium text-ink-muted hover:bg-surface-sunken hover:text-ink">Clear</button> : null}
        </div>
      </Card>

      {error ? <ErrorState title="Couldn't load files" description={error} onRetry={load} /> : loading && !items.length ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <Card key={i} className="p-4"><Skeleton className="h-10 w-10 rounded-xl" /><Skeleton className="mt-3 h-4 w-2/3" /><Skeleton className="mt-2 h-3 w-1/2" /></Card>)}</div>
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState icon={FolderOpen} title={search || projectFilter || typeFilter ? 'No files match' : 'No files yet'} description={search || projectFilter || typeFilter ? 'Try a different search or clear the filters.' : 'Upload a file to share it with your workspace. Images and PDFs can be previewed here.'} action={search || projectFilter || typeFilter ? <Button variant="secondary" onClick={() => { setSearch(''); setTypeFilter(''); syncUrlProject('') }}>Clear filters</Button> : <Button icon={UploadCloud} onClick={() => setUploadOpen(true)}>Upload a file</Button>} />
        </Card>
      ) : (
        <div className={cn('grid gap-3 sm:grid-cols-2 xl:grid-cols-3', loading && 'opacity-70 transition-opacity')}>
          {filtered.map((f) => {
            const kind = kindOf(f)
            return (
              <Card key={f.id} className="group flex flex-col p-4">
                <div className="flex items-start gap-3">
                  <button type="button" onClick={() => openPreview(f)} className={cn('focus-ring flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line', kind === 'image' ? 'bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300' : kind === 'pdf' ? 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300' : kind === 'sheet' ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300')}>
                    <KindIcon kind={kind} className="h-5 w-5" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <button type="button" onClick={() => openPreview(f)} className="focus-ring block max-w-full truncate rounded text-left text-[13.5px] font-semibold text-ink hover:text-brand-600 dark:hover:text-brand-400" title={f.name}>{f.name}</button>
                    <p className="mt-0.5 text-[12px] text-ink-muted">{typeLabel(kind)} · {fmtBytes(f.size)}</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-2 text-[11.5px] text-ink-faint">
                  {f.uploadedBy ? <><Avatar name={f.uploadedBy.name} src={f.uploadedBy.avatarUrl} size="xs" /><span className="truncate">{f.uploadedBy.name}</span></> : <span>Unknown</span>}
                  <span className="ml-auto shrink-0">{timeAgo(f.createdAt)}</span>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-3">
                  <span className="min-w-0 truncate text-[11.5px] text-ink-faint">{f.project?.name ? <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-brand-500" />{f.project.name}</span> : 'No project'}</span>
                  <div className="flex shrink-0 items-center gap-1">
                    <button type="button" onClick={() => download(f)} className="focus-ring rounded-lg p-1.5 text-ink-faint hover:bg-surface-sunken hover:text-ink" aria-label={`Download ${f.name}`} title="Download"><Download className="h-4 w-4" /></button>
                    {canDelete(f) ? <button type="button" onClick={() => setDeleteTarget(f)} className="focus-ring rounded-lg p-1.5 text-ink-faint hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-300" aria-label={`Delete ${f.name}`} title="Delete"><Trash2 className="h-4 w-4" /></button> : null}
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {/* Upload modal */}
      <Modal open={uploadOpen} onClose={() => !uploading && setUploadOpen(false)} title="Upload a file" description={`Share a file with your workspace. Max ${maxMb} MB.`} size="md"
        footer={<><Button variant="secondary" size="sm" onClick={() => setUploadOpen(false)} disabled={uploading}>Cancel</Button><Button size="sm" icon={UploadCloud} loading={uploading} disabled={!uploadFile} onClick={doUpload}>Upload</Button></>}>
        <div className="space-y-4">
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            className={cn('rounded-xl border-2 border-dashed px-5 py-8 text-center transition-colors', dragOver ? 'border-brand-500 bg-brand-50/60 dark:bg-brand-500/10' : 'border-line bg-surface-sunken/40')}
          >
            <UploadCloud className="mx-auto h-8 w-8 text-ink-faint" aria-hidden="true" />
            <p className="mt-2 text-[13.5px] font-medium text-ink">Drag and drop a file here</p>
            <p className="mt-1 text-[12.5px] text-ink-muted">or</p>
            <div className="mt-3 flex justify-center">
              <Button variant="secondary" size="sm" onClick={() => inputRef.current?.click()}>Choose file</Button>
            </div>
            <input ref={inputRef} type="file" className="hidden" accept={FILE_ACCEPT} onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = '' }} />
            <p className="mt-3 text-[11.5px] text-ink-faint">Images, PDFs, docs, spreadsheets, text, zip. Up to {maxMb} MB.</p>
          </div>
          {uploadFile ? (
            <div className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300"><FileIcon className="h-4 w-4" /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-ink">{uploadFile.name}</p>
                <p className="text-[11.5px] text-ink-faint">{fmtBytes(uploadFile.size)}</p>
              </div>
              <button type="button" onClick={() => setUploadFile(null)} className="focus-ring rounded-lg p-1.5 text-ink-faint hover:bg-surface-sunken hover:text-ink" aria-label="Remove selected file"><X className="h-4 w-4" /></button>
            </div>
          ) : null}
          <div>
            <label htmlFor="upload-project" className="label-base">Attach to project <span className="font-normal text-ink-faint">(optional)</span></label>
            <Select id="upload-project" value={uploadProject} onChange={(e) => setUploadProject(e.target.value)} className="mt-1">
              <option value="">No project</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </div>
        </div>
      </Modal>

      {/* Preview modal */}
      <Modal open={!!preview} onClose={closePreview} title={preview?.name || 'File'} description={preview ? `${typeLabel(kindOf(preview))} · ${fmtBytes(preview.size)} · Uploaded ${fmtDate(preview.createdAt)}` : undefined} size="xl"
        footer={preview ? <><Button variant="secondary" size="sm" icon={Download} onClick={() => download(preview)}>Download</Button>{canDelete(preview) ? <Button variant="danger-soft" size="sm" icon={Trash2} onClick={() => setDeleteTarget(preview)}>Delete</Button> : null}<span className="flex-1" /><Button variant="secondary" size="sm" onClick={closePreview}>Close</Button></> : null}>
        {preview ? (
          <div>
            {previewLoading ? <div className="flex items-center justify-center py-16"><Skeleton className="h-64 w-full rounded-xl" /></div>
              : previewError ? <ErrorState title="Preview unavailable" description={previewError} onRetry={() => openPreview(preview)} />
              : previewUrl && kindOf(preview) === 'image' ? <div className="flex items-center justify-center rounded-xl border border-line bg-surface-sunken/40 p-3"><img src={previewUrl} alt={preview.name} className="max-h-[60vh] w-auto max-w-full rounded-lg object-contain" /></div>
              : previewUrl && kindOf(preview) === 'pdf' ? <iframe src={previewUrl} title={preview.name} className="h-[60vh] w-full rounded-xl border border-line bg-white" />
              : <div className="flex flex-col items-center justify-center rounded-xl border border-line bg-surface-sunken/40 px-6 py-14 text-center">
                  <KindIcon kind={kindOf(preview)} className="h-10 w-10 text-ink-faint" />
                  <p className="mt-3 text-[14px] font-semibold text-ink">Preview not available for this file type</p>
                  <p className="mt-1 text-[13px] text-ink-muted">You can still download it to your device.</p>
                  <Button className="mt-4" icon={Download} onClick={() => download(preview)}>Download file</Button>
                </div>}
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-faint">
              <span>Uploaded by {preview.uploadedBy?.name || 'Unknown'}</span>
              {preview.project?.name ? <span>Project: {preview.project.name}</span> : <span>No project</span>}
              <span>{fmtDate(preview.createdAt, { month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog open={!!deleteTarget} onClose={() => !deleteBusy && setDeleteTarget(null)} onConfirm={onDelete} loading={deleteBusy} title={`Delete “${deleteTarget?.name || 'this file'}”?`} description="This permanently deletes the file from the workspace. This cannot be undone." confirmLabel="Delete file" />
    </div>
  )
}
