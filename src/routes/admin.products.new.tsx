import { useState } from 'react'
import { usePostHog } from '@posthog/react'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { COLS, MUTED } from '~/components/admin-bits'
import { ImageUrlEditor, IMAGE_URL, type ImageEntry } from '~/components/image-url-editor'
import {
  groupBoxClass,
  ProductForm,
  skuCodeClass,
  skuLineClass,
  type ProductFormValues,
} from '~/components/product-form'
import { Button } from '~/components/ui/button'
import { CardHeader, CardTitle } from '~/components/ui/card'
import { Field, FieldLabel } from '~/components/ui/field'
import { Input } from '~/components/ui/input'
import { tugrikToMungu } from '~/lib/money'
import { uniqueSku } from '~/lib/sku'
import { createProduct, getCategoryOptions } from '~/lib/server/admin/admin'

export const Route = createFileRoute('/admin/products/new')({
  loader: () => getCategoryOptions(),
  component: NewProduct,
})

/** Mirrors the server's cap on variants per new product. */
const MAX_VARIANTS = 20

interface VariantDraft {
  sku: string
  size: string
  price: string
  stockQty: string
}

const emptyVariant: VariantDraft = {
  sku: '',
  size: '',
  price: '0',
  stockQty: '0',
}

const emptyProduct: ProductFormValues = {
  nameMn: '',
  nameEn: '',
  slug: '',
  categoryId: '',
  brandLine: '',
  hoverImageUrl: '',
  descriptionMn: '',
  status: 'draft',
}

/**
 * Re-derives every SKU in the draft, in row order. Codes are internal — they
 * name a variant for the shop's own picking and reconciliation, never for a
 * shopper — so they are generated rather than asked for, and re-derived as a
 * whole because adding or removing a row changes which suffixes are free.
 */
function withSkus(rows: VariantDraft[], nameEn: string): VariantDraft[] {
  const taken: string[] = []

  return rows.map((row) => {
    const sku = uniqueSku(nameEn, row.size, taken)
    if (sku) taken.push(sku)
    return { ...row, sku }
  })
}

/** Whole or fractional tugrik, zero or more; null for blank or anything else. */
function parseTugrik(text: string): number | null {
  if (text.trim() === '') return null
  const tugrik = Number(text)
  if (!Number.isFinite(tugrik)) return null
  if (tugrik < 0) return null
  return tugrik
}

/** A whole count, zero or more; null for blank or anything else. */
function parseStockQuantity(text: string): number | null {
  if (text.trim() === '') return null
  const quantity = Number(text)
  if (!Number.isInteger(quantity)) return null
  if (quantity < 0) return null
  return quantity
}

/** The rows as createProduct takes them. Throws a message for the form. */
function parseVariants(rows: VariantDraft[], nameEn: string) {
  return withSkus(rows, nameEn).map((variant) => {
    const price = parseTugrik(variant.price)
    const stockQty = parseStockQuantity(variant.stockQty)

    // Unreachable while "Нэр (EN)" is a required field, but the code
    // is generated from it and a variant without one cannot be sold.
    if (variant.sku.trim() === '') {
      throw new Error('Нэр (EN)-ээс SKU үүсгэж чадсангүй')
    }
    if (price === null) {
      throw new Error(`${variant.sku}: үнэ буруу байна`)
    }
    if (stockQty === null) {
      throw new Error(`${variant.sku}: нөөц буруу байна`)
    }

    return {
      sku: variant.sku.trim(),
      size: variant.size.trim() || undefined,
      price: tugrikToMungu(price),
      stockQty,
    }
  })
}

function NewProduct() {
  const categories = Route.useLoaderData()
  const posthog = usePostHog()
  const navigate = useNavigate()
  const [nameEn, setNameEn] = useState('')
  const [variants, setVariants] = useState<VariantDraft[]>([
    { ...emptyVariant },
  ])
  const [images, setImages] = useState<ImageEntry[]>([])

  async function create(values: ProductFormValues) {
    const parsed = parseVariants(variants, values.nameEn)
    const badVideo = images.find(
      (image) => image.kind === 'video' && !IMAGE_URL.test(image.posterUrl.trim()),
    )
    if (badVideo) {
      throw new Error('Видео бүрд нүүр зураг (poster URL) заавал оруулна уу')
    }

    const result = await createProduct({
      data: {
        slug: values.slug,
        nameMn: values.nameMn,
        nameEn: values.nameEn,
        descriptionMn: values.descriptionMn || undefined,
        categoryId: values.categoryId || undefined,
        brandLine: values.brandLine || undefined,
        hoverImageUrl: values.hoverImageUrl || undefined,
        status: values.status,
        variants: parsed,
        images: images.map((image) => ({
          kind: image.kind,
          url: image.url,
          posterUrl: image.kind === 'video' ? image.posterUrl.trim() : undefined,
          alt: image.alt || undefined,
        })),
      },
    })

    posthog?.capture('product_created', {
      image_count: images.length,
      product_slug: result.slug,
      status: values.status,
      variant_count: parsed.length,
    })

    await navigate({
      to: '/admin/products/$slug',
      params: { slug: result.slug },
    })
  }

  function changeNameEn(value: string) {
    setNameEn(value)
    setVariants((rows) => withSkus(rows, value))
  }

  return (
    <>
      <header className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className={MUTED}>
            <Link to="/admin/products">Бүтээгдэхүүн</Link> ›
          </p>
          <h1 className="text-3xl">Шинэ бүтээгдэхүүн</h1>
        </div>
      </header>

      <ProductForm
        categories={categories}
        initial={emptyProduct}
        submitLabel="Бүтээгдэхүүн үүсгэх"
        busyLabel="Хадгалж байна…"
        onNameEnChange={changeNameEn}
        onSubmit={create}
      >
        <CardHeader flush>
          <CardTitle className="text-3xl">Зураг</CardTitle>
        </CardHeader>
        <ImageUrlEditor images={images} onChange={setImages} />

        <CardHeader flush>
          <CardTitle className="text-3xl">Хувилбар</CardTitle>
        </CardHeader>
        <VariantDrafts
          variants={variants}
          nameEn={nameEn}
          onChange={setVariants}
        />
      </ProductForm>
    </>
  )
}

function VariantDrafts({
  variants,
  nameEn,
  onChange,
}: {
  variants: VariantDraft[]
  nameEn: string
  onChange: (update: (rows: VariantDraft[]) => VariantDraft[]) => void
}) {
  function patchRow(index: number, patch: Partial<VariantDraft>) {
    onChange((rows) =>
      rows.map((row, rowIndex) =>
        rowIndex === index ? { ...row, ...patch } : row,
      ),
    )
  }

  // A size change can change the row's SKU and every later row's suffix.
  function changeSize(index: number, size: string) {
    onChange((rows) =>
      withSkus(
        rows.map((row, rowIndex) =>
          rowIndex === index ? { ...row, size } : row,
        ),
        nameEn,
      ),
    )
  }

  function removeRow(index: number) {
    onChange((rows) =>
      withSkus(
        rows.filter((_, rowIndex) => rowIndex !== index),
        nameEn,
      ),
    )
  }

  function addRow() {
    onChange((rows) => withSkus([...rows, { ...emptyVariant }], nameEn))
  }

  return (
    <>
      {/* Keyed by position: every field is controlled from `variants` and
          a row holds no state of its own, so nothing sticks to the wrong row. */}
      {variants.map((variant, index) => (
        <VariantDraftRow
          key={index}
          variant={variant}
          canRemove={variants.length > 1}
          onSizeChange={(size) => changeSize(index, size)}
          onPatch={(patch) => patchRow(index, patch)}
          onRemove={() => removeRow(index)}
        />
      ))}

      {/* A gap below it: both it and the submit button are full-height, so
          flush together they read as one bar. */}
      <Button
        type="button"
        size="sm"
        className="mt-1 mb-6"
        disabled={variants.length >= MAX_VARIANTS}
        onClick={addRow}
      >
        + Хувилбар нэмэх
      </Button>
    </>
  )
}

function VariantDraftRow({
  variant,
  canRemove,
  onSizeChange,
  onPatch,
  onRemove,
}: {
  variant: VariantDraft
  canRemove: boolean
  onSizeChange: (size: string) => void
  onPatch: (patch: Partial<VariantDraft>) => void
  onRemove: () => void
}) {
  return (
    <div className={groupBoxClass}>
      <p className={skuLineClass}>
        <span>SKU</span>
        <code className={skuCodeClass}>
          {variant.sku || 'Нэр (EN) бөглөхөд үүснэ'}
        </code>
      </p>

      <div className={COLS}>
        <Field>
          <FieldLabel>Хэмжээ</FieldLabel>
          <Input
            value={variant.size}
            placeholder="100g"
            onChange={(e) => onSizeChange(e.target.value)}
          />
        </Field>

        <Field>
          <FieldLabel>Үнэ (₮)</FieldLabel>
          <Input
            value={variant.price}
            inputMode="numeric"
            onChange={(e) => onPatch({ price: e.target.value })}
          />
        </Field>
      </div>

      <div className={COLS}>
        <Field>
          <FieldLabel>Нөөц</FieldLabel>
          <Input
            value={variant.stockQty}
            inputMode="numeric"
            onChange={(e) => onPatch({ stockQty: e.target.value })}
          />
        </Field>
      </div>

      {canRemove && (
        <Button type="button" size="sm" variant="outline" onClick={onRemove}>
          Хувилбар хасах
        </Button>
      )}
    </div>
  )
}
