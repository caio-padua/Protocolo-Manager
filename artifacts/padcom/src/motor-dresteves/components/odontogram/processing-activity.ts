import { createContext, useContext, useEffect, useRef, useState } from "react";

export type TaskGroup = "split" | "paint" | "mold" | "lens";
type Task = { group: TaskGroup; completed: number; total: number };
export type DisplayProgress = { group: TaskGroup; percent: number };
type Report = (completed?: number) => void;
type Begin = (group: TaskGroup, total?: number) => Report;
type Store = {
  begin: Begin;
  read: () => DisplayProgress | null;
  subscribe: (listener: () => void) => () => void;
};

// Each mounted workspace owns a queue. Only the three indicators subscribe to updates.
export function createActivity(): Store {
  const pending = new Map<symbol, Task>();
  const subscribers = new Set<() => void>();
  let snapshot: DisplayProgress | null = null;
  let settledUnits = 0;
  function notify(): void {
    let group: TaskGroup | null = null;
    if (pending.size === 0) {
      settledUnits = 0;
    }
    let sum = settledUnits;
    let count = settledUnits;
    for (const task of pending.values()) {
      group = task.group;
      sum += task.completed;
      count += task.total;
    }
    snapshot =
      group === null ? null : { group, percent: Math.min(99, Math.floor((100 * sum) / count)) };
    for (const subscriber of subscribers) {
      subscriber();
    }
  }
  function begin(group: TaskGroup, total = 1): Report {
    const id = Symbol(group);
    const task: Task = {
      group,
      total: Number.isFinite(total) ? Math.max(1, total) : 1,
      completed: 0,
    };
    pending.set(id, task);
    notify();
    return (completed?: number): void => {
      if (!pending.has(id)) {
        return;
      }
      if (completed === undefined || (Number.isFinite(completed) && completed >= task.total)) {
        settledUnits += task.total;
        pending.delete(id);
      } else if (Number.isFinite(completed)) {
        task.completed = Math.min(task.total, Math.max(task.completed, completed));
      }
      notify();
    };
  }
  function subscribe(listener: () => void): () => void {
    subscribers.add(listener);
    return (): void => {
      subscribers.delete(listener);
    };
  }
  return { begin, subscribe, read: (): DisplayProgress | null => snapshot };
}

export const ProcessingContext = createContext<Store | null>(null);
const ignore: Begin = (): Report => (): void => {};

export function useProcessing(): Begin {
  return useContext(ProcessingContext)?.begin ?? ignore;
}

export function useCountedProgress(
  group: TaskGroup,
  completed: number | null,
  total: number,
): void {
  const begin = useProcessing();
  const running = completed !== null;
  const current = useRef<Report | null>(null);
  useEffect((): (() => void) | undefined => {
    if (!running) {
      return undefined;
    }
    const report = begin(group, total);
    current.current = report;
    return (): void => {
      current.current = null;
      report();
    };
  }, [running, group, total, begin]);
  useEffect((): void => {
    if (completed !== null) {
      current.current?.(completed);
    }
  }, [completed, group, total, begin]);
}

export function useActivityStore(): Store {
  const [store] = useState(createActivity);
  return store;
}
