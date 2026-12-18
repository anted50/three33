import { useState } from 'react'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { requestAdminLogin, verifyAdminLogin } from '~/lib/server/admin/auth'
import { clearValidity, localizeValidity } from '~/lib/form-messages'
import { assert } from '~/lib/assert'
import { Alert } from '~/components/ui/alert'
import { Button } from '~/components/ui/button'
import { Field, FieldLabel } from '~/components/ui/field'
import { Input } from '~/components/ui/input'
import { BoardPhoto } from '~/components/board-photo'
import { ChevronLeft } from '~/components/booking/icons'
import { Logo } from '~/components/logo'

/** A step on the dark band, card-free: a red caps title, a grey line, grey caps labels. */
const STEP_HEADING = 'mb-2 text-xs tracking-caps text-brand-light uppercase'
const STEP_INTRO = 'mb-7 text-sm leading-relaxed text-white/62'
const FIELD_LABEL = 'text-xs tracking-caps text-white/62 uppercase'

export const Route = createFileRoute('/admin/login')({
    component: AdminLogin,
})

/**
 * Wears the link page's look: the board photo, then (from the split, beside
 * it) the sign-in on the same dark band, white-framed field, white button.
 *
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
        <main
            data-admin-login
            className="flex min-h-dvh flex-col bg-ink text-white selection:bg-white selection:text-ink split:grid split:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
        >
            <div className="relative split:flex split:flex-col split:justify-end split:overflow-hidden">
                {/* Out of admin, for anyone who came here by mistake from
                    the shop's menu. */}
                <Link
                    to="/products"
                    className="absolute top-3 left-(--gutter) z-20 -ml-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm text-white/80 transition-colors hover:text-white split:top-6 split:left-8 split:lg:left-12"
                >
                    <ChevronLeft />
                    Дэлгүүр рүү буцах
                </Link>
                <BoardPhoto />
                <div className="relative mx-auto -mt-16 w-full max-w-130 px-(--gutter) split:mx-0 split:mt-0 split:max-w-none split:bg-linear-to-t split:from-ink split:from-40% split:to-transparent split:px-8 split:pt-24 split:pb-8 split:lg:px-12 split:lg:pb-12">
                    <Logo className="mb-4 h-4.5 w-auto split:h-6" />
                    <p className="text-5xl leading-tighter tracking-tighter split:text-7xl split:lg:text-8xl">
                        Three33 <span className="text-white/62">Admin</span>
                    </p>
                </div>
            </div>
            <section className="mx-auto flex w-full max-w-130 flex-col px-(--gutter) pt-8 pb-[calc(--spacing(8)+var(--safe-bottom))] split:max-w-110 split:justify-center split:pr-8 split:pl-0 split:lg:px-12">
                {email === '' ? (
                    <EmailStep onCodeSent={setEmail} />
                ) : (
                    <CodeStep
                        email={email}
                        onUseDifferentEmail={() => setEmail('')}
                    />
                )}
            </section>
        </main>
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
            className="w-full"
            onInvalidCapture={localizeValidity}
            onInput={clearValidity}
            onSubmit={(event) => {
                event.preventDefault()
                if (busy) return
                void sendCode(event.currentTarget)
            }}
        >
            <h1 className={STEP_HEADING}>Админ нэвтрэлт</h1>
            <p className={STEP_INTRO}>
                Имэйл хаягаа оруулбал 6 оронтой код илгээнэ.
            </p>

            <Field>
                <FieldLabel className={FIELD_LABEL}>Имэйл</FieldLabel>
                <Input
                    name="email"
                    type="email"
                    variant="dark"
                    autoFocus
                    required
                    autoComplete="email"
                />
            </Field>

            {error && <Alert className="mb-3">{error}</Alert>}

            <Button type="submit" variant="light" disabled={busy}>
                {busy ? 'Илгээж байна…' : 'Код авах'}
            </Button>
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
            // No router.invalidate() first: it re-ran /admin's session check
            // while still on this page, which then drew the admin shell around
            // the sign-in until the navigation landed. The navigation runs that
            // check itself. Replace, so Back does not return to the sign-in.
            await navigate({ to: '/admin', replace: true })
        } catch (err) {
            fail(errorMessage(err))
        }
    }

    return (
        <form
            className="w-full"
            onInvalidCapture={localizeValidity}
            onInput={clearValidity}
            onSubmit={(event) => {
                event.preventDefault()
                if (busy) return
                void verify(event.currentTarget)
            }}
        >
            <h1 className={STEP_HEADING}>Код баталгаажуулах</h1>
            <p className={STEP_INTRO}>
                {email} рүү илгээсэн 6 оронтой кодыг оруулна уу.
            </p>

            <CodeField key={codeAttempt} />

            {error && <Alert className="mb-3">{error}</Alert>}

            <Button type="submit" variant="light" disabled={busy}>
                {busy ? 'Шалгаж байна…' : 'Нэвтрэх'}
            </Button>

            <Button
                type="button"
                variant="link"
                className="mt-5 text-xs text-white/62 no-underline hover:text-white"
                disabled={busy}
                onClick={onUseDifferentEmail}
            >
                Өөр имэйл ашиглах
            </Button>
        </form>
    )
}

function CodeField() {
    return (
        <Field>
            <FieldLabel className={FIELD_LABEL}>Код</FieldLabel>
            <Input
                name="code"
                type="tel"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                variant="dark"
                autoFocus
                required
                autoComplete="one-time-code"
            />
        </Field>
    )
}
