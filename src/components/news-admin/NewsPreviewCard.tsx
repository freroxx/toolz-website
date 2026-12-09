import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { NewsBody } from '@/components/news/NewsBody';
import type { NewsItem } from '@/lib/news-schema';
import { newsPriorityChipStyle } from '@/lib/newsStyle';

/** Phone-frame preview mimicking the Android M3 Expressive popup. */
export function NewsPreviewCard({ item }: { item: Partial<NewsItem> }) {
  return (
    <div className="mx-auto w-full min-w-0 max-w-sm rounded-[28px] border border-[hsl(var(--md-outline-variant)/0.6)] bg-[hsl(var(--md-surface-container-lowest))] p-3 shadow-lg sm:p-4">
      <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-[hsl(var(--md-on-surface)/0.25)]" aria-hidden="true" />
      <Card className="min-w-0 rounded-[24px] border-[hsl(var(--md-outline-variant)/0.5)] bg-[hsl(var(--md-surface-container-low))]">
        <div className="grid min-w-0 gap-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="rounded-full border-transparent capitalize" style={newsPriorityChipStyle(item.priority ?? 'info')}>{item.priority ?? 'info'}</Badge>
            {item.pinned ? <Badge variant="outline" className="rounded-full">Pinned</Badge> : null}
            <span className="ml-auto text-xs text-[hsl(var(--md-on-surface-variant))]">{item.frequency ?? 'once'}</span>
            {item.dismissible !== false ? <span aria-hidden="true" className="text-xs text-[hsl(var(--md-on-surface-variant))]">✕</span> : null}
          </div>
          {item.imageUrl ? (
            <img src={item.imageUrl} alt="" className="aspect-video w-full rounded-[20px] object-cover" loading="lazy" />
          ) : null}
          <div className="break-words text-lg font-extrabold tracking-tight">{item.title || 'Title preview'}</div>
          <div className="min-w-0 break-words text-sm text-[hsl(var(--md-on-surface-variant))]">
            <NewsBody body={item.body || 'Body preview…'} compact />
          </div>
          {/* One filled primary button, like the app: the CTA when an Action URL
              is set, otherwise Got it. A custom label without a URL never shows.
              Mock controls only: styled spans, never real buttons, so nothing
              dead-looking is focusable or clickable in the editor. */}
          <div className="pt-1" aria-hidden="true">
            {item.actionUrl ? (
              <span className={`${buttonVariants()} pointer-events-none w-full overflow-hidden rounded-full font-bold`}><span className="min-w-0 truncate">{item.actionLabel || 'Open'}</span></span>
            ) : (
              <span className={`${buttonVariants({ variant: 'secondary' })} pointer-events-none w-full rounded-full font-bold`}>Got it</span>
            )}
          </div>
          <div aria-hidden="true">
            <span className={`${buttonVariants({ variant: 'link' })} pointer-events-none h-auto justify-start p-0 text-xs`}>View all news</span>
          </div>
        </div>
      </Card>
    </div>
  );
}
