/**
 * Local filesystem storage — replaces Supabase Storage.
 * Files are stored outside the public directory and served via /api/files/[...path].
 * Drop-in replacement: same function signatures as storage.ts.
 */

import fs from "node:fs/promises"
import path from "node:path"

const STORAGE_ROOT = process.env.STORAGE_ROOT ?? path.join(process.cwd(), "storage")

export async function uploadCV(
  fileBuffer: Buffer,
  fileName: string,
  userId: string
): Promise<string> {
  const dir = path.join(STORAGE_ROOT, "uploads", "cvs", userId)
  await fs.mkdir(dir, { recursive: true })

  const safeName = `${Date.now()}-${fileName.replace(/[^a-zA-Z0-9._-]/g, "_")}`
  const filePath = path.join(dir, safeName)
  await fs.writeFile(filePath, fileBuffer)

  // Return a relative URL path served by our file API
  return `/api/files/cvs/${userId}/${safeName}`
}

export async function uploadExport(
  fileBuffer: Buffer,
  fileName: string,
  userId: string
): Promise<string> {
  const dir = path.join(STORAGE_ROOT, "uploads", "exports", userId)
  await fs.mkdir(dir, { recursive: true })

  const safeName = `${Date.now()}-${fileName.replace(/[^a-zA-Z0-9._-]/g, "_")}`
  const filePath = path.join(dir, safeName)
  await fs.writeFile(filePath, fileBuffer)

  return `/api/files/exports/${userId}/${safeName}`
}

export async function deleteFile(fileUrl: string): Promise<void> {
  // Parse the URL path back to a filesystem path
  // URL format: /api/files/{bucket}/{userId}/{filename}
  const parts = fileUrl.replace("/api/files/", "").split("/")
  if (parts.length < 3) return

  const [bucket, userId, ...rest] = parts
  const filePath = path.join(STORAGE_ROOT, "uploads", bucket, userId, ...rest)

  await fs.unlink(filePath).catch(() => {
    // Ignore — file may already be gone
  })
}

export async function getFileBuffer(fileUrl: string): Promise<Buffer | null> {
  const parts = fileUrl.replace("/api/files/", "").split("/")
  if (parts.length < 3) return null

  const [bucket, userId, ...rest] = parts
  const filePath = path.join(STORAGE_ROOT, "uploads", bucket, userId, ...rest)

  return fs.readFile(filePath).catch(() => null)
}
