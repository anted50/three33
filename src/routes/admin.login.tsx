import { useState } from 'react'
import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { requestAdminLogin, verifyAdminLogin } from '~/lib/server/admin/auth'
import { clearValidity, localizeValidity } from '~/lib/form-messages'
import { assert } from '~/lib/assert'
import { Alert } from '~/components/ui/alert'
import { Button } from '~/components/ui/button'
import { Card } from '~/components/ui/card'
import { Field, FieldLabel } from '~/components/ui/field'
import { Input } from '~/components/ui/input'
import { ChevronLeft } from '~/components/booking/icons'
import { Logo } from '~/components/logo'

/** The step's card: narrow, centred by its form, with the heading and its line above the fields. */
const CARD_CLASS = 'm-0 p-7.5'
const HEADING_CLASS = 'mb-1.5 text-2xl'
const INTRO_CLASS = 'mb-5.5 text-sm text-muted-foreground'

export const Route = createFileRoute('/admin/login')({
    component: AdminLogin,
})

/**
 * Two steps: ask for the email, then for the code sent to it. Each step is
 * its own component, so switching steps unmounts one form and mounts the
 * other: a fresh DOM node, never the last step's input reused with its typed
 * value (two <form>s in the same slot of one component used to be reconciled
 * into one, carrying a half-typed code into the email field).
 */
function AdminLogin() {
    // Empty until a code has been sent; then the address it was sent to.
    const [email, setEmail] = useState('')

    return (
        <div className="flex min-h-dvh flex-col bg-white lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <BoardPhoto />
            <div className="flex flex-1 flex-col px-6 pt-4 pb-10 lg:pt-6">
                {/* Out of admin, for anyone who came here by mistake from
                    the shop's menu. */}
                <Link
                    to="/products"
                    className="-ml-2 inline-flex min-h-11 items-center gap-1 self-start rounded-md px-2 text-sm text-muted-foreground transition-colors hover:text-ink"
                >
                    <ChevronLeft />
                    Дэлгүүр рүү буцах
                </Link>
                <div className="flex flex-1 items-start justify-center pt-4 lg:items-center lg:pt-0">
                    {email === '' ? (
                        <EmailStep onCodeSent={setEmail} />
                    ) : (
                        <CodeStep
                            email={email}
                            onUseDifferentEmail={() => setEmail('')}
                        />
                    )}
                </div>
            </div>
        </div>
    )
}

/**
 * The link page's "ROAD TO BARBER" board, so the sign-in is plainly the
 * shop's. Its lettering runs edge to edge, so the sides are never cut: on
 * a phone a 16:9 band taken from the top, where the lettering is; from
 * 900px the whole 4:3 photo heads a dark column and fades into it, the mark
 * at the column's foot. Decorative: the form says what the page is.
 */
function BoardPhoto() {
    return (
        <div className="relative bg-ink lg:overflow-hidden" aria-hidden="true">
            {/* The fade is on the photo's own box, so its foot melts into the
                column's ink rather than ending on a hard line. */}
            <div className="relative aspect-video overflow-hidden after:absolute after:inset-0 after:bg-linear-to-b after:from-night/10 after:via-transparent after:via-45% after:to-ink lg:aspect-4/3">
                <img
                    src="/hero-road-to-barber-1200.webp"
                    srcSet="/hero-road-to-barber-760.webp 760w, /hero-road-to-barber-1200.webp 1200w, /hero-road-to-barber-1920.webp 1920w"
                    sizes="(min-width: 900px) 60vw, 100vw"
                    width={1200}
                    height={900}
                    alt=""
                    className="block size-full object-cover object-top brightness-125 contrast-106"
                    decoding="async"
                />
            </div>
            <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 px-6 pb-5 text-white lg:px-12 lg:pb-12">
                <Logo className="h-4.5 w-auto lg:h-6" />
                <span className="text-xs tracking-caps text-brand-light uppercase">Админ</span>
            </div>
        </div>
    )
}

function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'Алдаа гарлаа'
}

function EmailStep({ onCodeSent }: { onCodeSent: (email: string) => void }) {
    const [error, setError] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)

    async function sendCode(form: HTMLFormElement) {
        const email = String(new FormData(form).get('email') ?? '')
            .trim()
            .toLowerCase()
        // The field is required, so the browser stops an empty submit first.
        if (email === '') return

        setBusy(true)
        setError(null)
        try {
            await requestAdminLogin({ data: { email } })
        } catch (err) {
            setError(errorMessage(err))
            setBusy(false)
            return
        }
        onCodeSent(email)
    }

    return (
        <form
            className="w-full max-w-95"
            onInvalidCapture={localizeValidity}
            onInput={clearValidity}
            onSubmit={(event) => {
                event.preventDefault()
                if (busy) return
                void sendCode(event.currentTarget)
            }}
        >
            <Card className={CARD_CLASS}>
                <h1 className={HEADING_CLASS}>Админ нэвтрэлт</h1>
                <p className={INTRO_CLASS}>
                    Имэйл хаягаа оруулбал 6 оронтой код илгээнэ.
                </p>

                <Field>
                    <FieldLabel>Имэйл</FieldLabel>
                    <Input
                        name="email"
                        type="email"
                        autoFocus
                        required
                        autoComplete="email"
                    />
                </Field>

                {error && <Alert className="mb-3">{error}</Alert>}

                <Button type="submit" disabled={busy}>
                    {busy ? 'Илгээж байна…' : 'Код авах'}
                </Button>
            </Card>
        </form>
    )
}

function CodeStep({
    email,
    onUseDifferentEmail,
}: {
    email: string
    onUseDifferentEmail: () => void
}) {
    assert(email !== '', 'the code step needs the address the code went to')
    const navigate = useNavigate()
    const router = useRouter()
    const [error, setError] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)
    // Bumped on every failed attempt and used as the field's key below, so a
    // wrong code doesn't just sit there under the error message: React
    // remounts the field fresh.
    const [codeAttempt, setCodeAttempt] = useState(0)

    function fail(message: string) {
        setError(message)
        setBusy(false)
        setCodeAttempt((attempt) => attempt + 1)
    }

    async function verify(form: HTMLFormElement) {
        const code = String(new FormData(form).get('code') ?? '').trim()

        setError(null)
        setBusy(true)
        try {
            const result = await verifyAdminLogin({ data: { email, code } })
            if (!result.ok) {
                fail(result.error ?? 'Алдаа гарлаа')
                return
            }
            // Busy stays on: the page is about to leave for the dashboard.
            await router.invalidate()
            await navigate({ to: '/admin' })
        } catch (err) {
            fail(errorMessage(err))
        }
    }

    return (
        <form
            className="w-full max-w-95"
            onInvalidCapture={localizeValidity}
            onInput={clearValidity}
            onSubmit={(event) => {
                event.preventDefault()
                if (busy) return
                void verify(event.currentTarget)
            }}
        >
            <Card className={CARD_CLASS}>
                <h1 className={HEADING_CLASS}>Код баталгаажуулах</h1>
                <p className={INTRO_CLASS}>
                    {email} рүү илгээсэн 6 оронтой кодыг оруулна уу.
                </p>

                <CodeField key={codeAttempt} />

                {error && <Alert className="mb-3">{error}</Alert>}

                <Button type="submit" disabled={busy}>
                    {busy ? 'Шалгаж байна…' : 'Нэвтрэх'}
                </Button>

                <Button
                    type="button"
                    variant="link"
                    className="mt-3 pt-1.5 text-xs text-muted-foreground"
                    disabled={busy}
                    onClick={onUseDifferentEmail}
                >
                    Өөр имэйл ашиглах
                </Button>
            </Card>
        </form>
    )
}

function CodeField() {
    return (
        <Field>
            <FieldLabel>Код</FieldLabel>
            <Input
                name="code"
                type="tel"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                autoFocus
                required
                autoComplete="one-time-code"
            />
        </Field>
    )
}
