// useArtTint — the colour a picture gives what is drawn around it: an album
// cover its player, as on Spotify, and an avatar its banner, as on Discord.
import { useEffect, useState } from 'react';

// Sampled this small, one read of the pixels costs next to nothing.
const SAMPLE = 12;
// Dark enough for white and light grey text on top (over 4.5:1 for both).
const MAX_LUMINANCE = 0.07;

/**
 * One colour for a run of RGBA pixels, as `rgb(…)`. Vivid pixels count for
 * more, so a grey cover with one red shape gives red rather than mud.
 */
export function tintOf(pixels) {
  let total = 0;
  const sum = [0, 0, 0];
  for (let i = 0; i < pixels.length; i += 4) {
    const rgb = [pixels[i], pixels[i + 1], pixels[i + 2]];
    const weight = 0.05 + (Math.max(...rgb) - Math.min(...rgb)) / 255;
    total += weight;
    rgb.forEach((value, channel) => (sum[channel] += value * weight));
  }
  if (!total) return null;
  const linear = sum.map((value) => (value / total / 255) ** 2.2);
  const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  const scale = luminance > MAX_LUMINANCE ? MAX_LUMINANCE / luminance : 1;
  return `rgb(${linear.map((value) => Math.round((value * scale) ** (1 / 2.2) * 255)).join(' ')})`;
}

/** The tint of the image at `url`, or null until (or unless) it can be read. */
export function useArtTint(url) {
  const [tint, setTint] = useState(null);
  useEffect(() => {
    if (!url) return undefined;
    let current = true;
    const image = new Image();
    // A picture from another origin that does not allow this fails to load,
    // which leaves the card in its own colours.
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      if (!current) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = SAMPLE;
        canvas.height = SAMPLE;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        context.drawImage(image, 0, 0, SAMPLE, SAMPLE);
        setTint(tintOf(context.getImageData(0, 0, SAMPLE, SAMPLE).data));
      } catch {
        // No canvas to read from: keep the card's own colours.
      }
    };
    image.src = url;
    return () => {
      current = false;
    };
  }, [url]);
  return tint;
}
