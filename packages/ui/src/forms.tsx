'use client'

import * as CheckboxPrimitive from '@radix-ui/react-checkbox'
import * as RadioPrimitive from '@radix-ui/react-radio-group'
import * as SelectPrimitive from '@radix-ui/react-select'
import * as SwitchPrimitive from '@radix-ui/react-switch'
import { Check, ChevronDown, CircleAlert, Minus } from 'lucide-react'
import { createContext, useContext, useId, type ComponentPropsWithRef, type ReactNode } from 'react'
import { cx, focusRing, hitArea, hitAreaBox } from './cx'
import { floatingSurface } from './cards'
import { ICON_SIZE } from './icons'

/* Field ----------------------------------------------------------------- */

type FieldContextValue = {
  controlId: string
  labelId: string
  hintId: string | undefined
  errorId: string | undefined
  invalid: boolean
  required: boolean
  disabled: boolean
}

const FieldContext = createContext<FieldContextValue | null>(null)

/** Wires a control inside a Field to its label, hint and error. */
export function useFieldControl(overrides?: { id?: string; 'aria-describedby'?: string }) {
  const field = useContext(FieldContext)
  const describedBy =
    [overrides?.['aria-describedby'], field?.errorId, field?.hintId].filter(Boolean).join(' ') || undefined
  return {
    id: overrides?.id ?? field?.controlId,
    labelId: field?.labelId,
    'aria-describedby': describedBy,
    'aria-invalid': field?.invalid ? (true as const) : undefined,
    invalid: field?.invalid ?? false,
    required: field?.required ?? false,
    disabled: field?.disabled ?? false,
  }
}

export type FieldProps = {
  /** Always visible. Never use a placeholder as the label. */
  label: ReactNode
  /** Why we ask or what format we expect. */
  hint?: ReactNode
  /** What went wrong and how to fix it, for example "Enter the passport number as printed, without spaces." */
  error?: ReactNode
  /** Shown after the label when the field can be left empty, for example "optional". */
  optionalLabel?: ReactNode
  required?: boolean
  disabled?: boolean
  /** Use a fieldset and legend, for groups such as radios. */
  group?: boolean
  id?: string
  className?: string
  children: ReactNode
}

export function Field({
  label,
  hint,
  error,
  optionalLabel,
  required = false,
  disabled = false,
  group = false,
  id,
  className,
  children,
}: FieldProps) {
  const auto = useId()
  const controlId = id ?? `${auto}-control`
  const labelId = `${auto}-label`
  const hasError = error !== undefined && error !== null && error !== false && error !== ''
  const hasHint = hint !== undefined && hint !== null && hint !== ''
  const value: FieldContextValue = {
    controlId,
    labelId,
    hintId: hasHint ? `${auto}-hint` : undefined,
    errorId: hasError ? `${auto}-error` : undefined,
    invalid: hasError,
    required,
    disabled,
  }

  const labelText = (
    <>
      {label}
      {optionalLabel !== undefined ? <span className="ms-2 font-normal text-ink-2">{optionalLabel}</span> : null}
    </>
  )
  const labelClass = cx('text-label', disabled ? 'text-ink-3' : 'text-ink')

  const body = (
    <>
      {hasHint ? (
        <p id={value.hintId} className="text-label font-normal text-ink-2">
          {hint}
        </p>
      ) : null}
      <div className="mt-1">{children}</div>
      {hasError ? (
        <p id={value.errorId} className="mt-1 flex items-start gap-2 text-label text-declined-700">
          <CircleAlert aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </>
  )

  return (
    <FieldContext.Provider value={value}>
      {group ? (
        <fieldset
          className={cx('flex min-w-0 flex-col gap-1', className)}
          aria-describedby={[value.errorId, value.hintId].filter(Boolean).join(' ') || undefined}
          disabled={disabled}
        >
          <legend id={labelId} className={cx(labelClass, 'mb-1 p-0')}>
            {labelText}
          </legend>
          {body}
        </fieldset>
      ) : (
        <div className={cx('flex min-w-0 flex-col gap-1', className)}>
          <label id={labelId} htmlFor={controlId} className={labelClass}>
            {labelText}
          </label>
          {body}
        </div>
      )}
    </FieldContext.Provider>
  )
}

/* Text controls --------------------------------------------------------- */

const controlBase = cx(
  'w-full rounded-control border bg-canvas px-3 text-body text-ink transition-colors duration-150',
  'placeholder:text-ink-3 hover:border-ink-3',
  'disabled:cursor-not-allowed disabled:border-line disabled:bg-mist disabled:text-ink-3',
  focusRing,
)

/* Only real text controls: a select trigger is a button, and every button matches :read-only. */
const readOnlyLook = 'read-only:bg-mist'

const controlEdge = (invalid: boolean) => (invalid ? 'border-declined-500 hover:border-declined-700' : 'border-line')

export type InputProps = ComponentPropsWithRef<'input'> & {
  /** Use the mono face, for ids, references and amounts. */
  mono?: boolean
  invalid?: boolean
}

export function Input({ mono, invalid, className, id, disabled, required, ...rest }: InputProps) {
  const field = useFieldControl({ id, 'aria-describedby': rest['aria-describedby'] })
  const isInvalid = invalid ?? field.invalid
  return (
    <input
      {...rest}
      id={field.id}
      aria-describedby={field['aria-describedby']}
      aria-invalid={isInvalid || undefined}
      disabled={disabled ?? field.disabled}
      required={required ?? field.required}
      className={cx(controlBase, readOnlyLook, controlEdge(isInvalid), 'h-11', mono && 'font-mono', className)}
    />
  )
}

export type TextareaProps = ComponentPropsWithRef<'textarea'> & { invalid?: boolean }

export function Textarea({ invalid, className, id, disabled, required, rows = 4, ...rest }: TextareaProps) {
  const field = useFieldControl({ id, 'aria-describedby': rest['aria-describedby'] })
  const isInvalid = invalid ?? field.invalid
  return (
    <textarea
      {...rest}
      rows={rows}
      id={field.id}
      aria-describedby={field['aria-describedby']}
      aria-invalid={isInvalid || undefined}
      disabled={disabled ?? field.disabled}
      required={required ?? field.required}
      className={cx(controlBase, readOnlyLook, controlEdge(isInvalid), 'min-h-24 resize-y py-3', className)}
    />
  )
}

/* Select ---------------------------------------------------------------- */

export type SelectOption = { value: string; label: ReactNode; textValue?: string; disabled?: boolean }

export type SelectProps = {
  options: readonly SelectOption[]
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  placeholder?: ReactNode
  name?: string
  disabled?: boolean
  required?: boolean
  invalid?: boolean
  id?: string
  /** Only needed outside a Field. Inside one, the visible label is used. */
  'aria-label'?: string
  className?: string
}

export function Select({
  options,
  placeholder,
  invalid,
  disabled,
  required,
  id,
  className,
  'aria-label': ariaLabel,
  ...root
}: SelectProps) {
  const field = useFieldControl({ id })
  const isInvalid = invalid ?? field.invalid
  return (
    <SelectPrimitive.Root {...root} disabled={disabled ?? field.disabled} required={required ?? field.required}>
      <SelectPrimitive.Trigger
        id={field.id}
        aria-label={ariaLabel}
        aria-describedby={field['aria-describedby']}
        aria-invalid={isInvalid || undefined}
        className={cx(
          controlBase,
          controlEdge(isInvalid),
          'flex h-11 items-center justify-between gap-2 text-start data-[placeholder]:text-ink-3',
          'data-[disabled]:cursor-not-allowed data-[disabled]:bg-mist data-[disabled]:text-ink-3',
          className,
        )}
      >
        <span className="min-w-0 truncate">
          <SelectPrimitive.Value placeholder={placeholder} />
        </span>
        <SelectPrimitive.Icon asChild>
          <ChevronDown aria-hidden size={20} strokeWidth={1.75} className="shrink-0 text-ink-2" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={4}
          className={cx(
            floatingSurface,
            'z-50 max-h-[var(--radix-select-content-available-height)] min-w-[var(--radix-select-trigger-width)] overflow-hidden',
          )}
        >
          <SelectPrimitive.Viewport className="p-3">
            {options.map((option) => (
              <SelectPrimitive.Item
                key={option.value}
                value={option.value}
                disabled={option.disabled}
                textValue={option.textValue}
                className={cx(
                  'flex min-h-10 cursor-default items-center justify-between gap-3 rounded-control px-3 text-label text-ink outline-none select-none',
                  'data-[highlighted]:bg-cobalt-50 data-[highlighted]:text-cobalt-700',
                  'data-[disabled]:text-ink-3',
                )}
              >
                <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                <SelectPrimitive.ItemIndicator>
                  <Check aria-hidden size={20} strokeWidth={1.75} />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  )
}

/* Choice controls ------------------------------------------------------- */

const choiceRow = 'flex min-h-6 items-start gap-3 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:items-center'
const choiceLabel = 'text-body text-ink select-none'
const choiceHint = 'block text-label font-normal text-ink-2'
const boxBase = cx(
  'mt-[3px] inline-flex size-5 shrink-0 items-center justify-center border border-ink-3 bg-canvas text-white transition-colors duration-150',
  'hover:border-ink-2 data-[state=checked]:border-cobalt-600',
  'disabled:cursor-not-allowed disabled:border-line disabled:bg-mist disabled:data-[state=checked]:border-ink-3',
  'aria-invalid:border-declined-500 [@media(pointer:coarse)]:mt-0',
  hitAreaBox,
  focusRing,
)

export type CheckboxProps = Omit<ComponentPropsWithRef<typeof CheckboxPrimitive.Root>, 'children'> & {
  label: ReactNode
  hint?: ReactNode
  invalid?: boolean
}

export function Checkbox({ label, hint, invalid, id, className, disabled, ...rest }: CheckboxProps) {
  const auto = useId()
  const controlId = id ?? auto
  const hintId = hint !== undefined ? `${controlId}-hint` : undefined
  return (
    <div className={cx(choiceRow, className)}>
      <CheckboxPrimitive.Root
        {...rest}
        id={controlId}
        disabled={disabled}
        aria-describedby={hintId}
        aria-invalid={invalid || undefined}
        className={cx(
          boxBase,
          'rounded-[6px] data-[state=checked]:bg-cobalt-600 data-[state=indeterminate]:border-cobalt-600 data-[state=indeterminate]:bg-cobalt-600',
          'disabled:data-[state=checked]:bg-ink-3',
        )}
      >
        <CheckboxPrimitive.Indicator>
          {rest.checked === 'indeterminate' ? (
            <Minus aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} />
          ) : (
            <Check aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} />
          )}
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
      <label htmlFor={controlId} className={cx(choiceLabel, disabled && 'text-ink-3')}>
        {label}
        {hint !== undefined ? (
          <span id={hintId} className={choiceHint}>
            {hint}
          </span>
        ) : null}
      </label>
    </div>
  )
}

export type RadioOption = { value: string; label: ReactNode; hint?: ReactNode; disabled?: boolean }

export type RadioGroupProps = Omit<ComponentPropsWithRef<typeof RadioPrimitive.Root>, 'children'> & {
  options: readonly RadioOption[]
  invalid?: boolean
}

/** Place inside a Field with the group prop so the set has a visible legend. */
export function RadioGroup({ options, invalid, className, ...rest }: RadioGroupProps) {
  const field = useFieldControl()
  const auto = useId()
  const isInvalid = invalid ?? field.invalid
  return (
    <RadioPrimitive.Root
      aria-labelledby={rest['aria-label'] ? undefined : field.labelId}
      aria-describedby={field['aria-describedby']}
      aria-invalid={isInvalid || undefined}
      required={field.required || undefined}
      {...rest}
      className={cx('flex flex-col gap-3 data-[orientation=horizontal]:flex-row data-[orientation=horizontal]:gap-6', className)}
    >
      {options.map((option, index) => {
        const optionId = `${auto}-${index}`
        const hintId = option.hint !== undefined ? `${optionId}-hint` : undefined
        const disabled = option.disabled ?? rest.disabled
        return (
          <div key={option.value} className={choiceRow}>
            <RadioPrimitive.Item
              id={optionId}
              value={option.value}
              disabled={option.disabled}
              aria-describedby={hintId}
              aria-invalid={isInvalid || undefined}
              className={cx(boxBase, 'group rounded-full')}
            >
              <RadioPrimitive.Indicator className="block size-2 rounded-full bg-cobalt-600 group-disabled:bg-ink-3" />
            </RadioPrimitive.Item>
            <label htmlFor={optionId} className={cx(choiceLabel, disabled && 'text-ink-3')}>
              {option.label}
              {option.hint !== undefined ? (
                <span id={hintId} className={choiceHint}>
                  {option.hint}
                </span>
              ) : null}
            </label>
          </div>
        )
      })}
    </RadioPrimitive.Root>
  )
}

export type SwitchProps = Omit<ComponentPropsWithRef<typeof SwitchPrimitive.Root>, 'children'> & {
  label: ReactNode
  hint?: ReactNode
  /** Put the label before the switch, as in a page header toggle. */
  labelFirst?: boolean
}

export function Switch({ label, hint, labelFirst, id, className, disabled, ...rest }: SwitchProps) {
  const auto = useId()
  const controlId = id ?? auto
  const hintId = hint !== undefined ? `${controlId}-hint` : undefined
  const control = (
    <SwitchPrimitive.Root
      {...rest}
      id={controlId}
      disabled={disabled}
      aria-describedby={hintId}
      className={cx(
        'inline-flex h-6 w-10 shrink-0 items-center rounded-full bg-ink-3 p-[2px] transition-colors duration-150',
        'data-[state=checked]:bg-cobalt-600 disabled:cursor-not-allowed disabled:bg-line',
        hitArea,
        focusRing,
      )}
    >
      <SwitchPrimitive.Thumb className="block size-5 rounded-full bg-canvas transition-[margin] duration-150 data-[state=checked]:ms-4" />
    </SwitchPrimitive.Root>
  )
  const text = (
    <label htmlFor={controlId} className={cx(labelFirst ? 'text-label text-ink-2 select-none' : choiceLabel, disabled && 'text-ink-3')}>
      {label}
      {hint !== undefined ? (
        <span id={hintId} className={choiceHint}>
          {hint}
        </span>
      ) : null}
    </label>
  )
  return (
    <div className={cx('flex items-center gap-3 [@media(pointer:coarse)]:min-h-11', className)}>
      {labelFirst ? text : control}
      {labelFirst ? control : text}
    </div>
  )
}
