'use client'

import { useCallback, useRef, useState } from 'react'

export const UPLOAD_ACCEPT = 'application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png'
/** The same limit the server holds (UPLOAD_MAX_BYTES). Checked here first so a person on a phone is told before the wait. */
export const UPLOAD_LIMIT_BYTES = 10 * 1024 * 1024
export const UPLOAD_MAX_FILES = 20

export type UploadProblem = 'type' | 'size' | 'empty' | 'mismatch' | 'other'

export interface UploadedDocument {
  path: string
  sha256: string
  size: number
}

export interface UploadItem {
  id: string
  name: string
  size: number
  status: 'uploading' | 'done' | 'failed'
  /** 0 to 100 while uploading. */
  percent: number
  problem: UploadProblem | null
  document: UploadedDocument | null
}

const BY_EXTENSION: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' }

/** The type to send. Some phones give a file no type, so the extension is the fallback. Null when it is neither. */
export function uploadContentType(file: { name: string; type: string }): string | null {
  const type = file.type.toLowerCase()
  if (type === 'application/pdf' || type === 'image/jpeg' || type === 'image/png') return type
  if (type === 'image/jpg') return 'image/jpeg'
  if (type !== '') return null
  const extension = file.name.toLowerCase().split('.').pop() ?? ''
  return BY_EXTENSION[extension] ?? null
}

/** What stops a file before it is sent, or null when it can go. */
export function uploadPrecheck(file: { name: string; type: string; size: number }): UploadProblem | null {
  if (uploadContentType(file) === null) return 'type'
  if (file.size === 0) return 'empty'
  if (file.size > UPLOAD_LIMIT_BYTES) return 'size'
  return null
}

function problemFrom(reason: unknown): UploadProblem {
  return reason === 'type' || reason === 'size' || reason === 'empty' || reason === 'mismatch' ? reason : 'other'
}

/**
 * Sends each chosen file to the link's upload route as it is chosen, and
 * keeps a row per file with its progress. XMLHttpRequest is used because it
 * reports how much of the body has gone, which fetch does not.
 */
export function useUpload(endpoint: string) {
  const [items, setItems] = useState<UploadItem[]>([])
  const files = useRef(new Map<string, File>())
  const requests = useRef(new Map<string, XMLHttpRequest>())
  const counter = useRef(0)

  const patch = useCallback((id: string, change: Partial<UploadItem>) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...change } : item)))
  }, [])

  const send = useCallback(
    (id: string, file: File) => {
      const contentType = uploadContentType(file)
      if (contentType === null) return
      const request = new XMLHttpRequest()
      requests.current.set(id, request)
      request.open('POST', endpoint)
      request.setRequestHeader('Content-Type', contentType)
      request.responseType = 'text'
      request.upload.onprogress = (event) => {
        if (event.lengthComputable) patch(id, { percent: Math.min(99, Math.round((event.loaded / event.total) * 100)) })
      }
      const fail = (problem: UploadProblem) => patch(id, { status: 'failed', problem, percent: 0 })
      request.onerror = () => fail('other')
      request.ontimeout = () => fail('other')
      request.onload = () => {
        requests.current.delete(id)
        let body: { ok?: boolean; reason?: unknown; document?: UploadedDocument } = {}
        try {
          body = JSON.parse(request.responseText) as typeof body
        } catch {
          body = {}
        }
        if (body.ok === true && body.document !== undefined) patch(id, { status: 'done', percent: 100, problem: null, document: body.document })
        else fail(problemFrom(body.reason))
      }
      request.send(file)
    },
    [endpoint, patch],
  )

  const add = useCallback(
    (incoming: File[]) => {
      const fresh: UploadItem[] = []
      for (const file of incoming) {
        const id = `upload-${(counter.current += 1)}`
        const problem = uploadPrecheck(file)
        fresh.push({ id, name: file.name, size: file.size, status: problem === null ? 'uploading' : 'failed', percent: 0, problem, document: null })
        if (problem === null) {
          files.current.set(id, file)
          send(id, file)
        }
      }
      setItems((current) => [...current, ...fresh])
    },
    [send],
  )

  const retry = useCallback(
    (id: string) => {
      const file = files.current.get(id)
      if (file === undefined) return
      patch(id, { status: 'uploading', percent: 0, problem: null })
      send(id, file)
    },
    [patch, send],
  )

  const remove = useCallback((id: string) => {
    requests.current.get(id)?.abort()
    requests.current.delete(id)
    files.current.delete(id)
    setItems((current) => current.filter((item) => item.id !== id))
  }, [])

  return { items, add, retry, remove }
}
