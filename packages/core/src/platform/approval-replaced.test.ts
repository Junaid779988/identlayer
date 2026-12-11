/**
 * The approval a waiting upload would replace (leftovers pass, 11 December
 * 2026), for the platform's check on /admin.
 */
import { describe, expect, it } from 'vitest'
import { approvalReplacedByUpload, approvedRowId } from './account'
import type { OfficerApprovalRow } from './store'

const ORG = 'org-demo'
const upload = (id: string, userId: string, at: string, outsourced = false): OfficerApprovalRow => ({ id, orgId: ORG, createdAt: at, userId, kind: 'officer', outsourced, moetApprovalReference: 'DEMO-MOET-1', documentPath: `demo/${id}.pdf`, approvedAt: null })
const accepted = (row: OfficerApprovalRow, at: string): OfficerApprovalRow => ({ ...row, id: approvedRowId(row.id), createdAt: at, approvedAt: at })

describe('approvalReplacedByUpload', () => {
  const first = upload('a', 'user-demo-officer', '2026-12-01T08:00:00.000Z')
  const firstAccepted = accepted(first, '2026-12-02T08:00:00.000Z')

  it('is null with nothing on record, a first upload, or an accepted latest row', () => {
    expect(approvalReplacedByUpload([])).toBeNull()
    expect(approvalReplacedByUpload([first])).toBeNull()
    expect(approvalReplacedByUpload([first, firstAccepted])).toBeNull()
  })

  it('names the approved officer an upload naming someone else would replace', () => {
    const desk = upload('b', 'user-demo-desk', '2026-12-05T08:00:00.000Z', true)
    expect(approvalReplacedByUpload([first, firstAccepted, desk])).toEqual({ officerUserId: 'user-demo-officer', approvedAt: '2026-12-02T08:00:00.000Z' })
  })

  it('names the approval an upload for the same person would replace, and ignores deputy rows', () => {
    const again = upload('c', 'user-demo-officer', '2026-12-06T08:00:00.000Z')
    const deputy: OfficerApprovalRow = { ...upload('d', 'user-demo-deputy', '2026-12-07T08:00:00.000Z'), kind: 'deputy' }
    expect(approvalReplacedByUpload([first, firstAccepted, again, deputy])).toEqual({ officerUserId: 'user-demo-officer', approvedAt: '2026-12-02T08:00:00.000Z' })
  })

  it('is null when the upload before was never accepted', () => {
    expect(approvalReplacedByUpload([first, upload('e', 'user-demo-other', '2026-12-03T08:00:00.000Z')])).toBeNull()
  })
})
