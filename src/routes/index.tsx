import { createFileRoute, Link } from '@tanstack/react-router'
import { HeroPhoto } from '~/components/hero-photo'
import { Page, ProductsIcon, WRAP } from '~/components/layout'
import { ProductCard } from '~/components/product-card'
import { Button } from '~/components/ui/button'
import { listProducts } from '~/lib/server/products/queries'

/**
 * Products only, no categories: the home page has no category nav of its own
 * any more (the chip row under the hero was a second copy of the catalogue's),
 * so there is nothing here to feed with them.
 */
export const Route = createFileRoute('/')({
  loader: async () => ({
    products: await listProducts({ data: {} }),
  }),
  component: Home,
})

/** Products featured on the home page; the rest are one tap away on /products. */
const FEATURED_COUNT_MAX = 8

function Home() {
  const { products } = Route.useLoaderData()
  const featured = products.slice(0, FEATURED_COUNT_MAX)

  return (
    <Page>
      {/*
        The band directly under the white header, carrying the shop's own
        photograph: it gives the shop a front door instead of dropping straight
        into a product grid. Dark, because the photograph is a black board shot
        in a dim room, and the copy flips with it (hence the inverted
        selection). Taller than the copy alone needs (about 390px) from 700px,
        so the band reads as a picture with words on it rather than a heading
        with a backdrop.
      */}
      <section className="relative isolate overflow-hidden bg-ink pt-11 pb-10 text-white selection:bg-white selection:text-ink md:min-h-130 md:pt-19 md:pb-17 2xl:min-h-140 2xl:pt-24 2xl:pb-22">
        <HeroPhoto />

        <div className={WRAP}>
          {/*
            Caps the text column inside the ordinary centred wrap, rather than
            by narrowing the wrap itself: overriding its max-width and padding
            to push the copy left subtracts the padding from the max-width, and
            on a wide monitor that left about 200px of usable column, every line
            breaking to one word.
          */}
          <div className="max-w-155">
            {/*
              The shop is the brand here, not the labels it stocks. The eyebrow
              and lede stay to what the shop can actually stand behind — where
              it is and where it delivers — rather than a supplier's founding
              year or a claim about distribution rights.
            */}
            {/* The red is lightened for this ground: the token carries on white, but
                here it lands at about 4.1:1, under the 4.5:1 that 12px
                uppercase needs. */}
            <p className="mb-3.5 text-xs tracking-caps text-brand-light uppercase">Улаанбаатар</p>
            <h1 className="mb-3.5 text-6xl leading-tighter tracking-tighter md:text-8xl 2xl:text-9xl">
              Three33
              {/* Second line, set back: the Mongolian word is the local half
                  of the name. Muted greys are chosen against paper and drop
                  under 3:1 on black, so this is white at reduced alpha. */}
              <span className="block text-white/62">Barber</span>
            </h1>
            {/*
              Set as three lines rather than one wrapping paragraph: they are
              three separate claims, and at this measure the browser broke them
              mid-claim, which read as a sentence that had run long rather than
              as a tagline. The longest is 24 characters, so the explicit breaks
              still fit a 375px phone without wrapping again.
            */}
            {/* A tagline, not a sentence of explanation: three short hard-broken
                lines at body size read as a caption someone had left under the
                name. From 1100px the h1 nearly doubles, and the tagline holding
                at 16px beside it stops reading as the second line of the
                statement. */}
            <p className="max-w-[44ch] text-lg leading-normal text-white/78 2xl:text-xl">
              Authentic products.
              <br />
              Modern grooming.
              <br />
              Timeless barber culture.
            </p>
            {/*
              Stacked and full-width on a phone: laid out in a row the buttons
              came to 332px against a 327px column, a five-pixel overflow that
              wrapped the second onto its own line. From 700px each shrinks to
              its label.

              Black is the primary action everywhere on the site so red can
              stay reserved for state; on a black band the way to keep that
              arrangement is to invert the button, not reach for the red.
            */}
            <div className="mt-6.5 flex flex-col gap-2.5 md:flex-row">
              <Button asChild variant="light" className="hover:bg-border md:w-auto">
                <Link to="/products">
                  <ProductsIcon />
                  Бүтээгдэхүүн үзэх
                </Link>
              </Button>
              {/* <Link
                to="/products"
                search={{ category: 'styling' }}
                className="btn btn--onDark"
              >
                Үс засалт
              </Link> */}
            </div>
          </div>
        </div>
      </section>

      <div className={WRAP}>
        <div className="flex items-baseline justify-between gap-3 pt-10 pb-4.5 lg:pt-16 lg:pb-7">
          {/* A section title, not a label: clearly bigger than the 14px card
              names under it, and well clear of the hero above. The short red
              rule reads it as the head of what follows rather than one more
              line above the grid. */}
          <h2 className="text-4xl tracking-tight after:mt-3 after:block after:h-0.75 after:w-10 after:bg-brand lg:text-6xl lg:after:mt-4 lg:after:w-12">
            Онцлох бүтээгдэхүүн
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-x-2.5 gap-y-3 pb-10 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-6 xl:grid-cols-4">
          {featured.map((product) => (
            <ProductCard key={product.slug} product={product} />
          ))}
        </div>
      </div>
    </Page>
  )
}
