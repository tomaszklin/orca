import { useId } from 'react'
import { ChevronDownIcon } from 'lucide-react'
import * as SelectPrimitive from 'radix-ui/select'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import type { PluginDeclarativeProps } from '../../../../../shared/plugins/declarative/plugin-declarative-catalog'
import type { PluginDeclarativeEventArg } from '../../../../../shared/plugins/declarative/plugin-declarative-messages'
import { usePluginDeclarativeHostValue } from './plugin-declarative-host-value'
import { PluginDeclarativeBadge } from './PluginDeclarativeDisplay'
import { PluginDeclarativeIconGlyph } from './plugin-declarative-icons'
import { ChatStateGlyph } from '../../native-chat/hold/ChatStateGlyph'

/** A press on one of Orca's own controls, which may grant the panel one user gesture. */
export type PluginDeclarativePress = {
  control: 'Button' | 'IconButton' | 'ListItem' | 'Link'
  /** Which tracked element the press landed on, for the settle check. */
  gestureId: string
  /** False when the same press already opened a Link's href. */
  grants: boolean
}

/** How an event came about: a press that may grant a gesture, or a numbered value edit. */
export type PluginDeclarativeEmitOptions = { press?: PluginDeclarativePress; edit?: number }

/** Fires a guest callback. */
export type PluginDeclarativeEmit = (
  callback: string,
  args: PluginDeclarativeEventArg[],
  options?: PluginDeclarativeEmitOptions
) => void

export function sendValue(emit: PluginDeclarativeEmit) {
  return (callback: string, value: PluginDeclarativeEventArg, edit: number): void =>
    emit(callback, [value], { edit })
}

export function LabelledField({
  id,
  label,
  hidden,
  children
}: {
  id: string
  label: string
  hidden: boolean | undefined
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {hidden ? null : <Label htmlFor={id}>{label}</Label>}
      {children}
    </div>
  )
}

export function PluginDeclarativeInput({
  props,
  emit
}: {
  props: PluginDeclarativeProps<'Input'>
  emit: PluginDeclarativeEmit
}): React.JSX.Element {
  const id = useId()
  const { value, change, readOnly } = usePluginDeclarativeHostValue({
    value: props.value,
    defaultValue: props.defaultValue,
    fallback: '',
    acked: props.$edit,
    actTarget: props,
    callback: props.onChange?.$callback,
    send: sendValue(emit)
  })
  const submit = props.onSubmit?.$callback
  return (
    <LabelledField id={id} label={props.label} hidden={props.labelHidden}>
      <Input
        id={id}
        type={props.type ?? 'text'}
        value={value}
        readOnly={readOnly}
        placeholder={props.placeholder}
        maxLength={props.maxLength}
        disabled={props.disabled}
        aria-invalid={props.invalid || undefined}
        aria-label={props.labelHidden ? props.label : undefined}
        onChange={(event) => change(event.target.value)}
        onKeyDown={(event) => {
          if (submit && event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault()
            // The host owns the text, so Enter submits exactly what is on screen.
            emit(submit, [value])
          }
        }}
      />
    </LabelledField>
  )
}

export function PluginDeclarativeSwitch({
  props,
  emit
}: {
  props: PluginDeclarativeProps<'Switch'>
  emit: PluginDeclarativeEmit
}): React.JSX.Element {
  const id = useId()
  const { value, change, readOnly } = usePluginDeclarativeHostValue({
    value: props.checked,
    defaultValue: props.defaultChecked,
    fallback: false,
    acked: props.$edit,
    actTarget: props,
    callback: props.onChange?.$callback,
    send: sendValue(emit)
  })
  return (
    <div className="flex min-w-0 items-center justify-between gap-3">
      <Label htmlFor={id}>{props.label}</Label>
      <Switch
        id={id}
        checked={value}
        disabled={props.disabled || readOnly}
        onCheckedChange={change}
      />
    </div>
  )
}

export function PluginDeclarativeSelect({
  props,
  emit
}: {
  props: PluginDeclarativeProps<'Select'>
  emit: PluginDeclarativeEmit
}): React.JSX.Element {
  const id = useId()
  const { value, change, readOnly } = usePluginDeclarativeHostValue({
    value: props.value,
    defaultValue: props.defaultValue,
    fallback: '',
    acked: props.$edit,
    actTarget: props,
    callback: props.onChange?.$callback,
    send: sendValue(emit)
  })
  const items = props.options.map((option) => (
    <SelectItem key={option.value} value={option.value} disabled={option.disabled}>
      {option.state ? (
        <ChatStateGlyph state={option.state} />
      ) : option.icon ? (
        <PluginDeclarativeIconGlyph name={option.icon} />
      ) : null}
      {option.label}
    </SelectItem>
  ))
  if (props.appearance === 'badge') {
    // OrcaNext: the chosen option as a toned Badge that opens the list, e.g. a status picker.
    const chosen = props.options.find((option) => option.value === value)
    return (
      <Select value={value} onValueChange={change} disabled={props.disabled || readOnly}>
        <SelectPrimitive.Trigger asChild aria-label={props.label}>
          <button
            type="button"
            className="w-fit rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
          >
            <PluginDeclarativeBadge tone={props.tone}>
              {chosen?.state ? (
                <ChatStateGlyph state={chosen.state} />
              ) : chosen?.icon ? (
                <PluginDeclarativeIconGlyph name={chosen.icon} />
              ) : null}
              {props.iconOnly && (chosen?.state || chosen?.icon)
                ? null
                : (chosen?.label ?? props.placeholder ?? props.label)}
              <ChevronDownIcon aria-hidden className="opacity-60" />
            </PluginDeclarativeBadge>
          </button>
        </SelectPrimitive.Trigger>
        <SelectContent position="popper" align="start">
          {items}
        </SelectContent>
      </Select>
    )
  }
  return (
    <LabelledField id={id} label={props.label} hidden={props.labelHidden}>
      <Select value={value} onValueChange={change} disabled={props.disabled || readOnly}>
        <SelectTrigger
          id={id}
          size="sm"
          className="w-full"
          aria-label={props.labelHidden ? props.label : undefined}
        >
          <SelectValue placeholder={props.placeholder} />
        </SelectTrigger>
        <SelectContent>{items}</SelectContent>
      </Select>
    </LabelledField>
  )
}

/** OrcaNext: plugin SVG markup as an image, so its scripts and links never run or load. */
export function PluginDeclarativeSvg({
  svg,
  className
}: {
  svg: string
  className: string
}): React.JSX.Element {
  return (
    <img
      alt=""
      aria-hidden
      draggable={false}
      className={className}
      src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
    />
  )
}

/** OrcaNext: a Button's `menu`, opened by its press; a picked item calls `onSelect` with its value. */
export function PluginDeclarativeButtonMenu({
  props,
  emit,
  children
}: {
  props: PluginDeclarativeProps<'Button'>
  emit: PluginDeclarativeEmit
  /** The trigger, already a DropdownMenuTrigger. */
  children: React.ReactNode
}): React.JSX.Element {
  const onSelect = props.onSelect?.$callback
  return (
    <DropdownMenu>
      {children}
      <DropdownMenuContent side="top" align="start">
        {props.menu?.map((item) => (
          <DropdownMenuItem
            key={item.value}
            onSelect={onSelect ? () => emit(onSelect, [item.value]) : undefined}
          >
            {item.svg ? <PluginDeclarativeSvg svg={item.svg} className="size-3.5" /> : null}
            {item.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
