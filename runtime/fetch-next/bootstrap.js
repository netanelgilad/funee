// Fetch-next bootstrap scaffold. This file is not loaded by the runtime yet.

((global) => {
  "use strict";

  const fetchNext = global.__funeeFetchNext;
  if (!fetchNext) throw new TypeError("fetch-next modules were not loaded");

  // Future integration point:
  // Object.defineProperties(global, {
  //   Headers: { value: fetchNext.Headers, writable: true, configurable: true },
  //   Request: { value: fetchNext.Request, writable: true, configurable: true },
  //   Response: { value: fetchNext.Response, writable: true, configurable: true },
  //   fetch: { value: fetchNext.fetch, writable: true, configurable: true },
  // });
})(globalThis);
