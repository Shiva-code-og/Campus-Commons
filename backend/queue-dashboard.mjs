import express from 'express'
import { createBullBoard } from '@bull-board/api'
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter'
import { ExpressAdapter } from '@bull-board/express'

export const dashboardPath = '/operations/queues'

export function queueDashboard(queue) {
  const serverAdapter = new ExpressAdapter()
  serverAdapter.setBasePath(dashboardPath)
  const adapter = new BullMQAdapter(queue, { readOnlyMode: true })
  for (const field of ['data', 'returnValue', 'failedReason', 'stacktrace']) {
    adapter.setFormatter(field, () => undefined)
  }
  createBullBoard({ queues: [adapter], serverAdapter, options: { uiConfig: { boardTitle: 'Campus Commons Jobs' } } })
  const router = express()
  router.disable('x-powered-by')
  router.use(dashboardPath, serverAdapter.getRouter())
  return router
}
