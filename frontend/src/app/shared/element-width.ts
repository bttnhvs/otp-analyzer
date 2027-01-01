import { DestroyRef, Signal, afterNextRender, inject, signal } from '@angular/core';

// The real width of an element in pixels, without its padding, kept up to date when it is resized.
// The charts draw in real pixels with it, instead of scaling a fixed drawing: that keeps their labels
// readable on a phone. `initial` is used until the element is on the page.
// Call it where inject() is allowed, e.g. in a field initializer.
export function elementWidth(element: () => Element, initial: number): Signal<number> {
  const width = signal(initial);
  const destroyRef = inject(DestroyRef);
  // Only in the browser, once the element exists.
  afterNextRender(() => {
    const observer = new ResizeObserver(([entry]) => width.set(entry.contentRect.width));
    observer.observe(element());
    destroyRef.onDestroy(() => observer.disconnect());
  });
  return width.asReadonly();
}
