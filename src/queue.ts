export type QueueItem<T> = {
  id: string;
  payload: T;
};

export type QueueResult<R> = {
  id: string;
  ok: boolean;
  result?: R;
  error?: string;
};

export type QueueControls = {
  cancel: () => void;
};

export function runQueue<T, R>(
  items: QueueItem<T>[],
  worker: (item: QueueItem<T>) => Promise<R>,
  concurrency: number,
  onProgress: (done: number, total: number, status: string) => void
): { promise: Promise<{ results: QueueResult<R>[] }>; controls: QueueControls } {
  let cancelled = false;
  let active = 0;
  let index = 0;
  let done = 0;
  const results: QueueResult<R>[] = [];

  const controls: QueueControls = {
    cancel: () => {
      cancelled = true;
    },
  };

  const promise = new Promise<{ results: QueueResult<R>[] }>((resolve) => {
    const total = items.length;

    const next = () => {
      if (cancelled && active === 0) {
        resolve({ results });
        return;
      }

      while (!cancelled && active < concurrency && index < total) {
        const item = items[index++];
        active += 1;
        onProgress(done, total, `Processing ${item.id}`);

        worker(item)
          .then((result) => {
            results.push({ id: item.id, ok: true, result });
          })
          .catch((err) => {
            results.push({ id: item.id, ok: false, error: String(err) });
          })
          .then(() => {
            active -= 1;
            done += 1;
            onProgress(done, total, `Finished ${item.id}`);
            if (done === total) {
              resolve({ results });
              return;
            }
            next();
          });
      }

      if (done === total) {
        resolve({ results });
      }
    };

    next();
  });

  return { promise, controls };
}
