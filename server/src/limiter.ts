export type Limiter = <T>(task: () => Promise<T>) => Promise<T>;

/** Runs at most `size` tasks at once and queues the rest in order. */
export function createLimiter(size: number): Limiter {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async (task) => {
    if (running >= size) await new Promise<void>((resume) => waiting.push(resume));
    else running += 1;
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      // The slot passes straight to the next task, so the count stays the same.
      if (next) next();
      else running -= 1;
    }
  };
}
