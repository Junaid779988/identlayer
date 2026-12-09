/**
 * The brand in one place. Every surface renders the logo through this
 * component, so a change of logo is a change to this file only.
 */
import { Logo } from '@identlayer/ui'

export function BrandMark({ variant = 'lockup', size = 28, tone = 'brand' }: { variant?: 'lockup' | 'mark'; size?: number; tone?: 'brand' | 'ink' | 'white' }) {
  return <Logo variant={variant} size={size} tone={tone} />
}
