import { useState } from 'react'
import { Alert } from '~/components/ui/alert'
import { Button } from '~/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '~/components/ui/field'
import { Input } from '~/components/ui/input'
import { NativeSelect } from '~/components/ui/native-select'
import type { ProductImageKind } from '~/db/schema'

export interface ImageEntry {
  kind: ProductImageKind
  url: string
  posterUrl: string
  alt: string
}

/** Mirrors the server's rule: an absolute http(s) URL, or a site-relative
 * path for the packshots served from public/. */
export const IMAGE_URL = /^(https?:\/\/|\/)\S*$/i

/** Mirrors the server's cap on gallery items per product. */
const MAX_IMAGES = 24

/** Mirrors the server's cap on an item's alt text. */
const MAX_ALT_LENGTH = 200

interface ImageUrlEditorProps {
  images: ImageEntry[]
  onChange: (images: ImageEntry[]) => void
}

/**
 * Product gallery items (photos and videos) by URL — assets live on a CDN, so
 * the shop pastes a link rather than uploading a file. The preview is the
 * whole point: a typo'd or hotlink-blocked URL is invisible until something
 * tries to render it, and better here than on the storefront.
 */
export function ImageUrlEditor({ images, onChange }: ImageUrlEditorProps) {
  const [kind, setKind] = useState<ProductImageKind>('image')
  const [draft, setDraft] = useState('')
  const [posterDraft, setPosterDraft] = useState('')
  const [error, setError] = useState<string | null>(null)

  function add() {
    const url = draft.trim()
    if (url === '') return

    if (!IMAGE_URL.test(url)) {
      setError('Хаяг http://, https:// эсвэл / -ээр эхлэх ёстой')
      return
    }
    const posterUrl = kind === 'video' ? posterDraft.trim() : ''
    if (kind === 'video' && !IMAGE_URL.test(posterUrl)) {
      setError('Видеоны нүүр зураг (poster URL) http://, https:// эсвэл / -ээр эхлэх ёстой')
      return
    }
    if (images.some((image) => image.url === url)) {
      setError('Энэ холбоос аль хэдийн нэмэгдсэн байна')
      return
    }
    if (images.length >= MAX_IMAGES) {
      setError(`Хамгийн ихдээ ${MAX_IMAGES} зураг эсвэл видео нэмж болно`)
      return
    }

    onChange([...images, { kind, url, posterUrl, alt: '' }])
    setDraft('')
    setPosterDraft('')
    setError(null)
  }

  return (
    <div>
      <Field>
        <FieldLabel>Зураг / видео холбоос</FieldLabel>
        <div className="flex flex-wrap gap-2 sm:flex-nowrap">
          <NativeSelect
            className="w-28 flex-none"
            aria-label="Төрөл"
            value={kind}
            onChange={(e) => {
              const next = e.target.value === 'video' ? 'video' : 'image'
              setKind(next)
              if (next === 'image') setPosterDraft('')
              setError(null)
            }}
          >
            <option value="image">Зураг</option>
            <option value="video">Видео</option>
          </NativeSelect>
          <Input
            className="min-w-0 flex-1"
            value={draft}
            placeholder={kind === 'video' ? 'https://cdn.example/clip.mp4' : 'https://cdn.example/product.jpg'}
            onChange={(e) => {
              setDraft(e.target.value)
              setError(null)
            }}
            onKeyDown={(e) => {
              // The editor lives inside the product <form>; Enter here must add
              // an entry, not submit the product.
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
        {kind === 'video' && (
          <div className="mt-2 flex items-center gap-2.5">
            {IMAGE_URL.test(posterDraft.trim()) && (
              <img
                src={posterDraft.trim()}
                alt=""
                className="size-10 flex-none rounded-md bg-surface object-cover"
              />
            )}
            <Input
              className="flex-1"
              value={posterDraft}
              placeholder="Видеоны нүүр зураг (poster URL, заавал)"
              onChange={(e) => {
                setPosterDraft(e.target.value)
                setError(null)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  add()
                }
              }}
            />
          </div>
        )}
        <FieldDescription>
          Эхний зураг нь үндсэн зураг болно (хамгийн ихдээ {MAX_IMAGES})
        </FieldDescription>
      </Field>

      {error && <Alert className="mb-3">{error}</Alert>}

      {images.length > 0 && <ImageList images={images} onChange={onChange} />}
    </div>
  )
}

/** The added gallery items in order, each with preview, kind/poster and alt. */
function ImageList({ images, onChange }: ImageUrlEditorProps) {
  function patch(index: number, update: Partial<ImageEntry>) {
    onChange(
      images.map((image, imageIndex) =>
        imageIndex === index ? { ...image, ...update } : image,
      ),
    )
  }

  function move(index: number, delta: -1 | 1) {
    const target = index + delta
    if (target < 0 || target >= images.length) return
    const next = [...images]
    const [item] = next.splice(index, 1)
    if (!item) return
    next.splice(target, 0, item)
    onChange(next)
  }

  function remove(index: number) {
    onChange(images.filter((_, imageIndex) => imageIndex !== index))
  }

  return (
    // The bottom margin keeps the list off whatever follows it (the "Зураг
    // хадгалах" button, or the next section heading).
    <ul className="mt-3 mb-5 grid grid-cols-1 gap-2.5 pb-0">
      {images.map((image, index) => (
        <ImageListRow
          key={image.url}
          image={image}
          canMoveUp={index > 0}
          canMoveDown={index < images.length - 1}
          onPatch={(update) => patch(index, update)}
          onMoveUp={() => move(index, -1)}
          onMoveDown={() => move(index, 1)}
          onRemove={() => remove(index)}
        />
      ))}
    </ul>
  )
}

function ImageListRow({
  image,
  canMoveUp,
  canMoveDown,
  onPatch,
  onMoveUp,
  onMoveDown,
  onRemove,
}: {
  image: ImageEntry
  canMoveUp: boolean
  canMoveDown: boolean
  onPatch: (update: Partial<ImageEntry>) => void
  onMoveUp: () => void
  onMoveDown: () => void
  onRemove: () => void
}) {
  const previewSrc = image.kind === 'video' ? image.posterUrl.trim() : image.url

  return (
    <li className="flex flex-wrap items-start gap-3 rounded-md border border-border p-2.5 sm:flex-nowrap">
      <div className="relative size-16 flex-none overflow-hidden rounded-md bg-surface">
        {previewSrc ? (
          <img src={previewSrc} alt="" className="size-full object-cover" />
        ) : (
          <span className="grid size-full place-items-center text-2xs text-muted-foreground">
            Poster
          </span>
        )}
        {image.kind === 'video' && (
          <span
            aria-hidden
            className="absolute inset-0 grid place-items-center bg-ink/30 text-xs font-semibold text-white"
          >
            ▶
          </span>
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <NativeSelect
            className="h-8 w-24 flex-none py-0 text-xs"
            aria-label="Төрөл"
            value={image.kind}
            onChange={(e) => {
              const nextKind = e.target.value === 'video' ? 'video' : 'image'
              onPatch({
                kind: nextKind,
                posterUrl: nextKind === 'video' ? image.posterUrl : '',
              })
            }}
          >
            <option value="image">Зураг</option>
            <option value="video">Видео</option>
          </NativeSelect>
          <p className="min-w-0 flex-1 overflow-hidden text-xs break-all text-ellipsis text-muted-foreground">
            {image.url}
          </p>
        </div>

        {image.kind === 'video' && (
          <div className="flex items-center gap-2">
            {IMAGE_URL.test(image.posterUrl.trim()) && (
              <img
                src={image.posterUrl.trim()}
                alt=""
                className="size-8 flex-none rounded bg-surface object-cover"
              />
            )}
            <Input
              inputSize="sm"
              className="flex-1"
              value={image.posterUrl}
              placeholder="Нүүр зураг (poster URL, заавал)"
              onChange={(e) => onPatch({ posterUrl: e.target.value })}
            />
          </div>
        )}

        <Input
          inputSize="sm"
          className="w-full"
          value={image.alt}
          placeholder="Alt текст (заавал биш)"
          maxLength={MAX_ALT_LENGTH}
          onChange={(e) => onPatch({ alt: e.target.value })}
        />
      </div>

      <div className="flex flex-none items-center gap-1">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!canMoveUp}
          aria-label="Дээш зөөх"
          onClick={onMoveUp}
        >
          ↑
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!canMoveDown}
          aria-label="Доош зөөх"
          onClick={onMoveDown}
        >
          ↓
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onRemove}>
          Хасах
        </Button>
      </div>
    </li>
  )
}
