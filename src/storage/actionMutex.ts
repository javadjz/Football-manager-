/** FIFO serialization. Repeated pending action keys share the original promise. */
export class ActionMutex {
  private tail: Promise<void> = Promise.resolve();
  private readonly pending = new Map<string, Promise<unknown>>();
  get busy(): boolean {
    return this.pending.size > 0;
  }
  isPending(key: string): boolean {
    return this.pending.has(key);
  }
  run<T>(key: string, action: () => T | Promise<T>): Promise<T> {
    if (!key.trim()) return Promise.reject(Error('Action key required'));
    const existing = this.pending.get(key);
    if (existing) return existing as Promise<T>;
    const job = this.tail.then(action);
    this.pending.set(key, job);
    this.tail = job.then(
      () => undefined,
      () => undefined,
    );
    void job.then(
      () => this.pending.delete(key),
      () => this.pending.delete(key),
    );
    return job;
  }
  async drain(): Promise<void> {
    while (this.pending.size) await this.tail;
  }
}
export const careerActionMutex = new ActionMutex();
