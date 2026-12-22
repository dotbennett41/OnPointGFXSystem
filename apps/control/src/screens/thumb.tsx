import type { Graphic, LayerName } from '@extra-point/messaging';
import type { ResolvedMotion } from '@extra-point/stage/src/motion.ts';
import { useEffect, useRef, useState } from 'preact/hooks';

// A small picture of a graphic, drawn by the output page itself in its static mode, so it is the
// same template code and the same theme as what goes to air. The page says when it can hear, and the
// graphic is posted to it; a new graphic is posted again, so the frame is never reloaded. The frame
// never takes focus or clicks: the page draws buttons over the pieces the output page reports.

/** Where a clickable piece of the drawn graphic is, as fractions of the frame (0 to 1). */
export interface SlotRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ThumbProps {
  /** The output page's address with `static=1` (see outputStaticUrl). */
  src: string;
  graphic: Graphic | null;
  layer: LayerName | null;
  width?: number;
  /** The title-safe outline, for the Live preview. */
  guide?: boolean;
  /** Told where each clickable piece is, now and whenever the picture settles or changes. */
  onSlots?: (slots: SlotRect[]) => void;
  /** Told once what motion the theme uses, or null when it has none. */
  onMotion?: (motion: ResolvedMotion | null) => void;
  /** A new id plays this graphic's way in and out, between the graphics around it. */
  play?: PlayCue | null;
  /** Told when that has finished, or was cut short by a change. */
  onPlayed?: (id: number) => void;
}

export interface PlayCue {
  id: number;
  before: Graphic | null;
  after: Graphic | null;
}

export function outputStaticUrl(page: string): string {
  const url = new URL('../output/', page);
  url.searchParams.set('static', '1');
  url.searchParams.set('bg', 'checker');
  // The control page's own ?theme= carries through, so one setting looks the same everywhere.
  const theme = new URL(page).searchParams.get('theme');
  if (theme) url.searchParams.set('theme', theme);
  return url.href;
}

export function Thumb(props: ThumbProps) {
  const { src, graphic, layer, width = 320, guide = false, play = null } = props;
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const key = graphic && layer ? JSON.stringify([layer, graphic]) : '';

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      if (event.data?.xp === 'ready') {
        setReady(true);
        latest.current.onMotion?.((event.data.motion ?? null) as ResolvedMotion | null);
      } else if (event.data?.xp === 'slots' && Array.isArray(event.data.slots))
        latest.current.onSlots?.(event.data.slots as SlotRect[]);
      else if (event.data?.xp === 'played') latest.current.onPlayed?.(event.data.id as number);
    };
    addEventListener('message', onMessage);
    return () => removeEventListener('message', onMessage);
  }, []);
  // The latest callbacks, so a new function each render does not re-subscribe to messages.
  const latest = useRef(props);
  latest.current = props;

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

  // After the effect above, so pressing Play right after a change plays the changed graphic.
  useEffect(() => {
    if (!ready || !play || !graphic || !layer) return;
    frame.current?.contentWindow?.postMessage(
      { xp: 'play', id: play.id, layer, graphic, before: play.before, after: play.after },
      location.origin,
    );
  }, [ready, play?.id]);

  return (
    <iframe
      ref={frame}
      class="thumb-frame"
      tabIndex={-1}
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
