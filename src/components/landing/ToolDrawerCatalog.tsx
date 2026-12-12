import { Link } from "react-router-dom";
import { allTools, categories, totalTools, type Category } from "@/lib/tools-catalog";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";

// Derived once from the synced manifest so the fact line can never go stale.
const NETWORK_COUNT = allTools.filter((t) => t.requiresNetwork).length;
const OFFLINE_COUNT = allTools.length - NETWORK_COUNT;
const BETA_COUNT = allTools.filter((t) => t.beta).length;

// Tonal chip per category color token from the manifest mapping.
const CATEGORY_TONES: Record<Category["color"], { background: string; color: string }> = {
  primary: {
    background: "hsl(var(--md-primary-container))",
    color: "hsl(var(--md-on-primary-container))",
  },
  secondary: {
    background: "hsl(var(--md-secondary-container))",
    color: "hsl(var(--md-on-secondary-container))",
  },
  tertiary: {
    background: "hsl(var(--md-tertiary-container))",
    color: "hsl(var(--md-on-tertiary-container))",
  },
};

/**
 * Slim landing teaser for the catalog. The full searchable directory lives
 * at /tools; this section is an expressive category showcase: one large
 * tappable tonal row per category (48px tonal icon chip by category color,
 * category name, the first real tool names as examples, and the derived
 * tool count as plain tabular text) linking into the filtered catalog.
 * The section keeps id="catalog" with tabIndex -1 so the hero and any hash
 * links that target #catalog keep landing here. Rows step one tonal level
 * on hover and morph their corners while pressed, so the filled CTA below
 * the list remains the single accent in this section.
 */
export function ToolDrawerCatalog() {
  return (
    <section
      id="catalog"
      tabIndex={-1}
      aria-labelledby="catalog-heading"
      className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 focus:outline-none sm:px-6 lg:py-24"
    >
      <ExpressiveReveal>
        <div>
          <h2
            id="catalog-heading"
            className="text-balance text-3xl font-extrabold leading-tight tracking-tight text-on-surface sm:text-4xl"
          >
            <span className="tabular-nums text-primary-ink">{totalTools}</span> tools, one
            dashboard.
          </h2>
          <p className="mt-3 max-w-2xl text-pretty text-base leading-relaxed text-on-surface-variant">
            The same catalog as the app, synced tool by tool and grouped the way the app groups
            it. Open a category to search its tools and see what each one does, whether it works
            offline, and whether it connects on tap.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-on-surface-variant">
            <span className="tabular-nums">{categories.length}</span> categories,{" "}
            <span className="tabular-nums">{OFFLINE_COUNT}</span> no network required to run,{" "}
            <span className="tabular-nums">{NETWORK_COUNT}</span> connect on tap
            {BETA_COUNT > 0 && (
              <>
                , <span className="tabular-nums">{BETA_COUNT}</span> in beta
              </>
            )}
            .
          </p>
        </div>
      </ExpressiveReveal>

      <ExpressiveReveal delay={0.05}>
        <ul className="mt-10 grid gap-3">
          {categories.map((cat) => {
            const examples = cat.tools.slice(0, 3).map((t) => t.name);
            const remaining = cat.tools.length - examples.length;
            const examplesText =
              remaining > 0
                ? `${examples.join(", ")}, and ${remaining} more`
                : examples.join(", ");
            return (
              <li key={cat.id} className="min-w-0">
                <Link
                  to={`/tools?cat=${cat.id}`}
                  className="group flex min-h-[64px] min-w-0 items-center gap-4 rounded-[24px] bg-surface-container-low px-4 py-3.5 text-left text-on-surface no-underline transition-[background-color,border-radius,transform] duration-200 active:scale-[0.99] active:rounded-[16px] active:bg-surface-container-high motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-offset-[-3px] sm:px-5 [@media(hover:hover)]:hover:bg-surface-container"
                >
                  <span
                    aria-hidden="true"
                    className="grid h-12 w-12 shrink-0 place-items-center rounded-[18px] transition-[border-radius] duration-200 group-active:rounded-[12px] motion-reduce:transition-none"
                    style={CATEGORY_TONES[cat.color]}
                  >
                    <Symbol name={cat.icon} size={24} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="m3-title-medium block truncate">{cat.name}</span>
                    <span className="m3-body-medium mt-1 block line-clamp-2 text-on-surface-variant">
                      {examplesText}
                    </span>
                  </span>
                  <span className="m3-label-large m3-label-large-emphasized shrink-0 tabular-nums text-on-surface-variant">
                    {cat.tools.length} {cat.tools.length === 1 ? "tool" : "tools"}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="mt-8">
          <Link
            to="/tools"
            className="m3-label-large m3-label-large-emphasized inline-flex min-h-[52px] items-center rounded-full px-6 py-3 no-underline transition-[transform,border-radius,filter] duration-150 active:scale-[0.97] active:rounded-[16px] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-offset-[-3px] [@media(hover:hover)]:hover:brightness-[1.06]"
            style={{
              background: "hsl(var(--md-primary))",
              color: "hsl(var(--md-on-primary))",
            }}
          >
            <span className="tabular-nums">Browse all {totalTools} tools</span>
          </Link>
        </div>
      </ExpressiveReveal>
    </section>
  );
}

export default ToolDrawerCatalog;
