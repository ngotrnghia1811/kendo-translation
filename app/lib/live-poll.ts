/**
 * Unit VW154 (Q-A 3:30.3 row D3): the poll chain of `useLive`, with no React and no browser.
 * - The next ask starts `ms` after the last answer came, so asks never pile up on a slow server.
 * - A hidden tab asks nothing (VISION-viewer 15.24.4.6). `onVisible` asks once when the tab comes back.
 * - `stop` ends the chain. An answer that comes after `stop` starts no new ask.
 */
export type PollEnv = {
  refresh: () => Promise<void>;
  visible: () => boolean;
  setTimer: (run: () => void, ms: number) => unknown;
  clearTimer: (id: unknown) => void;
  ms: number;
};

export function startPoll(env: PollEnv): { onVisible: () => void; stop: () => void } {
  let stopped = false;
  let busy = false;
  let timer: unknown;
  const schedule = () => {
    if (!stopped && env.visible()) timer = env.setTimer(() => void tick(), env.ms);
  };
  const tick = async () => {
    timer = undefined;
    if (stopped || !env.visible()) return;
    busy = true;
    try {
      await env.refresh();
    } catch {
      /* the caller counts failed asks. The chain goes on. */
    } finally {
      busy = false;
    }
    schedule();
  };
  schedule();
  return {
    onVisible: () => {
      if (stopped || !env.visible() || busy) return; // a busy ask schedules the next one itself
      env.clearTimer(timer);
      void tick();
    },
    stop: () => {
      stopped = true;
      env.clearTimer(timer);
    },
  };
}
