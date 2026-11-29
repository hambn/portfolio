// LazyImage — defers offscreen <img> requests until within MARGIN_PX of the
// viewport (or scrolled past), keeping below-the-fold link card images from
// competing with initial page load even on slow connections where native
// loading="lazy" uses a 2500px threshold.
import React, { useEffect, useRef, useState } from 'react';

const MARGIN_PX = 100;
// The observed area runs from far above the page to MARGIN_PX below the viewport,
// so an image the page has already scrolled past (a jump bar or deep-link
// jump straight over it) counts as reached, the same as one coming into view.
// The observer measures off the main thread and reports asynchronously: no
// getBoundingClientRect() in the effect (which forced a full-page layout in
// the middle of hydration) and no per-image scroll listener.
const ROOT_MARGIN = `1000000px 0px ${MARGIN_PX}px 0px`;

// A loaded image fades in over a few frames instead of popping in. Opacity
// only, so the compositor runs it. Set on the element directly: a state
// change per image would re-render its card for nothing.
const reveal = (event) => {
  event.currentTarget.dataset.loaded = '';
};

export default function LazyImage({
  src,
  alt = '',
  width,
  height,
  className = '',
  style,
  onError,
  onLoad,
  ...rest
}) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (visible || !src) return undefined;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          setVisible(true);
        }
      },
      { rootMargin: ROOT_MARGIN },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [src, visible]);

  if (!visible) {
    const placeholderStyle =
      width && height
        ? { display: 'block', aspectRatio: `${width} / ${height}`, ...style }
        : { display: 'block', ...style };
    // The stand-in keeps the image's name, so a link whose only content is
    // this image is still named before the image has loaded.
    const a11y =
      alt && rest['aria-hidden'] !== 'true' && rest['aria-hidden'] !== true
        ? { role: 'img', 'aria-label': alt }
        : { 'aria-hidden': 'true' };
    return <span ref={ref} className={className} style={placeholderStyle} {...a11y} />;
  }

  return (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      className={className}
      style={style}
      loading="lazy"
      decoding="async"
      data-lazy=""
      onLoad={(event) => {
        reveal(event);
        onLoad?.(event);
      }}
      onError={(event) => {
        reveal(event);
        onError?.(event);
      }}
      {...rest}
    />
  );
}
