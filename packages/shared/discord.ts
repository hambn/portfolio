/**
 * The picture Discord lays over an avatar. Asked for as a still: the animated
 * one is a PNG of a few megabytes.
 */
export function decorationUrl(asset: string | null | undefined): string | null {
  return asset
    ? `https://cdn.discordapp.com/avatar-decoration-presets/${asset}.png?size=160&passthrough=false`
    : null;
}
