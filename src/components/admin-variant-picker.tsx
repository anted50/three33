import { useState } from 'react'
import { Button } from '~/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/dialog'
import { Input } from '~/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '~/components/ui/table'
import { formatMnt, type Mungu } from '~/lib/money'

export interface PickableVariant {
  id: string
  sku: string
  size: string | null
  price: Mungu
  stockQty: number
  productName: string
}

/**
 * Multi-select over every variant in the shop, searchable by name, SKU or
 * size. Used by the stock-receipt page.
 */
export function VariantPicker({
  variants,
  chosen,
  onPick,
  onClose,
}: {
  variants: PickableVariant[]
  /** Already on the page's sheet: shown ticked, and not pickable twice. */
  chosen: string[]
  onPick: (ids: string[]) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string[]>([])

  const needle = query.trim().toLowerCase()
  const matches = variants.filter(
    (variant) =>
      needle === '' ||
      variant.productName.toLowerCase().includes(needle) ||
      variant.sku.toLowerCase().includes(needle) ||
      (variant.size ?? '').toLowerCase().includes(needle),
  )

  function toggle(id: string, checked: boolean) {
    setSelected((current) =>
      checked ? [...current, id] : current.filter((other) => other !== id),
    )
  }

  // Mounted only while open, so the dialog is always open.
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Бараа сонгох</DialogTitle>
          <DialogCloseButton>✕</DialogCloseButton>
        </DialogHeader>

        <DialogBody>
          <Input
            className="mb-3"
            value={query}
            placeholder="Нэр эсвэл SKU-гаар хайх…"
            onChange={(e) => setQuery(e.target.value)}
          />

          {/* `fit`, not a sideways scroller inside a dialog that already
              scrolls down. A phone drops the SKU (the search still finds by
              it) and keeps what a pick depends on: name, stock, price. */}
          <Table fit>
            <TableHeader>
              <TableRow>
                <TableHead />
                <TableHead>Бараа</TableHead>
                <TableHead wide>SKU</TableHead>
                <TableHead>Нөөц</TableHead>
                <TableHead>Үнэ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {matches.map((variant) => (
                <PickerRow
                  key={variant.id}
                  variant={variant}
                  already={chosen.includes(variant.id)}
                  selected={selected.includes(variant.id)}
                  onToggle={(checked) => toggle(variant.id, checked)}
                />
              ))}
            </TableBody>
          </Table>
        </DialogBody>

        <DialogFooter>
          <span className="text-sm text-muted-foreground">
            {selected.length} сонгосон
          </span>
          <Button
            type="button"
            size="sm"
            disabled={selected.length === 0}
            onClick={() => onPick(selected)}
          >
            Сонгох
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function PickerRow({
  variant,
  already,
  selected,
  onToggle,
}: {
  variant: PickableVariant
  already: boolean
  selected: boolean
  onToggle: (checked: boolean) => void
}) {
  return (
    <TableRow>
      <TableCell>
        <input
          type="checkbox"
          checked={already || selected}
          disabled={already}
          onChange={(e) => onToggle(e.target.checked)}
        />
      </TableCell>
      <TableCell>
        {variant.productName}
        {variant.size ? ` · ${variant.size}` : ''}
      </TableCell>
      <TableCell wide className="text-xs break-all">{variant.sku}</TableCell>
      <TableCell className="tabular-nums">{variant.stockQty}</TableCell>
      <TableCell className="whitespace-nowrap tabular-nums">{formatMnt(variant.price)}</TableCell>
    </TableRow>
  )
}
