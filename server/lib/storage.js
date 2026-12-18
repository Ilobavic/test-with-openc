// File storage abstraction.
//
// Local development / tests keep files on disk under UPLOAD_DIR/<workspaceId>/.
// On Vercel (serverless, ephemeral filesystem) set BLOB_READ_WRITE_TOKEN and
// files are stored in Vercel Blob instead. Private blobs are proxied through
// the authenticated download route, so workspace isolation still applies.
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'

export const UPLOAD_ROOT = path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads')
export const usingBlobStorage = Boolean(process.env.BLOB_READ_WRITE_TOKEN)

const BLOB_PREFIX = 'nexus'

function blobKey(workspaceId, storedName) {
  return `${BLOB_PREFIX}/${workspaceId}/${storedName}`
}

function diskPath(workspaceId, storedName) {
  const root = path.resolve(UPLOAD_ROOT, workspaceId)
  const abs = path.resolve(root, storedName)
  if (!abs.startsWith(root + path.sep)) throw new Error('Invalid file path')
  return abs
}

async function blobClient() {
  return import('@vercel/blob')
}

export async function saveStoredFile({ workspaceId, storedName, buffer, contentType }) {
  if (usingBlobStorage) {
    const { put } = await blobClient()
    await put(blobKey(workspaceId, storedName), buffer, {
      access: 'private',
      addRandomSuffix: false,
      contentType: contentType || undefined,
    })
    return
  }
  const dir = path.join(UPLOAD_ROOT, workspaceId)
  await fsp.mkdir(dir, { recursive: true })
  await fsp.writeFile(diskPath(workspaceId, storedName), buffer)
}

export async function openStoredFile(workspaceId, storedName) {
  if (usingBlobStorage) {
    const { get } = await blobClient()
    const result = await get(blobKey(workspaceId, storedName), { access: 'private' })
    if (!result) return null
    return { stream: result.stream }
  }
  const abs = diskPath(workspaceId, storedName)
  if (!fs.existsSync(abs)) return null
  return { stream: fs.createReadStream(abs) }
}

export async function deleteStoredFile(workspaceId, storedName) {
  if (usingBlobStorage) {
    const { del } = await blobClient()
    await del(blobKey(workspaceId, storedName)).catch(() => {})
    return
  }
  await fsp.unlink(diskPath(workspaceId, storedName)).catch(() => {})
}
