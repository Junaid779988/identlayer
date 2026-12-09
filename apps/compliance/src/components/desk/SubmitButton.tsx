'use client'

import { Button, type ButtonProps } from '@identlayer/ui'
import { useFormStatus } from 'react-dom'

/**
 * The submit button of a plain desk form (open a client, back to the desk).
 * The form works without script; with it, the button shows that it is busy
 * and cannot be pressed twice. Words come from the server as props.
 */
export function SubmitButton({ children, pendingLabel, ...rest }: Omit<ButtonProps, 'type' | 'loading' | 'loadingLabel'> & { pendingLabel: string }) {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" loading={pending} loadingLabel={pendingLabel} {...rest}>
      {children}
    </Button>
  )
}
