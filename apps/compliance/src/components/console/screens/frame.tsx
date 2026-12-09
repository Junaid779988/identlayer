import { BackLink } from '@/components/console/parts'
import { backTo, type ConsoleList, type ConsoleScope } from '@/components/console/scope'

/**
 * The top of a record screen: the scope's banner (the desk's client banner,
 * nothing on the console), then the way back to the list. On a surface
 * without that list the way back goes to the console's home.
 */
export function ScreenTop({ scope, list, label }: { scope: ConsoleScope; list: ConsoleList; label: string }) {
  const back = backTo(scope, list, label)
  return (
    <>
      {scope.banner}
      <BackLink href={back.href}>{back.label}</BackLink>
    </>
  )
}
