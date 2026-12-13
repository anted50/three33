import { useState } from 'react'
import { Alert } from '~/components/ui/alert'
import { Button } from '~/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '~/components/ui/field'
import { Input } from '~/components/ui/input'

export interface ImageEntry {
  url: string
  alt: string
}

/** Mirrors the server's rule: an absolute http(s) URL, or a site-relative
 * path for the packshots served from public/. */
const IMAGE_URL = /^(https?:\/\/|\/)\S*$/i

/** Mirrors the server's cap on images per product. */
const MAX_IMAGES = 10

/** Mirrors the server's cap on an image's alt text. */
const MAX_ALT_LENGTH = 200

interface ImageUrlEditorProps {
  images: ImageEntry[]
  onChange: (images: ImageEntry[]) => void
}

/**
 * Product images by URL — they live on the supplier's CDN (Shopify today), so
 * the shop pastes a link rather than uploading a file. The preview is the
 * whole point: a typo'd or hotlink-blocked URL is invisible until something
 * tries to render it, and better here than on the storefront.
 */
export function ImageUrlEditor({ images, onChange }: ImageUrlEditorProps) {
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)

  function add() {
    const url = draft.trim()
    if (url === '') return

    if (!IMAGE_URL.test(url)) {
      setError('Зургийн хаяг http://, https:// эсвэл / -ээр эхлэх ёстой')
      return
    }
    if (images.some((image) => image.url === url)) {
      setError('Энэ зураг аль хэдийн нэмэгдсэн байна')
      return
    }
    if (images.length >= MAX_IMAGES) {
      setError(`Хамгийн ихдээ ${MAX_IMAGES} зураг нэмж болно`)
      return
    }

    onChange([...images, { url, alt: '' }])
    setDraft('')
    setError(null)
  }

  return (
    <div>
      <Field>
        <FieldLabel>Зургийн холбоос</FieldLabel>
        <div className="flex gap-2">
          <Input
            className="flex-1"
            value={draft}
            placeholder="https://cdn.shopify.com/…/pomade.jpg"
            onChange={(e) => {
              setDraft(e.target.value)
              setError(null)
            }}
            onKeyDown={(e) => {
              // The editor lives inside the product <form>; Enter here must add
              // an image, not submit the product.
              if (e.key === 'Enter') {
                e.preventDefault()
                add()
              }
            }}
          />
          <Button type="button" size="sm" onClick={add}>
            Нэмэх
          </Button>
        </div>
        <FieldDescription>Эхний зураг нь үндсэн зураг болно</FieldDescription>
      </Field>

      {error && <Alert className="mb-3">{error}</Alert>}

      {images.length > 0 && <ImageList images={images} onChange={onChange} />}
    </div>
  )
}

/** The added images in order, each with its preview and alt text. */
function ImageList({ images, onChange }: ImageUrlEditorProps) {
  function changeAlt(index: number, alt: string) {
    onChange(
      images.map((image, imageIndex) =>
        imageIndex === index ? { ...image, alt } : image,
      ),
    )
  }

  function remove(index: number) {
    onChange(images.filter((_, imageIndex) => imageIndex !== index))
  }

  return (
    // The bottom margin keeps the list off whatever follows it (the "Зураг
    // хадгалах" button, or the next section heading).
    <ul className="mt-3 mb-5 grid grid-cols-1 gap-2.5 pb-0">
      {images.map((image, index) => (
        <li
          key={image.url}
          className="flex items-center gap-3 rounded-md border border-border p-2.5"
        >
          <img
            src={image.url}
            alt=""
            className="size-16 flex-none rounded-md bg-surface object-cover"
          />
          <div className="min-w-0 flex-1">
            <p className="mb-1.5 overflow-hidden text-xs break-all text-ellipsis text-muted-foreground">
              {image.url}
            </p>
            <input
              className="w-full"
              value={image.alt}
              placeholder="Alt текст (заавал биш)"
              maxLength={MAX_ALT_LENGTH}
              onChange={(e) => changeAlt(index, e.target.value)}
            />
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => remove(index)}
          >
            Хасах
          </Button>
        </li>
      ))}
    </ul>
  )
}
