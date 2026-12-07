import type { Graphic, LayerName } from '@extra-point/messaging';
import { useEffect, useRef, useState } from 'preact/hooks';

// A small picture of a graphic, drawn by the output page itself in its static mode, so it is the
// same template code and the same theme as what goes to air. The page says when it can hear, and the
// graphic is posted to it; a new graphic is posted again, so the frame is never reloaded.

export interface ThumbProps {
  /** The output page's address with `static=1` (see outputStaticUrl). */
  src: string;
  graphic: Graphic | null;
  layer: LayerName | null;
  width?: number;
  /** The title-safe outline, for the Live preview. */
  guide?: boolean;
}

export function outputStaticUrl(page: string): string {
  const url = new URL('../output/', page);
  url.searchParams.set('static', '1');
  url.searchParams.set('bg', 'checker');
  return url.href;
}

export function Thumb({ src, graphic, layer, width = 320, guide = false }: ThumbProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const key = graphic && layer ? JSON.stringify([layer, graphic]) : '';

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source === frame.current?.contentWindow && event.data?.xp === 'ready')
        setReady(true);
    };
    addEventListener('message', onMessage);
    return () => removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (ready)
      frame.current?.contentWindow?.postMessage({ xp: 'guide', on: guide }, location.origin);
  }, [ready, guide]);

  useEffect(() => {
    const target = frame.current?.contentWindow;
    if (!ready || !target) return;
    target.postMessage(
      graphic && layer ? { xp: 'show', layer, graphic } : { xp: 'clear' },
      location.origin,
    );
  }, [ready, key]);

  return (
    <iframe
      ref={frame}
      class="thumb-frame"
      title="Preview of this item"
      src={src}
      loading="lazy"
      width={width}
      height={Math.round((width * 9) / 16)}
    />
  );
}

/**
 * The real output page, connected through the real transport, so it shows what is actually on air.
 * Never focusable and never clickable: a click would give the frame the keyboard and the Live keys
 * would stop reaching the page.
 */
export function ProgramFrame({ src }: { src: string }) {
  return <iframe title="Program: what is on air" tabIndex={-1} src={src} />;
}
