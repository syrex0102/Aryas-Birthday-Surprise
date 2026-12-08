/**
 * Serializes asynchronous launcher-disguise transitions so overlapping taps or
 * lifecycle events never interleave Android PackageManager mutations.
 */
export function createSerializedDisguiseApplier<TId, TResult>(
  executor: (presetId: TId) => Promise<TResult>,
): (presetId: TId) => Promise<TResult> {
  let queue: Promise<unknown> = Promise.resolve();
  return (presetId: TId): Promise<TResult> => {
    const next = queue.catch(() => undefined).then(() => executor(presetId));
    queue = next;
    return next;
  };
}
