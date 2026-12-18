import { Router } from 'express'
import multer from 'multer'
import path from 'node:path'
import fs from 'node:fs'
import crypto from 'node:crypto'
import { prisma } from '../lib/prisma.js'
import { ApiError, asyncHandler, like } from '../lib/http.js'
import { requireAuth, requireWorkspace, canManage } from '../lib/auth.js'
import { logActivity } from '../lib/services.js'

const router = Router({ mergeParams: true })
router.use(requireAuth, requireWorkspace())

export const UPLOAD_ROOT = path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads')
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

const storage = multer.diskStorage({
  destination(req, _file, cb) {
    const dir = path.join(UPLOAD_ROOT, req.workspaceId)
    fs.mkdir(dir, { recursive: true }, (err) => cb(err, dir))
  },
  filename(_req, file, cb) {
    const allowed = ALLOWED_TYPES[file.mimetype] || []
    const ext = path.extname(file.originalname).toLowerCase()
    const safeExt = allowed.includes(ext) ? ext : allowed[0] || ''
    cb(null, `${crypto.randomUUID()}${safeExt}`)
  },
})

const upload = multer({
  storage,
  limits: { fileSize: MAX_BYTES, files: 1, fields: 5 },
  fileFilter(_req, file, cb) {
    const allowed = ALLOWED_TYPES[file.mimetype]
    if (!allowed) return cb(new ApiError(415, 'This file type is not allowed'))
    const ext = path.extname(file.originalname).toLowerCase()
    if (ext && !allowed.includes(ext)) return cb(new ApiError(415, 'File extension does not match its content type'))
    cb(null, true)
  },
})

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
        ...(q ? { OR: [{ name: { contains: q } }, { mimeType: { contains: q } }] } : {}),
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
      limits: { maxMb: MAX_MB, allowed: Object.keys(ALLOWED_TYPES) },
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
    const cleanup = () => fs.promises.unlink(req.file.path).catch(() => {})
    try {
      const projectId = typeof req.body.projectId === 'string' && req.body.projectId ? req.body.projectId : null
      if (projectId) {
        const project = await prisma.project.findFirst({ where: { id: projectId, workspaceId: req.workspaceId } })
        if (!project) throw new ApiError(422, 'Project not found in this workspace')
      }
      const file = await prisma.uploadedFile.create({
        data: {
          workspaceId: req.workspaceId,
          projectId,
          uploadedById: req.user.id,
          name: safeName(req.file.originalname),
          storedName: req.file.filename,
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
      await cleanup()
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

function resolveStored(file) {
  const abs = path.resolve(UPLOAD_ROOT, file.workspaceId, file.storedName)
  const root = path.resolve(UPLOAD_ROOT, file.workspaceId)
  if (!abs.startsWith(root + path.sep)) throw new ApiError(400, 'Invalid file path')
  return abs
}

// --------------------------------------------------------------- download
router.get(
  '/:fileId/download',
  asyncHandler(async (req, res) => {
    const file = await findFile(req)
    const abs = resolveStored(file)
    if (!fs.existsSync(abs)) throw new ApiError(404, 'The stored file is missing from disk')
    res.setHeader('Content-Type', file.mimeType)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate')
    res.setHeader(
      'Content-Disposition',
      `${req.query.inline === '1' ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    )
    fs.createReadStream(abs).pipe(res)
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
    fs.promises.unlink(resolveStored(file)).catch(() => {})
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
