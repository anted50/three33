import { Fragment } from "react";
import type { ReactNode } from "react";
import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "~/components/ui/breadcrumb";
import { SearchBox } from "./search-box";

/**
 * Steps kept on a phone. The first two, home and the catalogue, are the ones
 * people go back to. Anything deeper (a product's category) folds into "…":
 * with this few categories, few shoppers navigate by them.
 */
const KEPT_ON_PHONE = 2;

/**
 * The trail above a page: earlier steps as links in the muted grey, then the
 * page itself in ink, not a link, marked aria-current. Chevrons sit between
 * the steps.
 *
 * `trail` holds the links, in order from the home page. `current` is the
 * page's own name.
 *
 * The catalogue search bar comes with it on the listing (`withSearch`):
 * under the trail on a phone, beside it at the right from 900px (the header
 * has no field). A product page leaves it out: someone looking at one
 * product is past searching, and on a phone the field pushed the photo a
 * whole row down. On a phone
 * the trail stays on one line: steps past KEPT_ON_PHONE fold into
 * "…" (as shadcn's collapsed breadcrumb does), and a long current name is
 * cut with an ellipsis.
 *
 * A row of its own: big enough to read and tap, and set well apart from the
 * header above and the content below.
 */
export function Breadcrumbs({
  trail,
  current,
  withSearch,
}: {
  trail: ReactNode[];
  current: ReactNode;
  /** Required, so each page says whether it wants the catalogue search. */
  withSearch: boolean;
}) {
  const folds = trail.length > KEPT_ON_PHONE;

  return (
    <div className="lg:flex lg:items-center lg:justify-between lg:gap-8">
      <Breadcrumb className="pt-5 pb-6 max-sm:pt-3.5 max-sm:pb-4.5 lg:min-w-0 lg:pt-7 lg:pb-9">
        <BreadcrumbList>
          {trail.map((step, index) => {
            const folded = index >= KEPT_ON_PHONE;
            return (
              <Fragment key={index}>
                <BreadcrumbItem
                  className="max-sm:data-[folded=true]:hidden [&_a]:transition-colors [&_a:hover]:text-foreground"
                  data-folded={folded}
                >
                  {step}
                </BreadcrumbItem>
                <BreadcrumbSeparator
                  className="max-sm:data-[folded=true]:hidden"
                  data-folded={folded}
                />
                {folds && index === KEPT_ON_PHONE - 1 && (
                  <>
                    <BreadcrumbEllipsis className="sm:hidden" />
                    <BreadcrumbSeparator className="sm:hidden" />
                  </>
                )}
              </Fragment>
            );
          })}
          <BreadcrumbItem className="max-sm:min-w-0 max-sm:shrink">
            <BreadcrumbPage>{current}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      {/* Under the trail, full width, on a phone; from 900px in the
        trail's row, at the right, so it costs no row of its own. */}
      {withSearch && (
        <div className="-mt-1 mb-5 lg:my-0 lg:w-95 lg:flex-none">
          <SearchBox />
        </div>
      )}
    </div>
  );
}
