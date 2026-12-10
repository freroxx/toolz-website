import { Link } from "react-router-dom";
import { appManifest } from "@/lib/tools-catalog";
import SkinIcon from "@/components/theme/SkinIcon";
import { useSkin } from "@/components/theme/skin-context";

export function ColophonFooter() {
  const { activeSkin } = useSkin();
  return (
    <footer
      className="border-t"
      style={{
        background: "hsl(var(--md-surface-container-lowest))",
        borderColor: "hsl(var(--md-outline-variant) / 0.35)",
      }}
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          <SkinIcon skin={activeSkin} size={28} />
          <div className="min-w-0 text-xs leading-relaxed text-on-surface-variant">
            <span className="font-semibold text-on-surface">Toolz</span> v{appManifest.app.versionName}{" "}
            ({appManifest.app.license}) · {appManifest.toolCount} dashboard tools
          </div>
        </div>

        <nav aria-label="Footer links" className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-2 text-xs font-medium text-on-surface-variant">
          <Link to="/downloads" className="inline-flex min-h-[44px] items-center rounded-full px-3 transition-colors active:text-on-surface [@media(hover:hover)]:hover:text-on-surface no-underline">Downloads</Link>
          <Link to="/spec" className="inline-flex min-h-[44px] items-center rounded-full px-3 transition-colors active:text-on-surface [@media(hover:hover)]:hover:text-on-surface no-underline">Phone specs</Link>
          <Link to="/news" className="inline-flex min-h-[44px] items-center rounded-full px-3 transition-colors active:text-on-surface [@media(hover:hover)]:hover:text-on-surface no-underline">News</Link>
          <Link to="/docs" className="inline-flex min-h-[44px] items-center rounded-full px-3 transition-colors active:text-on-surface [@media(hover:hover)]:hover:text-on-surface no-underline">Docs</Link>
          <Link to="/privacy" className="inline-flex min-h-[44px] items-center rounded-full px-3 transition-colors active:text-on-surface [@media(hover:hover)]:hover:text-on-surface no-underline">Privacy</Link>
          <Link to="/security" className="inline-flex min-h-[44px] items-center rounded-full px-3 transition-colors active:text-on-surface [@media(hover:hover)]:hover:text-on-surface no-underline">Security</Link>
          <Link to="/cookies" className="inline-flex min-h-[44px] items-center rounded-full px-3 transition-colors active:text-on-surface [@media(hover:hover)]:hover:text-on-surface no-underline">Cookie policy</Link>
          <a href="https://github.com/freroxx/toolz" target="_blank" rel="noopener noreferrer" aria-label="GitHub (opens in a new tab)" className="inline-flex min-h-[44px] items-center rounded-full px-3 transition-colors active:text-on-surface [@media(hover:hover)]:hover:text-on-surface no-underline">
            GitHub
          </a>
          <a href="https://discord.gg/aAswRUerwh" target="_blank" rel="noopener noreferrer" aria-label="Discord (opens in a new tab)" className="inline-flex min-h-[44px] items-center rounded-full px-3 transition-colors active:text-on-surface [@media(hover:hover)]:hover:text-on-surface no-underline">
            Discord
          </a>
          <a href="/api/news-rss" className="inline-flex min-h-[44px] items-center rounded-full px-3 transition-colors active:text-on-surface [@media(hover:hover)]:hover:text-on-surface no-underline">
            RSS
          </a>
        </nav>
      </div>
    </footer>
  );
}

export default ColophonFooter;
