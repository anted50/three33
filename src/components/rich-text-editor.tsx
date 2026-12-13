import { useEffect, useRef, useState } from 'react'
import { assert } from '~/lib/assert'
import { cn } from '~/lib/utils'
import { sanitizeRichText, toRichHtml } from '~/lib/rich-text'

interface RichTextEditorProps {
  /** Name of the hidden input the HTML is submitted under. */
  name: string
  /** Stored value: rich-text HTML, or plain text from before this existed. */
  initialValue: string
  placeholder?: string
}

interface ToolButton {
  label: string
  title: string
  command: string
  value?: string
  /** Rendered bold/italic/etc. so the button looks like what it does. */
  className?: string
}

const TOOLS: ToolButton[] = [
  {
    label: 'B',
    title: 'Тод (Ctrl+B)',
    command: 'bold',
    className: 'font-bold',
  },
  {
    label: 'I',
    title: 'Налуу (Ctrl+I)',
    command: 'italic',
    className: 'italic',
  },
  {
    label: 'U',
    title: 'Доогуур зураас (Ctrl+U)',
    command: 'underline',
    className: 'underline',
  },
  { label: 'H', title: 'Дэд гарчиг', command: 'formatBlock', value: 'h3' },
  { label: '•—', title: 'Цэгтэй жагсаалт', command: 'insertUnorderedList' },
  { label: '1.', title: 'Дугаарласан жагсаалт', command: 'insertOrderedList' },
  { label: '⌫', title: 'Хэлбэржүүлэлт арилгах', command: 'removeFormat' },
]

/* The admin description field. Deliberately looks like the inputs beside it:
   the toolbar is the only thing that says it is more than a textarea. */
const frameClass =
  'overflow-hidden rounded-md border border-border bg-background'

const barClass =
  'flex flex-wrap gap-0.5 border-b border-border bg-surface-2 p-1.5'

const toolClass =
  'h-8.5 min-w-8.5 rounded-md border border-transparent bg-transparent px-2 text-base leading-none text-foreground hover:border-border hover:bg-white'

/* The element styles of what is typed in the editable area, as selectors on
   the container: the content is HTML the browser makes, not ours to class.
   contentEditable has no placeholder of its own, so ::before draws it, out
   of flow so the caret sits on it rather than under it. */
const areaClass = cn(
  'relative min-h-40 p-3 text-base leading-relaxed wrap-anywhere',
  'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
  'before:pointer-events-none before:absolute before:top-3 before:left-3 before:text-muted-foreground data-[empty=true]:before:content-[attr(data-placeholder)]',
  '[&_p]:mb-2.5 [&_p:last-child]:mb-0',
  '[&_h3]:mb-2 [&_h3]:text-md',
  '[&_ol]:mb-2.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:mb-2.5 [&_ul]:list-disc [&_ul]:pl-5',
  '[&_li]:mb-1',
)

/**
 * A deliberately small rich-text field for product descriptions.
 *
 * Descriptions used to be a plain <textarea> whose newlines were dropped on
 * the way to the storefront, so a carefully laid-out description arrived as
 * one wall of text. This keeps the paragraphs, and adds the two or three bits
 * of formatting a product page actually needs — bold, lists, a subheading.
 *
 * It is a contentEditable div rather than a bundled editor: the whole feature
 * is worth less than a megabyte of dependency, and the output goes through
 * the same allowlist on both ends (here, and again on the server) so nothing
 * downstream has to trust it.
 */
export function RichTextEditor({
  name,
  initialValue,
  placeholder,
}: RichTextEditorProps) {
  const areaRef = useRef<HTMLDivElement>(null)
  const [html, setHtml] = useState(() => toRichHtml(initialValue))
  // `html` is still the initial value on the first render, the only one
  // this initialiser is read on.
  const [empty, setEmpty] = useState(html === '')

  // Written once, imperatively: React must never re-render this subtree from
  // state, or every keystroke would reset the caret to the start.
  useEffect(() => {
    const area = areaRef.current
    assert(area, 'the editable area is mounted before its effect runs')
    area.innerHTML = toRichHtml(initialValue) || '<p><br></p>'
  }, [])

  function sync() {
    const area = areaRef.current
    assert(area, 'the editable area is mounted while it fires events')
    const isEmpty = area.textContent?.trim() === '' && !area.querySelector('li')
    setEmpty(isEmpty)
    setHtml(isEmpty ? '' : sanitizeRichText(area.innerHTML))
  }

  function run(tool: ToolButton) {
    areaRef.current?.focus()
    document.execCommand(tool.command, false, tool.value)
    sync()
  }

  return (
    <div className={frameClass}>
      <Toolbar onRun={run} />

      <div
        ref={areaRef}
        className={areaClass}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={placeholder}
        data-placeholder={placeholder}
        data-empty={empty ? 'true' : undefined}
        onInput={sync}
        onBlur={sync}
        onPaste={(e) => {
          // Pasting from a supplier's page otherwise carries its fonts,
          // colours and tracking markup into our storefront.
          e.preventDefault()
          document.execCommand('insertHTML', false, pastedHtml(e.clipboardData))
          sync()
        }}
      />

      <input type="hidden" name={name} value={html} />
    </div>
  )
}

function Toolbar({ onRun }: { onRun: (tool: ToolButton) => void }) {
  return (
    <div className={barClass}>
      {TOOLS.map((tool) => (
        <button
          key={tool.label}
          type="button"
          className={cn(toolClass, tool.className)}
          title={tool.title}
          // The selection is lost the moment the button takes focus, and
          // execCommand works on the selection.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onRun(tool)}
        >
          {tool.label}
        </button>
      ))}
    </div>
  )
}

/** The clipboard as allowlisted HTML; plain text escaped, newlines kept. */
function pastedHtml(clipboard: DataTransfer): string {
  const asHtml = clipboard.getData('text/html')
  if (asHtml !== '') return sanitizeRichText(asHtml)

  const escaped = clipboard
    .getData('text/plain')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/\n/g, '<br>')
  return sanitizeRichText(escaped)
}
