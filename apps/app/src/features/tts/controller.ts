export type Cue = "listening" | "completed" | "error";
/** Only announce state changes. Never speak a user's transcript or tool input. */
export function createStateSpeaker(play: (cue: Cue) => Promise<void>) {
  let last = "idle";
  return {
    transition(state: string) {
      if (state === last) return;
      last = state;
      if (state === "listening" || state === "completed" || state === "error") {
        void play(state).catch(() => undefined);
      }
    },
    stop() {
      last = "idle";
    },
  };
}
