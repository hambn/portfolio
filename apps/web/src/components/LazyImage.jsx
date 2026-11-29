// LazyImage — defers offscreen <img> requests until within 250px of the
// viewport (or scrolled past), keeping below-the-fold link card images from
// competing with initial page load even on slow connections where native
// loading="lazy" uses a 2500px threshold.
import React, { useEffect, useRef, useState } from 'react';

const MARGIN_PX = 100;

export default function LazyImage({
  src,
  alt = '',
  width,
  height,
  className = '',
  style,
  onError,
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
    const check = () => {
      const rect = el.getBoundingClientRect();
      if (rect.top <= window.innerHeight + MARGIN_PX) {
        setVisible(true);
        return true;
      }
      return false;
    };
    if (check()) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (
            entry.isIntersecting ||
            entry.boundingClientRect.top <= window.innerHeight + MARGIN_PX
          ) {
            setVisible(true);
            observer.disconnect();
            return;
          }
        }
      },
      { rootMargin: `${MARGIN_PX}px 0px` },
    );
    observer.observe(el);
    // Catch programmatic window.scrollTo() jumps past the element as well.
    const onScroll = () => {
      if (check()) {
        observer.disconnect();
        window.removeEventListener('scroll', onScroll);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, [src, visible]);

  if (!visible) {
    const placeholderStyle =
      width && height
        ? { display: 'block', aspectRatio: `${width} / ${height}`, ...style }
        : { display: 'block', ...style };
    return (
      <span
        ref={ref}
        className={className}
        style={placeholderStyle}
        role={alt ? 'img' : undefined}
        aria-label={alt || undefined}
        aria-hidden={alt ? undefined : 'true'}
      />
    );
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
      onError={onError}
      {...rest}
    />
  );
}
