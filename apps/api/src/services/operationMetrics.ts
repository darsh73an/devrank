const rejections = new Map<string, number>();
let flush: NodeJS.Timeout | undefined;
export function recordRejection(operation: string) {
  const count = (rejections.get(operation) ?? 0) + 1;
  rejections.set(operation, count);
  flush ??= setTimeout(flushCounts, 10000).unref();
}
export function flushCounts() {
  clearTimeout(flush);
  flush = undefined;
  for (const [operation, count] of rejections)
    console.warn({ event: "operation_rejected", operation, count });
  rejections.clear();
}
