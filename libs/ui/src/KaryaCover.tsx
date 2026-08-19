import { RING } from "./Avatar";
import { cn } from "./lib/cn";

/**
 * A karya's cover tile — the app-icon square. Renders nothing without a
 * source: never a broken box, never a placeholder.
 *
 * `size` is the art inside the ring; the box carries the ring, so a size={56}
 * cover renders 58px — which is exactly what it has always rendered.
 */
export function KaryaCover({
  src,
  size = 56,
  radius = 14,
  alt = "",
  className,
}: {
  src: string | null | undefined;
  size?: number;
  radius?: number;
  alt?: string;
  /** For a caller that needs to place the tile — spacing, never appearance. */
  className?: string;
}) {
  if (!src) return null;
  const box = size + RING * 2;
  return (
    <div
      className={cn(
        "block shrink-0 overflow-hidden border border-line bg-bg",
        className,
      )}
      style={{ width: box, height: box, borderRadius: radius }}
    >
      <img
        className="block size-full object-cover"
        src={src}
        alt={alt}
        aria-hidden={alt ? undefined : true}
        loading="lazy"
      />
    </div>
  );
}
