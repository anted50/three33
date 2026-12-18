import { useState, type ReactNode } from 'react'
import { COLS } from '~/components/admin-bits'
import { IMAGE_URL } from '~/components/image-url-editor'
import { RichTextEditor } from '~/components/rich-text-editor'
import { Alert } from '~/components/ui/alert'
import { Button } from '~/components/ui/button'
import { Card } from '~/components/ui/card'
import { Field, FieldDescription, FieldLabel } from '~/components/ui/field'
import { Input } from '~/components/ui/input'
import { NativeSelect } from '~/components/ui/native-select'
import { assert } from '~/lib/assert'
import { clearValidity, localizeValidity } from '~/lib/form-messages'
import { SLUG_RE, slugify } from '~/lib/slugify'

/*
 * Class strings the admin catalogue pages share, kept beside the form they
 * were first written for.
 */

/** A boxed group of fields for one variant, or one new category. */
export const groupBoxClass =
  'mb-4 rounded-md border border-border bg-surface-2 p-4'

/* The SKU is generated, so it is shown rather than asked for: a read-only
   line at the top of the row the admin can quote back to a supplier. */
export const skuLineClass = 'mb-3 flex items-baseline gap-2 text-sm'

export const skuCodeClass =
  'rounded-md border border-border bg-surface-2 px-2 py-1 font-sans text-sm text-muted-foreground'

/** The cell that holds a row's buttons, kept to the right. */
export const actionsCellClass = 'text-right'

/** Save, split and delete together in one cell, close, flush right. */
export const rowActionsClass = 'flex items-center justify-end gap-2'

/**
 * A table whose cells are inputs. Their 36px height matches the save button
 * and the delete square that share the row. They fill their cell (the Input's
 * own w-full) rather than sizing from `size`: twenty characters per name
 * field made the table wider than its card on a tablet, cut off at the edge.
 */
export const inlineInputClass = 'tabular-nums'

const PRODUCT_STATUSES = ['draft', 'active', 'archived'] as const

type ProductStatus = (typeof PRODUCT_STATUSES)[number]

export interface ProductFormValues {
  nameMn: string
  nameEn: string
  slug: string
  categoryId: string
  brandLine: string
  hoverImageUrl: string
  descriptionMn: string
  status: ProductStatus
}

interface ProductFormProps {
  categories: Array<{ id: string; nameMn: string }>
  initial: ProductFormValues
  /** Off when editing: the slug is the product's URL and its stability is
   * worth more than letting a typo be fixed here. */
  slugEditable?: boolean
  submitLabel: string
  busyLabel: string
  /** Throws to show its message above the form. */
  onSubmit: (values: ProductFormValues) => Promise<void>
  /** Fires on every keystroke in "Нэр (EN)" — the new-product route uses this
   * to keep its auto-generated variant SKUs in sync with the product name. */
  onNameEnChange?: (nameEn: string) => void
  /** Extra fields rendered inside the same <form>, above the submit button —
   * the new-product route uses this for its variant rows and images. */
  children?: ReactNode
}

/**
 * Product-level fields shared by the create and edit admin pages, so the two
 * flows can't drift into asking for the same information two different ways.
 * Variant rows are not part of this form: creation collects them alongside it,
 * editing already has its own table for that.
 *
 * Names and slug are controlled, because the slug follows the name as it is
 * typed. The rest are read from the form on submit.
 */
export function ProductForm({
  categories,
  initial,
  slugEditable = true,
  submitLabel,
  busyLabel,
  onSubmit,
  onNameEnChange,
  children,
}: ProductFormProps) {
  const [nameMn, setNameMn] = useState(initial.nameMn)
  const [nameEn, setNameEn] = useState(initial.nameEn)
  const [slug, setSlug] = useState(initial.slug)
  // Once there is an initial slug (editing, or a create draft resumed) typing
  // in the name must not clobber a slug someone already chose.
  const [slugTouched, setSlugTouched] = useState(initial.slug !== '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(form: HTMLFormElement) {
    setError(null)

    if (!SLUG_RE.test(slug)) {
      setError('Slug зөвхөн латин жижиг үсэг, тоо, зураас байж болно')
      return
    }

    const values = readValues(new FormData(form), { nameMn, nameEn, slug })
    if (values.hoverImageUrl !== '' && !IMAGE_URL.test(values.hoverImageUrl)) {
      setError('Hover зургийн хаяг http://, https:// эсвэл / -ээр эхлэх ёстой')
      return
    }

    setBusy(true)
    try {
      await onSubmit(values)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Хадгалахад алдаа гарлаа')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {error && <Alert className="mb-3">{error}</Alert>}

      <Card className="mb-4 p-(--gutter)">
        <form
          onInvalidCapture={localizeValidity}
          onInput={clearValidity}
          onSubmit={(event) => {
            event.preventDefault()
            if (busy) return
            void submit(event.currentTarget)
          }}
        >
          <NameFields
            nameMn={nameMn}
            nameEn={nameEn}
            onNameMnChange={(value) => {
              setNameMn(value)
              if (!slugTouched) setSlug(slugify(value))
            }}
            onNameEnChange={(value) => {
              setNameEn(value)
              onNameEnChange?.(value)
            }}
          />

          <SlugField
            value={slug}
            editable={slugEditable}
            onChange={(value) => {
              setSlugTouched(true)
              setSlug(value)
            }}
          />

          <UncontrolledFields categories={categories} initial={initial} />

          {children}

          <Button type="submit" disabled={busy}>
            {busy ? busyLabel : submitLabel}
          </Button>
        </form>
      </Card>
    </>
  )
}

function NameFields({
  nameMn,
  nameEn,
  onNameMnChange,
  onNameEnChange,
}: {
  nameMn: string
  nameEn: string
  onNameMnChange: (value: string) => void
  onNameEnChange: (value: string) => void
}) {
  return (
    <div className={COLS}>
      <Field>
        <FieldLabel>Нэр (МН)</FieldLabel>
        <Input
          name="nameMn"
          value={nameMn}
          required
          onChange={(e) => onNameMnChange(e.target.value)}
        />
      </Field>

      <Field>
        <FieldLabel>Нэр (EN)</FieldLabel>
        <Input
          name="nameEn"
          value={nameEn}
          required
          onChange={(e) => onNameEnChange(e.target.value)}
        />
      </Field>
    </div>
  )
}

function SlugField({
  value,
  editable,
  onChange,
}: {
  value: string
  editable: boolean
  onChange: (value: string) => void
}) {
  return (
    <Field>
      <FieldLabel>Slug</FieldLabel>
      <Input
        name="slug"
        value={value}
        required
        disabled={!editable}
        onChange={(e) => onChange(e.target.value)}
      />
      {editable ? (
        <FieldDescription>
          Нэрнээс автоматаар үүснэ, шаардлагатай бол засаж болно
        </FieldDescription>
      ) : (
        <FieldDescription>
          Slug бол бүтээгдэхүүний хаяг тул засах боломжгүй
        </FieldDescription>
      )}
    </Field>
  )
}

/** The fields nothing else reacts to: read from the form only on submit. */
function UncontrolledFields({
  categories,
  initial,
}: {
  categories: ProductFormProps['categories']
  initial: ProductFormValues
}) {
  return (
    <>
      <div className={COLS}>
        <Field>
          <FieldLabel>Ангилал</FieldLabel>
          <NativeSelect name="categoryId" defaultValue={initial.categoryId}>
            <option value="">—</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nameMn}
              </option>
            ))}
          </NativeSelect>
        </Field>

        <Field>
          <FieldLabel>Брэнд шугам</FieldLabel>
          <Input name="brandLine" defaultValue={initial.brandLine} />
        </Field>
      </div>

      <HoverImageField initialUrl={initial.hoverImageUrl} />

      <div className="mb-4">
        <FieldLabel>Тайлбар (МН)</FieldLabel>
        <RichTextEditor
          name="descriptionMn"
          initialValue={initial.descriptionMn}
          placeholder="Бүтээгдэхүүний тайлбар, найрлага, хэрэглэх заавар…"
        />
        <FieldDescription>
          Догол мөр, цэгтэй жагсаалт, тод бичиглэл хадгалагдана
        </FieldDescription>
      </div>

      <Field>
        <FieldLabel>Төлөв</FieldLabel>
        <NativeSelect name="status" defaultValue={initial.status}>
          {PRODUCT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </NativeSelect>
      </Field>
    </>
  )
}

function HoverImageField({ initialUrl }: { initialUrl: string }) {
  const [url, setUrl] = useState(initialUrl)
  const preview = url.trim()

  return (
    <Field>
      <FieldLabel>Hover зураг (заавал биш)</FieldLabel>
      <div className="flex items-center gap-3">
        {IMAGE_URL.test(preview) && (
          <img
            src={preview}
            alt=""
            className="size-12 flex-none rounded-md bg-surface object-cover"
          />
        )}
        <Input
          name="hoverImageUrl"
          className="flex-1"
          value={url}
          placeholder="https://…"
          onChange={(e) => setUrl(e.target.value)}
        />
      </div>
      <FieldDescription>
        Барааны карт дээр хулгана аваачихад харагдах зураг
      </FieldDescription>
    </Field>
  )
}

function readValues(
  form: FormData,
  controlled: Pick<ProductFormValues, 'nameMn' | 'nameEn' | 'slug'>,
): ProductFormValues {
  const status = String(form.get('status') ?? '')
  // The <select> only offers these, so anything else is a bug in this form.
  assert(isProductStatus(status), `unknown product status: ${status}`)

  return {
    ...controlled,
    categoryId: String(form.get('categoryId') ?? ''),
    brandLine: String(form.get('brandLine') ?? ''),
    hoverImageUrl: String(form.get('hoverImageUrl') ?? '').trim(),
    descriptionMn: String(form.get('descriptionMn') ?? ''),
    status,
  }
}

function isProductStatus(value: string): value is ProductStatus {
  return (PRODUCT_STATUSES as readonly string[]).includes(value)
}
