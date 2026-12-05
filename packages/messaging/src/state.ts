import { LAYERS, type Graphic, type LayerName, type Message } from './protocol.ts';

// Program state: what is on air, layer by layer. The control app, the bridge and the output page
// all run the same reducer, so they agree on what a message means, including the plan's rules:
// a full-screen take clears the lower layer, and a lower take leaves the full layer alone.

export interface ProgramState {
  /** The highest sequence number applied. */
  seq: number;
  layers: Record<LayerName, Graphic | null>;
}

export const emptyState = (): ProgramState => ({
  seq: 0,
  layers: { bug: null, lower: null, full: null },
});

/** Returns the new state. A message that does not change state returns the same object. */
export function applyMessage(state: ProgramState, msg: Message): ProgramState {
  switch (msg.type) {
    case 'take': {
      const layers = { ...state.layers, [msg.layer]: msg.graphic };
      if (msg.layer === 'full') layers.lower = null;
      return { seq: Math.max(state.seq, msg.seq), layers };
    }
    case 'update': {
      const current = state.layers[msg.layer];
      // An update for something that is not on air changes nothing.
      if (!current || current.id !== msg.id) return state;
      return {
        seq: Math.max(state.seq, msg.seq),
        layers: { ...state.layers, [msg.layer]: { ...current, data: msg.data } },
      };
    }
    case 'clear':
      return {
        seq: Math.max(state.seq, msg.seq),
        layers: { ...state.layers, [msg.layer]: null },
      };
    case 'panic':
      return { seq: Math.max(state.seq, msg.seq), layers: emptyState().layers };
    case 'state-reply':
      // A reply older than what we already know is ignored.
      return msg.seq >= state.seq ? { seq: msg.seq, layers: { ...msg.layers } } : state;
    default:
      return state;
  }
}

/** True when two layers hold the same graphic with the same data. */
export const sameGraphic = (a: Graphic | null, b: Graphic | null): boolean =>
  a === b || (a !== null && b !== null && JSON.stringify(a) === JSON.stringify(b));

export const onAir = (state: ProgramState): string[] =>
  LAYERS.flatMap((layer) => {
    const g = state.layers[layer];
    return g ? [`${layer}:${g.id}`] : [];
  });
