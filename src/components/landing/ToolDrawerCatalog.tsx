import { Link } from "react-router-dom";
import { allTools, categories, totalTools, type Category } from "@/lib/tools-catalog";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";

// Derived once from the synced manifest so the fact line can never go stale.
const NETWORK_COUNT = allTools.filter((t) => t.requiresNetwork).length;
const OFFLINE_COUNT = allTools.length - NETWORK_COUNT;
const BETA_COUNT = allTools.filter((t) => t.beta).length;

// Tonal chip per category color token from the manifest mapping.
const CATEGORY_TONES: Record<
  Category["color"],
  { background: string; color: string }
> = {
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
 * at /tools; this section keeps only the heading, the derived fact line,
 * one tile per category linking into the filtered catalog, and a single
 * call to action. The section keeps id="catalog" with tabIndex -1 so the
 * hero and any hash links that target #catalog keep landing here.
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
            The same grid as the app, synced tool by tool. Open the full catalog to search
            every tile and see what each one does.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-on-surface-variant">
            <span className="tabular-nums">{categories.length}</span> categories,{" "}
            <span className="tabular-nums">{OFFLINE_COUNT}</span> fully offline,{" "}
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
        <div className="mt-8 grid grid-cols-[repeat(2,minmax(0,1fr))] gap-3 sm:grid-cols-[repeat(3,minmax(0,1fr))]">
          {categories.map((cat) => (
            <Link
              key={cat.id}
              to={`/tools?cat=${cat.id}`}
              className="group flex min-h-[108px] min-w-0 flex-col rounded-[24px] bg-surface-container-low p-4 text-left text-on-surface no-underline transition-[background-color,border-radius,transform] duration-200 hover:bg-surface-container active:rounded-[16px] active:bg-surface-container-high active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-offset-[-3px]"
            >
              <span
                className="grid h-10 w-10 shrink-0 place-items-center rounded-[16px] transition-[border-radius] duration-200 group-active:rounded-[12px] motion-reduce:transition-none"
                style={CATEGORY_TONES[cat.color]}
              >
                <Symbol name={cat.icon} size={20} />
              </span>
              <span className="mt-auto min-w-0 pt-3">
                <span className="block line-clamp-2 text-[15px] font-semibold leading-5 tracking-[-0.01em]">
                  {cat.name}
                </span>
                <span className="mt-1 block text-xs leading-4 text-on-surface-variant">
                  <span className="tabular-nums">{cat.tools.length}</span>{" "}
                  {cat.tools.length === 1 ? "tool" : "tools"}
                </span>
              </span>
            </Link>
          ))}
        </div>

        <div className="mt-6">
          <Link
            to="/tools"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold no-underline transition-[transform,border-radius,filter] duration-150 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-offset-[-3px] [@media(hover:hover)]:hover:brightness-[1.06]"
            style={{
              background: "hsl(var(--md-primary))",
              color: "hsl(var(--md-on-primary))",
            }}
          >
            <span className="tabular-nums">Browse all {totalTools} tools</span>
            <Symbol name="arrow_forward" size={18} />
          </Link>
        </div>
      </ExpressiveReveal>
    </section>
  );
}

export default ToolDrawerCatalog;
