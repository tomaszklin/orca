import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { PLUGIN_PANEL_ICONS } from '../contributions/plugin-panel-contribution'
import { PLUGIN_DECLARATIVE_LIMITS as LIMITS } from './plugin-declarative-limits'
import {
  align,
  callback,
  component,
  editAck,
  flag,
  gap,
  icon,
  label,
  requiredLabel,
  rgbColor,
  size,
  svgMarkup,
  text,
  tone,
  variant
} from './plugin-declarative-prop-schemas'
import type { PLUGIN_DECLARATIVE_TONES } from './plugin-declarative-prop-schemas'
import { PLUGIN_DECLARATIVE_FORM_CATALOG } from './plugin-declarative-form-props'
import { PLUGIN_DECLARATIVE_LAYOUT_CATALOG } from './plugin-declarative-layout-props'
import { PLUGIN_DECLARATIVE_DATA_CATALOG } from './plugin-declarative-data-props'
import { PLUGIN_DECLARATIVE_CONTENT_CATALOG } from './plugin-declarative-content-props'
import { PLUGIN_DECLARATIVE_BOX_CATALOG } from './plugin-declarative-box-props'

export {
  PLUGIN_DECLARATIVE_CALLBACK_ID,
  PLUGIN_DECLARATIVE_TONES,
  pluginDeclarativeCallbackSchema,
  type PluginDeclarativeCallback,
  type PluginDeclarativeChildPolicy
} from './plugin-declarative-prop-schemas'

/** One icon vocabulary with the manifest's panel icons; unknown names draw a fallback glyph. */
export const PLUGIN_DECLARATIVE_ICONS = PLUGIN_PANEL_ICONS
export type PluginDeclarativeIconName = (typeof PLUGIN_DECLARATIVE_ICONS)[number]
export const PLUGIN_DECLARATIVE_ICON_SET: ReadonlySet<string> = new Set(PLUGIN_DECLARATIVE_ICONS)

const stackProps = lazyZodSchema(() => z.strictObject({ gap, align, onReorder: callback }))
const rowProps = lazyZodSchema(() =>
  z.strictObject({
    gap,
    align,
    justify: z.enum(['start', 'center', 'end', 'between']).optional(),
    wrap: flag
  })
)
const textProps = lazyZodSchema(() =>
  z
    .object({
      dotColor: rgbColor,
      tone,
      muted: flag,
      size,
      weight: z.enum(['regular', 'medium', 'semibold']).optional(),
      truncate: flag
    })
    .strict()
)
const headingProps = lazyZodSchema(() =>
  z.object({ level: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional() }).strict()
)
const buttonProps = lazyZodSchema(() =>
  z
    .object({
      variant,
      tone,
      size,
      icon: icon.optional(),
      tooltip: label.optional(),
      disabled: flag,
      onPress: callback,
      // OrcaNext: an SVG in place of `icon`, dim text, and a menu the press opens instead of onPress.
      svg: svgMarkup.optional(),
      muted: flag,
      menu: z
        .array(
          z
            .object({ value: requiredLabel, label: requiredLabel, svg: svgMarkup.optional() })
            .strict()
        )
        .max(LIMITS.maxSelectOptions)
        .optional(),
      onSelect: callback
    })
    .strict()
)
const iconButtonProps = lazyZodSchema(() =>
  z
    .object({
      icon,
      label: requiredLabel,
      tooltip: label.optional(),
      variant,
      tone,
      size,
      disabled: flag,
      onPress: callback
    })
    .strict()
)
const badgeProps = lazyZodSchema(() =>
  z.object({ tone, labelStyle: z.enum(['neutral', 'violet']).optional() }).strict()
)
const cardProps = lazyZodSchema(() =>
  z.object({ title: label.optional(), description: label.optional() }).strict()
)
const listProps = lazyZodSchema(() => z.object({ label: label.optional() }).strict())
const listItemProps = lazyZodSchema(() =>
  z.strictObject({
    accentBar: flag,
    barColor: rgbColor,
    badge: label.optional(),
    labelStyle: z.enum(['neutral', 'violet']).optional(),
    onBadgePress: callback,
    emphasized: flag,
    title: label.optional(),
    description: label.optional(),
    icon: icon.optional(),
    current: flag,
    disabled: flag,
    onPress: callback
  })
)
const inputProps = lazyZodSchema(() =>
  z
    .object({
      label: requiredLabel,
      labelHidden: flag,
      value: text.optional(),
      defaultValue: text.optional(),
      placeholder: label.optional(),
      type: z.enum(['text', 'search', 'password']).optional(),
      maxLength: z.number().int().positive().max(LIMITS.maxTextLength).optional(),
      invalid: flag,
      disabled: flag,
      onChange: callback,
      onSubmit: callback,
      ...editAck
    })
    .strict()
)
const switchProps = lazyZodSchema(() =>
  z
    .object({
      label: requiredLabel,
      checked: flag,
      defaultChecked: flag,
      disabled: flag,
      onChange: callback,
      ...editAck
    })
    .strict()
)
/** OrcaNext: the chat states a Select option can draw with Orca's own glyphs. */
export const PLUGIN_SELECT_OPTION_STATES = [
  'working',
  'waiting',
  'ready',
  'hold',
  'closed',
  'dropped'
] as const
export type PluginSelectOptionState = (typeof PLUGIN_SELECT_OPTION_STATES)[number]

const selectProps = lazyZodSchema(() =>
  z
    .object({
      label: requiredLabel,
      labelHidden: flag,
      value: label.optional(),
      defaultValue: label.optional(),
      placeholder: label.optional(),
      options: z
        .array(
          z
            .object({
              value: requiredLabel,
              label: requiredLabel,
              disabled: flag,
              // OrcaNext: shown before the label, in the list and in a badge trigger.
              icon: icon.optional(),
              // OrcaNext: Orca's own glyph for this chat state, in place of `icon`.
              state: z.enum(PLUGIN_SELECT_OPTION_STATES).optional()
            })
            .strict()
        )
        .max(LIMITS.maxSelectOptions),
      disabled: flag,
      onChange: callback,
      // OrcaNext: `badge` draws the trigger as a toned Badge, e.g. a status that opens its choices.
      appearance: z.enum(['field', 'badge']).optional(),
      tone,
      // OrcaNext: a badge trigger shows only the chosen option's glyph (its label stays its name).
      iconOnly: flag,
      ...editAck
    })
    .strict()
)
const separatorProps = lazyZodSchema(() =>
  z.object({ orientation: z.enum(['horizontal', 'vertical']).optional() }).strict()
)
const progressProps = lazyZodSchema(() =>
  z
    .object({
      label: requiredLabel,
      labelHidden: flag,
      value: z.number().min(0).max(100).optional()
    })
    .strict()
)
const spinnerProps = lazyZodSchema(() =>
  z.object({ label: requiredLabel, labelHidden: flag }).strict()
)
const emptyStateProps = lazyZodSchema(() =>
  z.object({ title: requiredLabel, description: label.optional(), icon: icon.optional() }).strict()
)
const linkProps = lazyZodSchema(() =>
  z
    .object({
      // Why no `javascript:`/`file:`: the host opens it as a web or mail link, never as script
      // or a local file.
      href: z
        .string()
        .max(2048)
        .regex(/^(https?:\/\/|mailto:)/i)
        .optional(),
      onPress: callback
    })
    .strict()
)
const codeProps = lazyZodSchema(() => z.object({ block: flag }).strict())

export const PLUGIN_DECLARATIVE_CATALOG = {
  Stack: component(stackProps, 'any'),
  Row: component(rowProps, 'any'),
  Text: component(textProps, 'inline'),
  Heading: component(headingProps, 'inline'),
  Button: component(buttonProps, 'text'),
  IconButton: component(iconButtonProps, 'none'),
  Badge: component(badgeProps, 'text'),
  Card: component(cardProps, 'any'),
  List: component(listProps, 'items'),
  ListItem: component(listItemProps, 'any'),
  Input: component(inputProps, 'none'),
  Switch: component(switchProps, 'none'),
  Select: component(selectProps, 'none'),
  Separator: component(separatorProps, 'none'),
  Progress: component(progressProps, 'none'),
  Spinner: component(spinnerProps, 'none'),
  EmptyState: component(emptyStateProps, 'any'),
  Link: component(linkProps, 'text'),
  Code: component(codeProps, 'text'),
  ...PLUGIN_DECLARATIVE_FORM_CATALOG,
  ...PLUGIN_DECLARATIVE_LAYOUT_CATALOG,
  ...PLUGIN_DECLARATIVE_DATA_CATALOG,
  ...PLUGIN_DECLARATIVE_CONTENT_CATALOG,
  ...PLUGIN_DECLARATIVE_BOX_CATALOG
} as const

export type PluginDeclarativeComponentName = keyof typeof PLUGIN_DECLARATIVE_CATALOG

export function isPluginDeclarativeComponentName(
  name: unknown
): name is PluginDeclarativeComponentName {
  return typeof name === 'string' && Object.hasOwn(PLUGIN_DECLARATIVE_CATALOG, name)
}

export const PLUGIN_DECLARATIVE_COMPONENT_NAMES: readonly PluginDeclarativeComponentName[] =
  Object.keys(PLUGIN_DECLARATIVE_CATALOG).filter(isPluginDeclarativeComponentName)
export const PLUGIN_DECLARATIVE_INLINE_COMPONENTS: ReadonlySet<string> =
  new Set<PluginDeclarativeComponentName>(['Text', 'Link', 'Code', 'Badge', 'RelativeTime'])
/** Controls a pressable ListItem may not contain: one row, one press target. */
export const PLUGIN_DECLARATIVE_INTERACTIVE_COMPONENTS: ReadonlySet<string> =
  new Set<PluginDeclarativeComponentName>([
    'Button',
    'IconButton',
    'Input',
    'Switch',
    'Select',
    'Link',
    'ListItem',
    'Textarea',
    'Checkbox',
    'RadioGroup',
    'Slider',
    'Tabs',
    'Collapsible',
    'Table',
    'Tree',
    'Markdown'
  ])
/** Components that hold only one child type, and that child's only parent. */
export const PLUGIN_DECLARATIVE_SLOT_CHILDREN = { items: 'ListItem', tabs: 'Tab' } as const

export type PluginDeclarativeProps<T extends PluginDeclarativeComponentName> = z.infer<
  (typeof PLUGIN_DECLARATIVE_CATALOG)[T]['props']
>
export type PluginDeclarativeTone = (typeof PLUGIN_DECLARATIVE_TONES)[number]

/** A component this Orca does not know (a newer catalog, or a typo): drawn as a neutral placeholder. */
export type PluginDeclarativeUnsupportedNode = {
  type: 'Unsupported'
  key?: string
  props: { name: string }
  children: []
}

export type PluginDeclarativeNode =
  | {
      [T in PluginDeclarativeComponentName]: {
        type: T
        key?: string
        props: PluginDeclarativeProps<T>
        children: PluginDeclarativeChild[]
      }
    }[PluginDeclarativeComponentName]
  | PluginDeclarativeUnsupportedNode
/** Numbers are normalized to strings during validation. */
export type PluginDeclarativeChild = PluginDeclarativeNode | string
