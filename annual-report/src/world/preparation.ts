/**
 * 封面不必等待每一枚齿轮。每次空闲只生成一组模型，直接跳到镜位时同步完成该组。
 * 已生成的对象继续收取帧位置，离场和回滚由同一份几何负责。
 */
export class Preparation {
  private readonly queue = new Set<() => void>();
  private task: number | null = null;

  private schedule() {
    if (this.task !== null || !this.queue.size) return;
    this.task = window.requestIdleCallback(() => {
      this.task = null;
      const entry = this.queue.values().next();
      if (!entry.done) entry.value();
      this.schedule();
    });
  }

  plan<T extends object>(start: number, end: number, create: () => T) {
    let model: T | null = null;
    const get = (): T => {
      if (model === null) {
        this.queue.delete(get);
        model = create();
      }
      return model;
    };
    this.queue.add(get);
    this.schedule();
    return {
      get,
      get created() {
        return model;
      },
      at(t: number) {
        return t >= start && t <= end ? get() : model;
      },
    };
  }

  stop() {
    if (this.task !== null) window.cancelIdleCallback(this.task);
    this.queue.clear();
  }
}
