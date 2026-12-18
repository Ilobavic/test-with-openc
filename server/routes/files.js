import { Router } from 'express'
import multer from 'multer'
import path from 'node:path'
import crypto from 'node:crypto'
import { prisma } from '../lib/prisma.js'
import { ApiError, asyncHandler, like } from '../lib/http.js'
import { requireAuth, requireWorkspace, canManage } from '../lib/auth.js'
import { logActivity } from '../lib/services.js'
import { saveStoredFile, openStoredFile, deleteStoredFile, usingBlobStorage } from '../lib/storage.js'

const router = Router({ mergeParams: true })
router.use(requireAuth, requireWorkspace())

const MAX_MB = Number(process.env.MAX_UPLOAD_MB) || 10
const MAX_BYTES = MAX_MB * 1024 * 1024

export const ALLOWED_TYPES = {
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/gif': ['.gif'],
  'image/webp': ['.webp'],
  'application/pdf': ['.pdf'],
  'text/plain': ['.txt'],
  'text/csv': ['.csv'],
  'text/markdown': ['.md'],
  'application/json': ['.json'],
  'application/zip': ['.zip'],
  'application/msword': ['.doc'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'application/vnd.ms-excel': ['.xls'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  'application/vnd.ms-powerpoint': ['.ppt'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx'],
}

// Files are buffered in memory and then written to disk (local) or Blob
// (Vercel) by the storage abstraction.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1, fields: 5 },
  fileFilter(_req, file, cb) {
    const allowed = ALLOWED_TYPES[file.mimetype]
    if (!allowed) return cb(new ApiError(415, 'This file type is not allowed'))
    const ext = path.extname(file.originalname).toLowerCase()
    if (ext && !allowed.includes(ext)) return cb(new ApiError(415, 'File extension does not match its content type'))
    cb(null, true)
  },
})

function storedNameFor(file) {
  const allowed = ALLOWED_TYPES[file.mimetype] || []
  const ext = path.extname(file.originalname).toLowerCase()
  const safeExt = allowed.includes(ext) ? ext : allowed[0] || ''
  return `${crypto.randomUUID()}${safeExt}`
}

function fileCategory(mime) {
  if (mime.startsWith('image/')) return 'image'
  if (mime === 'application/pdf') return 'pdf'
  if (mime.startsWith('text/') || mime === 'application/json') return 'text'
  if (mime.includes('word') || mime.includes('sheet') || mime.includes('excel') || mime.includes('presentation') || mime.includes('powerpoint')) return 'document'
  return 'other'
}

function safeName(name) {
  let n = String(name || 'file')
  try {
    // multer decodes latin1; restore UTF-8 multibyte names
    if (/[ÃÂ]/.test(n)) n = Buffer.from(n, 'latin1').toString('utf8')
  } catch {
    /* keep original */
  }
  return n.replace(/[\u0000-\u001f<>:"/\\|?*]/g, '_').slice(0, 180) || 'file'
}

const fileInclude = {
  uploadedBy: { select: { id: true, name: true, avatarUrl: true } },
  project: { select: { id: true, name: true, color: true } },
}

function shape(f) {
  return { ...f, category: fileCategory(f.mimeType) }
}

// ------------------------------------------------------------------- list
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = like(req.query.search || '')
    const { projectId, type } = req.query
    const all = await prisma.uploadedFile.findMany({
      where: {
        workspaceId: req.workspaceId,
        ...(projectId ? { projectId: projectId === 'none' ? null : projectId } : {}),
        ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { mimeType: { contains: q, mode: 'insensitive' } }] } : {}),
      },
      include: fileInclude,
      orderBy: { createdAt: 'desc' },
    })
    const shaped = all.map(shape)
    const items = type ? shaped.filter((f) => f.category === type) : shaped
    const totalBytes = shaped.reduce((sum, f) => sum + f.size, 0)
    res.json({
      items,
      stats: {
        total: shaped.length,
        totalBytes,
        images: shaped.filter((f) => f.category === 'image').length,
        documents: shaped.filter((f) => f.category === 'document' || f.category === 'pdf' || f.category === 'text').length,
      },
      limits: { maxMb: MAX_MB, allowed: Object.keys(ALLOWED_TYPES), storage: usingBlobStorage ? 'blob' : 'disk' },
    })
  }),
)

// ----------------------------------------------------------------- upload
router.post(
  '/',
  (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (!err) return next()
      if (err?.code === 'LIMIT_FILE_SIZE') return next(new ApiError(413, `File is too large. Maximum size is ${MAX_MB} MB.`))
      if (err instanceof multer.MulterError) return next(new ApiError(400, err.message))
      next(err)
    })
  },
  asyncHandler(async (req, res) => {
    if (!req.file) throw new ApiError(400, 'No file was uploaded')
    if (process.env.VERCEL && !usingBlobStorage) {
      throw new ApiError(503, 'File storage is not configured. Set BLOB_READ_WRITE_TOKEN in the deployment environment.')
    }
    const storedName = storedNameFor(req.file)
    let saved = false
    try {
      const projectId = typeof req.body.projectId === 'string' && req.body.projectId ? req.body.projectId : null
      if (projectId) {
        const project = await prisma.project.findFirst({ where: { id: projectId, workspaceId: req.workspaceId } })
        if (!project) throw new ApiError(422, 'Project not found in this workspace')
      }
      await saveStoredFile({
        workspaceId: req.workspaceId,
        storedName,
        buffer: req.file.buffer,
        contentType: req.file.mimetype,
      })
      saved = true
      const file = await prisma.uploadedFile.create({
        data: {
          workspaceId: req.workspaceId,
          projectId,
          uploadedById: req.user.id,
          name: safeName(req.file.originalname),
          storedName,
          mimeType: req.file.mimetype,
          size: req.file.size,
        },
        include: fileInclude,
      })
      await logActivity({
        workspaceId: req.workspaceId,
        actorId: req.user.id,
        action: 'file.uploaded',
        entityType: 'file',
        entityId: file.id,
        metadata: { name: file.name, size: file.size },
      })
      res.status(201).json({ file: shape(file) })
    } catch (err) {
      if (saved) await deleteStoredFile(req.workspaceId, storedName)
      throw err
    }
  }),
)

async function findFile(req) {
  const file = await prisma.uploadedFile.findFirst({
    where: { id: req.params.fileId, workspaceId: req.workspaceId },
    include: fileInclude,
  })
  if (!file) throw new ApiError(404, 'File not found')
  return file
}

// --------------------------------------------------------------- download
router.get(
  '/:fileId/download',
  asyncHandler(async (req, res) => {
    const file = await findFile(req)
    const stored = await openStoredFile(file.workspaceId, file.storedName)
    if (!stored) throw new ApiError(404, 'The stored file is missing from storage')
    res.setHeader('Content-Type', file.mimeType)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate')
    res.setHeader(
      'Content-Disposition',
      `${req.query.inline === '1' ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    )
    stored.stream.pipe(res)
  }),
)

// ----------------------------------------------------------------- delete
router.delete(
  '/:fileId',
  asyncHandler(async (req, res) => {
    const file = await findFile(req)
    if (file.uploadedById !== req.user.id && !canManage(req.role)) {
      throw new ApiError(403, 'You can only delete files you uploaded')
    }
    await prisma.uploadedFile.delete({ where: { id: file.id } })
    await deleteStoredFile(file.workspaceId, file.storedName)
    await logActivity({
      workspaceId: req.workspaceId,
      actorId: req.user.id,
      action: 'file.deleted',
      entityType: 'file',
      entityId: file.id,
      metadata: { name: file.name },
    })
    res.json({ ok: true })
  }),
)

export default router
