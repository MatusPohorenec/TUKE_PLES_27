/**
 * Keeps a periodic reload from putting back on screen what a write has just replaced. The admin console reloads the
 * event every 10 s; a reload that read the database before a step of the night machine but answers after the step's
 * own answer would show the old state again for up to 10 s (and invite a second tap, which the API refuses as stale).
 * Call `read()` when a reload starts and use its result only while the function it returns says no write has
 * succeeded since; call `wrote()` with each successful write's answer.
 */
export function writeGuard(): { read: () => () => boolean; wrote: () => void } {
  let writes = 0;
  return {
    read: () => {
      const at = writes;
      return () => writes === at;
    },
    wrote: () => { writes += 1; },
  };
}
