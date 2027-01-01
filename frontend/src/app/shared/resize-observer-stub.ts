// For tests only: jsdom has no layout, so it has no ResizeObserver either. With
// vi.stubGlobal('ResizeObserver', ResizeObserverStub) the charts keep their initial width.
export class ResizeObserverStub {
  observe(): void {
    // never reports a size
  }
  disconnect(): void {
    // nothing to stop
  }
}
