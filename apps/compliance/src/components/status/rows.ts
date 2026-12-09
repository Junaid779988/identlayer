/**
 * The rows of /status, as plain data. The data store row names the store the
 * app really runs on (`IDENTLAYER_DATA_MODE`): the local demo store, or the
 * Supabase database (the Postgres store, docs/SUPABASE.md), also when it
 * cannot be read.
 */
import { plural } from '@/i18n/format'

type SystemStatus = { mode: 'local' | 'supabase'; identitySimulated: boolean; emailOutbox: boolean }
type Health = { organisations: number; eventChainsOk: boolean } | null
type StatusKey = 'dataStoreLocal' | 'dataStoreSupabase' | 'dataStoreLocalDown' | 'dataStoreSupabaseDown' | 'eventChainsOk' | 'eventChainsBroken' | 'identitySimulated' | 'identityLive' | 'emailOutbox' | 'emailLive'
/* The system translator, narrowed to what these rows read. */
type T = (key: `status.${StatusKey}`, values?: Record<string, string | number>) => string

export interface StatusRow {
  id: 'dataStore' | 'eventChains' | 'identity' | 'email'
  ok: boolean
  detail: string
}

const STORE_KEY = { local: 'status.dataStoreLocal', supabase: 'status.dataStoreSupabase' } as const
const STORE_DOWN_KEY = { local: 'status.dataStoreLocalDown', supabase: 'status.dataStoreSupabaseDown' } as const

export function statusRows(t: T, health: Health, status: SystemStatus): StatusRow[] {
  return [
    { id: 'dataStore', ok: health !== null, detail: health === null ? t(STORE_DOWN_KEY[status.mode]) : t(STORE_KEY[status.mode], plural(health.organisations)) },
    { id: 'eventChains', ok: health?.eventChainsOk === true, detail: health?.eventChainsOk === true ? t('status.eventChainsOk') : t('status.eventChainsBroken') },
    { id: 'identity', ok: true, detail: status.identitySimulated ? t('status.identitySimulated') : t('status.identityLive') },
    { id: 'email', ok: true, detail: status.emailOutbox ? t('status.emailOutbox') : t('status.emailLive') },
  ]
}
