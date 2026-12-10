import { useEffect } from "react";
import { Link } from "react-router-dom";
import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";

const LINK_CLASS =
  "break-words rounded-sm font-medium text-primary-ink underline decoration-primary/40 underline-offset-[3px] transition-[color,text-decoration-color] duration-150 [@media(hover:hover)]:hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none";
const PILL_LINK_CLASS =
  "inline-flex min-h-[44px] items-center rounded-full px-4 text-sm font-medium text-primary-ink no-underline transition-colors duration-150 active:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [@media(hover:hover)]:hover:bg-surface-container motion-reduce:transition-none";
const H2_CLASS =
  "scroll-mt-24 font-display text-balance text-[21px] font-bold leading-snug tracking-tight text-on-surface sm:text-2xl";
const P_CLASS =
  "max-w-[68ch] break-words text-pretty leading-[1.7] text-on-surface-variant";
const CODE_CLASS =
  "rounded-md border border-outline-variant/30 bg-surface-container-highest px-1.5 py-0.5 font-mono text-[0.85em] [overflow-wrap:anywhere]";

export function CookiePolicy() {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="min-h-screen w-full bg-surface font-sans text-on-surface">
      <ControlRailNav />

      <main id="main-content" className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 lg:py-16">
        <article className="rounded-[24px] border border-outline-variant/50 bg-surface-container-low px-5 py-8 sm:rounded-[28px] sm:p-10">
          <h1 className="text-balance font-display text-3xl font-extrabold leading-tight tracking-tight text-on-surface sm:text-4xl">
            Cookie Policy
          </h1>

          <div className="mt-4 inline-flex max-w-full flex-wrap items-baseline gap-x-1.5 rounded-full border border-outline-variant/50 bg-surface-container px-4 py-2 text-xs leading-relaxed text-on-surface-variant">
            <span>Last updated 2026-12-10 · This page covers this website only</span>
          </div>

          <div className="mt-6 grid min-w-0 gap-4 text-[15px] leading-[1.7] sm:mt-8 sm:text-base">
            <section aria-labelledby="cookies-quick-summary" className="grid gap-4">
              <h2 id="cookies-quick-summary" className={H2_CLASS}>
                Quick summary
              </h2>
              <p className={P_CLASS}>
                This site does not use advertising cookies, tracking pixels provided by
                advertisers, or cross-site tracking. The only cookies this site sets are two
                strictly necessary admin-session cookies, and each is set only when an admin
                signs in to manage news or skins. Separately, the site stores a few appearance
                preferences in your browser, and it uses first-party Vercel Analytics and
                Vercel Speed Insights to count page views and measure page performance.
              </p>
            </section>

            <section aria-labelledby="cookies-what-is-stored" className="grid gap-4">
              <h2 id="cookies-what-is-stored" className={H2_CLASS}>
                What is stored on your device
              </h2>
              <p className={P_CLASS}>
                The table below lists every cookie and browser-storage item this site uses.
                Appearance preferences live in local storage, which has no built-in expiry; they
                stay on this device until you clear site data (see{" "}
                <a href="#cookies-clear" className={LINK_CLASS}>
                  How to clear or block storage
                </a>
                ).
              </p>

              <div className="min-w-0 overflow-x-auto rounded-[16px] border border-outline-variant/50 [scrollbar-width:thin]">
                <table className="w-full border-collapse text-left text-[13px] leading-relaxed text-on-surface-variant [font-variant-numeric:tabular-nums] sm:text-sm">
                  <thead>
                    <tr className="border-b border-outline-variant/50 bg-surface-container-highest">
                      <th scope="col" className="bg-surface-container-highest px-3.5 py-2.5 align-top font-semibold text-on-surface">
                        Stored item
                      </th>
                      <th scope="col" className="border-l border-outline-variant/30 bg-surface-container-highest px-3.5 py-2.5 align-top font-semibold text-on-surface">
                        What it holds
                      </th>
                      <th scope="col" className="border-l border-outline-variant/30 bg-surface-container-highest px-3.5 py-2.5 align-top font-semibold text-on-surface">
                        Why, and when it is set
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-t border-outline-variant/30">
                      <td className="break-words px-3.5 py-2.5 align-top">
                        <code className={CODE_CLASS}>news_admin_session</code> (cookie)
                      </td>
                      <td className="break-words border-l border-outline-variant/30 px-3.5 py-2.5 align-top">
                        A random session identifier plus its signature — not your password.
                        HttpOnly, SameSite=Strict, Path=/, and Secure on the production (HTTPS)
                        site. Expires 6 hours after sign-in and is cleared on sign-out.
                      </td>
                      <td className="break-words border-l border-outline-variant/30 px-3.5 py-2.5 align-top">
                        Strictly necessary. Keeps a news admin signed in. Set only when an admin
                        signs in at the news admin page; ordinary visitors never receive it.
                      </td>
                    </tr>
                    <tr className="border-t border-outline-variant/30">
                      <td className="break-words px-3.5 py-2.5 align-top">
                        <code className={CODE_CLASS}>skins_admin_session</code> (cookie)
                      </td>
                      <td className="break-words border-l border-outline-variant/30 px-3.5 py-2.5 align-top">
                        Same form as above: a random session identifier plus its signature, not
                        your password. HttpOnly, SameSite=Strict, Path=/, Secure in production,
                        6-hour expiry, cleared on sign-out.
                      </td>
                      <td className="break-words border-l border-outline-variant/30 px-3.5 py-2.5 align-top">
                        Strictly necessary. Keeps a skins admin signed in. Set only when an admin
                        signs in at the skins admin page; ordinary visitors never receive it.
                      </td>
                    </tr>
                    <tr className="border-t border-outline-variant/30">
                      <td className="break-words px-3.5 py-2.5 align-top">
                        <code className={CODE_CLASS}>toolz-site-skin</code> (local storage)
                      </td>
                      <td className="break-words border-l border-outline-variant/30 px-3.5 py-2.5 align-top">
                        The identifier of the skin (visual theme) you selected on this site.
                      </td>
                      <td className="break-words border-l border-outline-variant/30 px-3.5 py-2.5 align-top">
                        Functional. Restores your skin choice on your next visit.
                      </td>
                    </tr>
                    <tr className="border-t border-outline-variant/30">
                      <td className="break-words px-3.5 py-2.5 align-top">
                        <code className={CODE_CLASS}>toolz-site-skin-mode</code> (local storage)
                      </td>
                      <td className="break-words border-l border-outline-variant/30 px-3.5 py-2.5 align-top">
                        The light, dark, or system mode stored beside your last selected skin.
                      </td>
                      <td className="break-words border-l border-outline-variant/30 px-3.5 py-2.5 align-top">
                        Functional. Restores that mode, together with the skin above.
                      </td>
                    </tr>
                    <tr className="border-t border-outline-variant/30">
                      <td className="break-words px-3.5 py-2.5 align-top">
                        <code className={CODE_CLASS}>toolz-theme-mode-pref</code> (local storage)
                      </td>
                      <td className="break-words border-l border-outline-variant/30 px-3.5 py-2.5 align-top">
                        Your explicit theme-mode preference: light, dark, or system.
                      </td>
                      <td className="break-words border-l border-outline-variant/30 px-3.5 py-2.5 align-top">
                        Functional. Lets your explicit light/dark choice win over the selected
                        skin&apos;s own mode.
                      </td>
                    </tr>
                    <tr className="border-t border-outline-variant/30">
                      <td className="break-words px-3.5 py-2.5 align-top">
                        <code className={CODE_CLASS}>toolz-site-skin-theme-color</code> (local storage)
                      </td>
                      <td className="break-words border-l border-outline-variant/30 px-3.5 py-2.5 align-top">
                        The browser-chrome colour cached for your selected skin.
                      </td>
                      <td className="break-words border-l border-outline-variant/30 px-3.5 py-2.5 align-top">
                        Functional. Lets the site apply the right chrome colour immediately on
                        the next load, without a flash of the wrong colour.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <p className={P_CLASS}>
                Our code stores nothing else in local storage or session storage, and it does not
                read cookies from JavaScript — the admin cookies are HttpOnly, so only this
                site&apos;s servers can read them. Data the pages fetch (news, skins, specs,
                releases) is held in memory while a page is open and is not persisted to browser
                storage.
              </p>
            </section>

            <section aria-labelledby="cookies-admin" className="grid gap-4">
              <h2 id="cookies-admin" className={H2_CLASS}>
                The admin cookies, in detail
              </h2>
              <p className={P_CLASS}>
                Both cookies contain only an opaque, random session identifier and a signature
                over it. The signed-in session itself is kept on our servers, not in your
                browser, and the password you type at sign-in is never stored in a cookie. The
                news cookie (<code className={CODE_CLASS}>news_admin_session</code>) is set by
                the news admin sign-in and the skins cookie (
                <code className={CODE_CLASS}>skins_admin_session</code>) by the skins admin
                sign-in; they are separate, so signing in to one does not sign you in to the
                other. Both expire 6 hours after sign-in, and signing out clears the cookie and
                ends the server-side session.
              </p>
            </section>

            <section aria-labelledby="cookies-analytics" className="grid gap-4">
              <h2 id="cookies-analytics" className={H2_CLASS}>
                Analytics and performance measurement
              </h2>
              <p className={P_CLASS}>
                We use Vercel Web Analytics to count page views for this site. It records page
                views automatically; our code does not send it any custom events, and neither
                analytics tool is given a user identifier by this site. We also use Vercel Speed
                Insights, which automatically records web-vitals performance measurements for
                the pages you visit, so we can see how quickly pages load and render.
              </p>
              <p className={P_CLASS}>
                In production these tools load their scripts from this site&apos;s own{" "}
                <code className={CODE_CLASS}>/_vercel/</code> path, served by our hosting
                provider, Vercel. The packages installed in this site do not set cookies or
                write to browser storage themselves; they load those hosted scripts. We do not
                use either tool for advertising, cross-site profiling, or selling data. As with
                any first-party measurement, each request still goes to our host, so Vercel
                receives the usual request details described under{" "}
                <a href="#cookies-hosting" className={LINK_CLASS}>
                  Hosting
                </a>{" "}
                below.
              </p>
            </section>

            <section aria-labelledby="cookies-third-party" className="grid gap-4">
              <h2 id="cookies-third-party" className={H2_CLASS}>
                Requests to other services
              </h2>
              <p className={P_CLASS}>
                Some features make requests beyond this site. A normal request of that kind
                reveals your IP address, user agent, and what was requested to the service
                receiving it, under that service&apos;s own policies:
              </p>
              <ul className="grid max-w-[72ch] gap-1.5">
                <li className="flex gap-2.5 leading-relaxed text-on-surface-variant">
                  <span aria-hidden="true" className="mt-[0.62em] h-1.5 w-1.5 shrink-0 rounded-full bg-on-surface-variant/70" />
                  <span className="min-w-0">
                    <strong className="font-semibold text-on-surface">GitHub (downloads).</strong>{" "}
                    The downloads pages load release information through this site&apos;s own{" "}
                    <code className={CODE_CLASS}>/api/releases</code> endpoint, which asks
                    GitHub from our servers; if that fails, the browser falls back to asking{" "}
                    <code className={CODE_CLASS}>api.github.com</code> directly. The update
                    manifest used by the downloads features is fetched from{" "}
                    <code className={CODE_CLASS}>raw.githubusercontent.com</code>. When your
                    browser makes those direct requests, GitHub receives them.
                  </span>
                </li>
                <li className="flex gap-2.5 leading-relaxed text-on-surface-variant">
                  <span aria-hidden="true" className="mt-[0.62em] h-1.5 w-1.5 shrink-0 rounded-full bg-on-surface-variant/70" />
                  <span className="min-w-0">
                    <strong className="font-semibold text-on-surface">GSMArena (phone specs).</strong>{" "}
                    Device images in the specs catalog load in your browser from{" "}
                    <code className={CODE_CLASS}>fdn2.gsmarena.com</code>, so GSMArena receives
                    a normal image request for each picture shown.
                  </span>
                </li>
                <li className="flex gap-2.5 leading-relaxed text-on-surface-variant">
                  <span aria-hidden="true" className="mt-[0.62em] h-1.5 w-1.5 shrink-0 rounded-full bg-on-surface-variant/70" />
                  <span className="min-w-0">
                    <strong className="font-semibold text-on-surface">ImgBB image hosting.</strong>{" "}
                    Some news and documentation images are hosted on{" "}
                    <code className={CODE_CLASS}>i.ibb.co</code>. When a page containing one is
                    displayed, your browser loads the image from that host.
                  </span>
                </li>
                <li className="flex gap-2.5 leading-relaxed text-on-surface-variant">
                  <span aria-hidden="true" className="mt-[0.62em] h-1.5 w-1.5 shrink-0 rounded-full bg-on-surface-variant/70" />
                  <span className="min-w-0">
                    <strong className="font-semibold text-on-surface">Fonts and icons.</strong>{" "}
                    Fonts and icons are served from this site itself. This site does not load
                    Google Fonts or other third-party font services.
                  </span>
                </li>
                <li className="flex gap-2.5 leading-relaxed text-on-surface-variant">
                  <span aria-hidden="true" className="mt-[0.62em] h-1.5 w-1.5 shrink-0 rounded-full bg-on-surface-variant/70" />
                  <span className="min-w-0">
                    <strong className="font-semibold text-on-surface">Outbound links.</strong>{" "}
                    Links to GitHub and Discord in the footer leave this site only when you
                    follow them; nothing is sent to those services before you click.
                  </span>
                </li>
              </ul>
            </section>

            <section aria-labelledby="cookies-hosting" className="grid gap-4">
              <h2 id="cookies-hosting" className={H2_CLASS}>
                Hosting
              </h2>
              <p className={P_CLASS}>
                This website is hosted by Vercel. Like any web host, Vercel receives and
                processes standard request information — such as your IP address, user agent,
                the page or file requested, and the time of the request — to serve the site,
                keep it secure, and produce the request logs and measurements described above.
                We make no claim in this policy about how long Vercel retains those logs;
                Vercel&apos;s own terms and policies govern what it keeps.
              </p>
            </section>

            <section aria-labelledby="cookies-clear" className="grid gap-4">
              <h2 id="cookies-clear" className={H2_CLASS}>
                How to clear or block storage
              </h2>
              <p className={P_CLASS}>
                Use your browser&apos;s site-data or cookie settings for this site to remove the
                items in the table above. Clearing them signs out any admin session and resets
                your skin and theme choices to the defaults on your next visit; the site itself
                remains readable. If you block cookies, an admin sign-in cannot persist, because
                the session cookie is required to stay signed in. If local storage is unavailable
                (for example in a private-browsing window), appearance choices still apply for
                that visit but may not be remembered afterwards. Content- or script-blocking
                browser tools can also prevent the Vercel analytics and performance scripts from
                loading at all.
              </p>
            </section>

            <section aria-labelledby="cookies-changes" className="grid gap-4">
              <h2 id="cookies-changes" className={H2_CLASS}>
                Changes to this policy
              </h2>
              <p className={P_CLASS}>
                If this site starts using a new cookie, storage item, or measurement tool, we
                will update this page and its &ldquo;Last updated&rdquo; date before the change
                takes effect.
              </p>
            </section>

            <section aria-labelledby="cookies-related" className="grid gap-4">
              <h2 id="cookies-related" className={H2_CLASS}>
                Related policies and contact
              </h2>
              <p className={P_CLASS}>
                This cookie policy covers this website only. The Toolz Android app&apos;s privacy
                and security practices are described in the{" "}
                <Link to="/privacy" className={LINK_CLASS}>
                  Privacy Policy
                </Link>{" "}
                and the{" "}
                <Link to="/security" className={LINK_CLASS}>
                  Security Policy
                </Link>
                , which are published with the app.
              </p>
              <p className={P_CLASS}>
                Questions about this page? Email{" "}
                <a href="mailto:frerox.toolz@gmail.com" className={LINK_CLASS}>
                  frerox.toolz@gmail.com
                </a>
                .
              </p>
              <div className="flex flex-wrap gap-1">
                <Link to="/privacy" className={PILL_LINK_CLASS}>
                  Privacy Policy (Android app)
                </Link>
                <Link to="/security" className={PILL_LINK_CLASS}>
                  Security Policy (Android app)
                </Link>
                <a href="mailto:frerox.toolz@gmail.com" className={PILL_LINK_CLASS}>
                  Email us
                </a>
              </div>
            </section>
          </div>
        </article>
      </main>

      <ColophonFooter />
    </div>
  );
}

export default CookiePolicy;
