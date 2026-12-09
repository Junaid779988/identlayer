/** The Store contract against the local store (packages/core). */
import { createLocalStore } from '@identlayer/core'
import { describeStoreContract } from './contract'

describeStoreContract('local store', {
  clock: 'store',
  async open(now) {
    const store = await createLocalStore({ now })
    return { store, addUsers: async () => undefined, close: async () => undefined }
  },
})
