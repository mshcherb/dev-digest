/**
 * Counts every HTTP request and tells whether the current one got response headers.
 * A small copy of the brief's private transport: another module's internals are not imported.
 */
export class CountingTransport {
  /** Requests sent since the transport was built. */
  requests = 0;
  private startedInAttempt = 0;
  private answered = false;

  constructor(
    private readonly base: typeof fetch,
    private readonly onRequest: () => void = () => undefined,
  ) {}

  readonly fetch: typeof fetch = async (input, init) => {
    this.requests += 1;
    this.startedInAttempt += 1;
    this.onRequest();
    const response = await this.base(input, init);
    this.answered = true;
    return response;
  };

  beginAttempt(): void {
    this.startedInAttempt = 0;
    this.answered = false;
  }

  /** True when a request left and failed before any response headers arrived. */
  get failedWithoutResponse(): boolean {
    return this.startedInAttempt > 0 && !this.answered;
  }

  /** True when the attempt reached `fetch` at all. */
  get started(): boolean {
    return this.startedInAttempt > 0;
  }
}
