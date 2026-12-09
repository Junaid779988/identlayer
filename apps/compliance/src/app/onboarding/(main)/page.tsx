import { redirect } from 'next/navigation'
import { homePathFor } from '@/server/access'
import { getPageContext } from '@/server/context'
import { getCaller } from '@/server/session'
import { onboardingNextStep } from '@/server/usecases'

export const dynamic = 'force-dynamic'

/** Setup resumes where it stopped: the first step not done. Anyone but the owner goes to their own home. */
export default async function OnboardingStart() {
  const page = await getPageContext('workspace')
  if (page === null) {
    const caller = await getCaller()
    redirect(caller === null ? '/sign-in' : homePathFor(caller))
  }
  const next = await onboardingNextStep(page.ctx)
  if (next === null) redirect(homePathFor(page.user))
  redirect(`/onboarding/${next}`)
}
