import { useState, type ReactNode } from 'react'
import { useRouter } from '@tanstack/react-router'
import { IMAGE_URL } from '~/components/image-url-editor'
import { groupBoxClass } from '~/components/product-form'
import { FeatureIcon } from '~/components/product-portfolio'
import { RichTextEditor } from '~/components/rich-text-editor'
import { Alert } from '~/components/ui/alert'
import { Button } from '~/components/ui/button'
import { Card, CardHeader, CardTitle } from '~/components/ui/card'
import { Field, FieldDescription, FieldLabel } from '~/components/ui/field'
import { Input } from '~/components/ui/input'
import { NativeSelect } from '~/components/ui/native-select'
import { Textarea } from '~/components/ui/textarea'
import type { ProductContentLocale } from '~/db/schema'
import { assert } from '~/lib/assert'
import {
  setProductPortfolio,
  type AdminPortfolioData,
  type AdminTabKind,
} from '~/lib/server/admin/admin'

/** Mirrors the server's per-section cap on portfolio lists. */
const PORTFOLIO_LIST_MAX = 12
const ICON_SVG_MAX = 20_000
const HTTP_URL = /^https?:\/\/\S+$/i

const TABS: ReadonlyArray<{ kind: AdminTabKind; label: string }> = [
  { kind: 'details', label: 'Дэлгэрэнгүй' },
  { kind: 'how_to_use', label: 'Хэрэглэх заавар' },
  { kind: 'ingredients', label: 'Найрлага' },
  { kind: 'description', label: 'Брэндийн тайлбар' },
]

interface WithId {
  id: string
}

type ExplainerItem = WithId & AdminPortfolioData['explainers'][number]
type FeatureItem = WithId & AdminPortfolioData['features'][number]
type StyleItem = WithId & AdminPortfolioData['styles'][number]
type ComparisonItem = WithId & AdminPortfolioData['comparisons'][number]

/**
 * Ids for the rows that came from the server. They must be the same on the
 * server render and in the browser: field names are built from them, and
 * React keeps the server's attributes on hydration, so a random id here
 * would leave the inputs named after ids the state no longer holds. Rows
 * added later exist only in the browser and take a random id.
 */
function withIds<T>(prefix: string, items: ReadonlyArray<T>): Array<T & WithId> {
  return items.map((item, index) => ({ ...item, id: `${prefix}-${index}` }))
}

function moveItem<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta
  if (target < 0 || target >= list.length) return list
  const next = [...list]
  const [moved] = next.splice(index, 1)
  if (moved === undefined) return list
  next.splice(target, 0, moved)
  return next
}

function readLocale(form: FormData, name: string): ProductContentLocale {
  const value = String(form.get(name) ?? 'en')
  assert(value === 'en' || value === 'mn', `unknown locale: ${value}`)
  return value
}

function readTrimmed(form: FormData, name: string): string {
  return String(form.get(name) ?? '').trim()
}

function readFeatureItem(form: FormData, id: string) {
  const iconSvg = readTrimmed(form, `feature.${id}.iconSvg`)
  if (iconSvg !== '' && !iconSvg.startsWith('<svg')) {
    throw new Error('Онцлогийн Icon SVG нь <svg -ээр эхлэх ёстой')
  }
  if (iconSvg.length > ICON_SVG_MAX) {
    throw new Error(`Icon SVG хамгийн ихдээ ${ICON_SVG_MAX} тэмдэгт байж болно`)
  }
  return {
    locale: readLocale(form, `feature.${id}.locale`),
    title: readTrimmed(form, `feature.${id}.title`) || undefined,
    bodyHtml: String(form.get(`feature.${id}.bodyHtml`) ?? ''),
    iconSvg: iconSvg || undefined,
  }
}

function readStyleItem(form: FormData, id: string) {
  const imageUrl = readTrimmed(form, `style.${id}.imageUrl`)
  if (imageUrl !== '' && !IMAGE_URL.test(imageUrl)) {
    throw new Error('Засалтын зургийн хаяг http://, https:// эсвэл / -ээр эхлэх ёстой')
  }
  const linkUrl = readTrimmed(form, `style.${id}.linkUrl`)
  if (linkUrl !== '' && !HTTP_URL.test(linkUrl)) {
    throw new Error('Зааврын холбоос http:// эсвэл https:// -ээр эхлэх ёстой')
  }
  return {
    locale: readLocale(form, `style.${id}.locale`),
    title: readTrimmed(form, `style.${id}.title`) || undefined,
    bodyHtml: String(form.get(`style.${id}.bodyHtml`) ?? ''),
    imageUrl: imageUrl || undefined,
    linkUrl: linkUrl || undefined,
  }
}

function readComparisonItem(form: FormData, id: string) {
  const beforeUrl = readTrimmed(form, `comparison.${id}.beforeUrl`)
  const afterUrl = readTrimmed(form, `comparison.${id}.afterUrl`)
  if (!IMAGE_URL.test(beforeUrl) || !IMAGE_URL.test(afterUrl)) {
    throw new Error('Өмнө ба дараа зургийн хаяг http://, https:// эсвэл / -ээр эхлэх ёстой')
  }
  return {
    beforeUrl,
    afterUrl,
    alt: readTrimmed(form, `comparison.${id}.alt`) || undefined,
  }
}

function readPortfolioForm(
  form: FormData,
  lists: {
    explainers: ExplainerItem[]
    features: FeatureItem[]
    styles: StyleItem[]
    comparisons: ComparisonItem[]
  },
) {
  return {
    tabs: TABS.map(({ kind }) => ({
      kind,
      locale: readLocale(form, `tab.${kind}.locale`),
      bodyHtml: String(form.get(`tab.${kind}.bodyHtml`) ?? ''),
    })),
    explainers: lists.explainers.map((item) => ({
      locale: readLocale(form, `explainer.${item.id}.locale`),
      title: readTrimmed(form, `explainer.${item.id}.title`) || undefined,
      bodyHtml: String(form.get(`explainer.${item.id}.bodyHtml`) ?? ''),
    })),
    features: lists.features.map((item) => readFeatureItem(form, item.id)),
    styles: lists.styles.map((item) => readStyleItem(form, item.id)),
    comparisons: lists.comparisons.map((item) => readComparisonItem(form, item.id)),
  }
}

/**
 * Edits all brand/portfolio sections for one product (tabs, explainers,
 * features, styles, before/after comparisons) in a single form and atomic save.
 *
 * RichTextEditor is uncontrolled (contentEditable with a hidden input), so
 * list items hold stable ids in React state and every field value is read from
 * FormData on submit.
 */
export function AdminPortfolioEditor({
  slug,
  initial,
}: {
  slug: string
  initial: AdminPortfolioData
}) {
  const router = useRouter()
  const [explainers, setExplainers] = useState<ExplainerItem[]>(() => withIds('explainers', initial.explainers))
  const [features, setFeatures] = useState<FeatureItem[]>(() => withIds('features', initial.features))
  const [styles, setStyles] = useState<StyleItem[]>(() => withIds('styles', initial.styles))
  const [comparisons, setComparisons] = useState<ComparisonItem[]>(() => withIds('comparisons', initial.comparisons))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(form: HTMLFormElement) {
    setError(null)
    let payload: ReturnType<typeof readPortfolioForm>
    try {
      payload = readPortfolioForm(new FormData(form), {
        explainers,
        features,
        styles,
        comparisons,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Мэдээлэл буруу байна')
      return
    }

    setBusy(true)
    try {
      await setProductPortfolio({ data: { slug, ...payload } })
      await router.invalidate()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Хадгалахад алдаа гарлаа')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="mb-4 p-(--gutter)">
      <CardHeader flush>
        <CardTitle className="text-3xl">Брэндийн агуулга</CardTitle>
      </CardHeader>

      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (busy) return
          void save(event.currentTarget)
        }}
      >
        <TabsSection initialTabs={initial.tabs} />

        <ExplainersSection items={explainers} onChange={setExplainers} />

        <FeaturesSection items={features} onChange={setFeatures} />

        <StylesSection items={styles} onChange={setStyles} />

        <ComparisonsSection items={comparisons} onChange={setComparisons} />

        {error && <Alert className="mb-3">{error}</Alert>}

        <Button type="submit" disabled={busy}>
          {busy ? 'Хадгалж байна…' : 'Агуулга хадгалах'}
        </Button>
      </form>
    </Card>
  )
}

function LocaleSelect({ name, defaultValue }: { name: string; defaultValue: ProductContentLocale }) {
  return (
    <NativeSelect name={name} defaultValue={defaultValue} className="w-24 flex-none" aria-label="Хэл">
      <option value="en">EN</option>
      <option value="mn">MN</option>
    </NativeSelect>
  )
}

function ListItemShell({
  title,
  index,
  total,
  onMoveUp,
  onMoveDown,
  onRemove,
  children,
}: {
  title: string
  index: number
  total: number
  onMoveUp: () => void
  onMoveDown: () => void
  onRemove: () => void
  children: ReactNode
}) {
  return (
    <div className={groupBoxClass}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">{title} #{index + 1}</span>
        <div className="flex items-center gap-1">
          <Button type="button" size="sm" variant="outline" disabled={index === 0} aria-label="Дээш зөөх" onClick={onMoveUp}>
            ↑
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={index === total - 1} aria-label="Доош зөөх" onClick={onMoveDown}>
            ↓
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={onRemove}>
            Хасах
          </Button>
        </div>
      </div>
      {children}
    </div>
  )
}

function ImagePreviewField({
  label,
  name,
  initialValue,
  placeholder,
  required,
}: {
  label: string
  name: string
  initialValue: string
  placeholder: string
  required?: boolean
}) {
  const [url, setUrl] = useState(initialValue)
  const trimmed = url.trim()

  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <div className="flex items-center gap-3">
        {IMAGE_URL.test(trimmed) && (
          <img src={trimmed} alt="" className="size-12 flex-none rounded-md bg-surface object-cover" />
        )}
        <Input
          name={name}
          className="flex-1"
          value={url}
          required={required}
          placeholder={placeholder}
          onChange={(e) => setUrl(e.target.value)}
        />
      </div>
    </Field>
  )
}

function IconSvgField({ name, initialValue }: { name: string; initialValue: string }) {
  const [svg, setSvg] = useState(initialValue)
  const trimmed = svg.trim()
  const validPreview = trimmed.startsWith('<svg')

  return (
    <Field>
      <FieldLabel>Icon SVG (заавал биш)</FieldLabel>
      <div className="flex items-start gap-3">
        {validPreview && (
          <div className="grid size-14 flex-none place-items-center rounded-md border border-border bg-background p-1">
            <FeatureIcon svg={trimmed} className="mb-0 size-10" />
          </div>
        )}
        <Textarea
          name={name}
          rows={3}
          maxLength={ICON_SVG_MAX}
          className="flex-1 font-mono text-xs"
          value={svg}
          placeholder="<svg viewBox=&quot;0 0 24 24&quot;>…</svg>"
          onChange={(e) => setSvg(e.target.value)}
        />
      </div>
      <FieldDescription>
        &lt;svg -ээр эхэлсэн SVG код (дээд тал нь {ICON_SVG_MAX.toLocaleString()} тэмдэгт)
      </FieldDescription>
    </Field>
  )
}

function TabsSection({ initialTabs }: { initialTabs: AdminPortfolioData['tabs'] }) {
  const byKind = new Map(initialTabs.map((tab) => [tab.kind, tab]))

  return (
    <section className="mb-6">
      <h3 className="mb-3 text-lg font-semibold">Табууд</h3>
      <div className="space-y-4">
        {TABS.map(({ kind, label }) => {
          const saved = byKind.get(kind)
          return (
            <div key={kind} className={groupBoxClass}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <FieldLabel className="mb-0">{label}</FieldLabel>
                <LocaleSelect name={`tab.${kind}.locale`} defaultValue={saved?.locale ?? 'en'} />
              </div>
              <RichTextEditor
                name={`tab.${kind}.bodyHtml`}
                initialValue={saved?.bodyHtml ?? ''}
                placeholder={`${label} (хоосон орхивол харагдахгүй)…`}
              />
            </div>
          )
        })}
      </div>
    </section>
  )
}

function ExplainersSection({
  items,
  onChange,
}: {
  items: ExplainerItem[]
  onChange: (next: ExplainerItem[]) => void
}) {
  function add() {
    if (items.length >= PORTFOLIO_LIST_MAX) return
    onChange([...items, { id: crypto.randomUUID(), locale: 'en', title: '', bodyHtml: '' }])
  }

  return (
    <section className="mb-6 border-t border-border pt-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">Тайлбар хэсэг</h3>
        <Button type="button" size="sm" variant="outline" disabled={items.length >= PORTFOLIO_LIST_MAX} onClick={add}>
          + Хэсэг нэмэх
        </Button>
      </div>

      {items.map((item, index) => (
        <ListItemShell
          key={item.id}
          title="Тайлбар"
          index={index}
          total={items.length}
          onMoveUp={() => onChange(moveItem(items, index, -1))}
          onMoveDown={() => onChange(moveItem(items, index, 1))}
          onRemove={() => onChange(items.filter((row) => row.id !== item.id))}
        >
          <div className="mb-3 flex flex-wrap gap-2 sm:flex-nowrap">
            <Input
              name={`explainer.${item.id}.title`}
              className="flex-1"
              defaultValue={item.title ?? ''}
              maxLength={200}
              placeholder="Гарчиг"
            />
            <LocaleSelect name={`explainer.${item.id}.locale`} defaultValue={item.locale} />
          </div>
          <RichTextEditor
            name={`explainer.${item.id}.bodyHtml`}
            initialValue={item.bodyHtml ?? ''}
            placeholder="Тайлбар текст…"
          />
        </ListItemShell>
      ))}
    </section>
  )
}

function FeaturesSection({
  items,
  onChange,
}: {
  items: FeatureItem[]
  onChange: (next: FeatureItem[]) => void
}) {
  function add() {
    if (items.length >= PORTFOLIO_LIST_MAX) return
    onChange([...items, { id: crypto.randomUUID(), locale: 'en', title: '', bodyHtml: '', iconSvg: '' }])
  }

  return (
    <section className="mb-6 border-t border-border pt-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">Онцлог</h3>
        <Button type="button" size="sm" variant="outline" disabled={items.length >= PORTFOLIO_LIST_MAX} onClick={add}>
          + Онцлог нэмэх
        </Button>
      </div>

      {items.map((item, index) => (
        <ListItemShell
          key={item.id}
          title="Онцлог"
          index={index}
          total={items.length}
          onMoveUp={() => onChange(moveItem(items, index, -1))}
          onMoveDown={() => onChange(moveItem(items, index, 1))}
          onRemove={() => onChange(items.filter((row) => row.id !== item.id))}
        >
          <div className="mb-3 flex flex-wrap gap-2 sm:flex-nowrap">
            <Input
              name={`feature.${item.id}.title`}
              className="flex-1"
              defaultValue={item.title ?? ''}
              maxLength={200}
              placeholder="Гарчиг"
            />
            <LocaleSelect name={`feature.${item.id}.locale`} defaultValue={item.locale} />
          </div>
          <IconSvgField name={`feature.${item.id}.iconSvg`} initialValue={item.iconSvg ?? ''} />
          <div className="mt-2">
            <FieldLabel>Тайлбар</FieldLabel>
            <RichTextEditor
              name={`feature.${item.id}.bodyHtml`}
              initialValue={item.bodyHtml ?? ''}
              placeholder="Онцлогийн тайлбар…"
            />
          </div>
        </ListItemShell>
      ))}
    </section>
  )
}

function StylesSection({
  items,
  onChange,
}: {
  items: StyleItem[]
  onChange: (next: StyleItem[]) => void
}) {
  function add() {
    if (items.length >= PORTFOLIO_LIST_MAX) return
    onChange([
      ...items,
      { id: crypto.randomUUID(), locale: 'en', title: '', bodyHtml: '', imageUrl: '', linkUrl: '' },
    ])
  }

  return (
    <section className="mb-6 border-t border-border pt-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">Засалт (Styled using)</h3>
        <Button type="button" size="sm" variant="outline" disabled={items.length >= PORTFOLIO_LIST_MAX} onClick={add}>
          + Засалт нэмэх
        </Button>
      </div>

      {items.map((item, index) => (
        <ListItemShell
          key={item.id}
          title="Засалт"
          index={index}
          total={items.length}
          onMoveUp={() => onChange(moveItem(items, index, -1))}
          onMoveDown={() => onChange(moveItem(items, index, 1))}
          onRemove={() => onChange(items.filter((row) => row.id !== item.id))}
        >
          <div className="mb-3 flex flex-wrap gap-2 sm:flex-nowrap">
            <Input
              name={`style.${item.id}.title`}
              className="flex-1"
              defaultValue={item.title ?? ''}
              maxLength={200}
              placeholder="Засалтын нэр"
            />
            <LocaleSelect name={`style.${item.id}.locale`} defaultValue={item.locale} />
          </div>
          <ImagePreviewField
            label="Зургийн хаяг (заавал биш)"
            name={`style.${item.id}.imageUrl`}
            initialValue={item.imageUrl ?? ''}
            placeholder="https://…"
          />
          <Field>
            <FieldLabel>Зааврын холбоос (заавал биш)</FieldLabel>
            <Input
              name={`style.${item.id}.linkUrl`}
              defaultValue={item.linkUrl ?? ''}
              placeholder="https://…"
            />
          </Field>
          <div>
            <FieldLabel>Тайлбар</FieldLabel>
            <RichTextEditor
              name={`style.${item.id}.bodyHtml`}
              initialValue={item.bodyHtml ?? ''}
              placeholder="Засалтын тайлбар…"
            />
          </div>
        </ListItemShell>
      ))}
    </section>
  )
}

function ComparisonsSection({
  items,
  onChange,
}: {
  items: ComparisonItem[]
  onChange: (next: ComparisonItem[]) => void
}) {
  function add() {
    if (items.length >= PORTFOLIO_LIST_MAX) return
    onChange([...items, { id: crypto.randomUUID(), beforeUrl: '', afterUrl: '', alt: '' }])
  }

  return (
    <section className="mb-6 border-t border-border pt-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">Өмнө / Дараа (Before &amp; After)</h3>
        <Button type="button" size="sm" variant="outline" disabled={items.length >= PORTFOLIO_LIST_MAX} onClick={add}>
          + Харьцуулалт нэмэх
        </Button>
      </div>

      {items.map((item, index) => (
        <ListItemShell
          key={item.id}
          title="Харьцуулалт"
          index={index}
          total={items.length}
          onMoveUp={() => onChange(moveItem(items, index, -1))}
          onMoveDown={() => onChange(moveItem(items, index, 1))}
          onRemove={() => onChange(items.filter((row) => row.id !== item.id))}
        >
          <ImagePreviewField
            label="Өмнө зураг"
            name={`comparison.${item.id}.beforeUrl`}
            initialValue={item.beforeUrl}
            placeholder="https://…"
            required
          />
          <ImagePreviewField
            label="Дараа зураг"
            name={`comparison.${item.id}.afterUrl`}
            initialValue={item.afterUrl}
            placeholder="https://…"
            required
          />
          <Field className="mb-0">
            <FieldLabel>Alt текст (заавал биш)</FieldLabel>
            <Input
              name={`comparison.${item.id}.alt`}
              defaultValue={item.alt ?? ''}
              maxLength={200}
              placeholder="Зургийн тайлбар"
            />
          </Field>
        </ListItemShell>
      ))}
    </section>
  )
}
