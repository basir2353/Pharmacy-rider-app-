let offline = false;
const listeners = new Set<() => void>();

export function setOffline(next: boolean) {
  if (next === offline) return;
  offline = next;
  listeners.forEach((listener) => listener());
}

export function isOffline() {
  return offline;
}

export function subscribeOffline(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}