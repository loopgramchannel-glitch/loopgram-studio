import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { SEARCH_MIN } from "@/lib/api";
import { tagsQuery } from "@/lib/posts-query";
import { cn } from "@/lib/utils";

/**
 * A post's topics as links. The 30 most used topics have their own page; any other topic opens a
 * search for it. A topic too short to search for is shown without a link.
 */
export function TagLinks({
  tags,
  className,
  onVideo = false,
}: {
  tags: string[];
  className?: string;
  /** Drawn over a playing video instead of on a page. */
  onVideo?: boolean;
}) {
  const top = useQuery({ ...tagsQuery, enabled: tags.length > 0 });
  if (!tags.length) return null;
  const paged = new Set((top.data ?? []).map((t) => t.tag));
  const pill = cn(
    "inline-flex min-h-8 items-center rounded-full px-3 text-xs font-medium",
    onVideo ? "bg-white/15 text-white" : "bg-background text-foreground",
  );
  const link = cn(pill, onVideo ? "hover:bg-white/25" : "hover:bg-accent");
  return (
    <ul aria-label="Topics" className={cn("flex flex-wrap gap-1.5", className)}>
      {tags.map((tag) => (
        <li key={tag}>
          {paged.has(tag) ? (
            <Link to="/tag/$tag" params={{ tag }} className={link}>
              #{tag}
            </Link>
          ) : tag.length >= SEARCH_MIN ? (
            <Link to="/search" search={{ q: tag }} className={link}>
              #{tag}
            </Link>
          ) : (
            <span className={pill}>#{tag}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
