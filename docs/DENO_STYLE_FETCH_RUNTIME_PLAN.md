# Deno-Style Fetch Runtime Plan

This document plans the migration from funee's current small `fetch` shim to a Deno-style, spec-compliant Fetch API runtime.

The goal is not to reuse Deno as a library wholesale. The goal is to copy the architecture and selectively adapt MIT-licensed implementation ideas/code from Deno's `deno_fetch`, `deno_web`, and `deno_webidl` layers where they are useful, while keeping funee's runtime small and independent.

## Goals

- Provide a browser/Deno-compatible global `fetch` implementation.
- Provide spec-shaped `Headers`, `Request`, `Response`, and body handling.
- Support byte-correct response bodies, not only UTF-8 text bodies.
- Support request and response streams where the funee runtime has the required primitives.
- Support `AbortSignal` cancellation for in-flight requests.
- Implement redirect behavior in JavaScript, following the Fetch Standard.
- Keep the runtime independent from Deno permissions, Deno namespace APIs, telemetry, workers, and Deno-specific custom clients.
- Preserve funee's ability to run self-hosted tests with mock/in-memory upstreams.

## Non-Goals

- Do not import the entire Deno runtime.
- Do not require Deno's permission system.
- Do not require `Deno.HttpClient`, `Deno.createHttpClient`, or custom certificate/proxy APIs in the first implementation.
- Do not implement browser CORS enforcement for the CLI/runtime environment unless a future use case needs it.
- Do not implement service workers, cache storage, navigation fetch, or document integration.
- Do not support every Fetch Standard integration point before the core HTTP fetch path is stable.

## Current Funee State

Funee currently has a compact fetch implementation:

- `src/run_js.rs` defines inline JavaScript for `Headers`, `Response`, and `fetch`.
- `src/main.rs` defines `op_fetch` backed by `reqwest`.
- `op_fetch` receives method, URL, headers JSON, string body, and a redirect-follow flag.
- `op_fetch` sends the request, reads the entire response body as text, and returns a JSON string containing status, status text, headers, body, URL, and redirect state.
- The JS shim converts that JSON into a `Response`.

This is useful for simple requests, but it is not enough for spec compliance:

- Response bodies are string-only and lose binary data.
- Header storage collapses duplicate headers and cannot correctly represent `set-cookie`.
- `Request` is missing or incomplete.
- Body consumption and `bodyUsed` semantics are simplified.
- Redirect behavior is mostly delegated to `reqwest`, which prevents correct `redirect: "manual"` and `redirect: "error"` semantics.
- Abort/cancellation is declared in types but not truly wired through the Rust request.
- Response streaming is simulated after the full body is already buffered.

## Deno Architecture Summary

Deno's fetch implementation is split into JavaScript algorithms and Rust transport ops.

Key files in Deno:

- `ext/fetch/lib.rs`: Rust extension, HTTP client, fetch ops, response body resources.
- `ext/fetch/20_headers.js`: `Headers` and header-list semantics.
- `ext/fetch/22_body.js`: body extraction, consumption, cloning, packaging as text/json/blob/bytes.
- `ext/fetch/23_request.js`: `Request`, request validation, redirect mode, signal handling.
- `ext/fetch/23_response.js`: `Response`, response validation, null-body statuses, redirect statuses.
- `ext/fetch/26_fetch.js`: global `fetch`, main fetch algorithm, redirect handling, abort wiring.
- `ext/web/06_streams.js`: resource-backed `ReadableStream` integration.
- `ext/web/03_abort_signal.js`: abort signal internals.
- `ext/web/00_url.js`, `ext/web/00_infra.js`, `ext/webidl/00_webidl.js`: shared Web platform helpers.

Deno's Rust side does not return a whole response body as JSON. It creates resources:

- `op_fetch` validates input enough to start a request and returns a request resource id plus an optional cancellation resource id.
- `op_fetch_send` awaits response headers and returns status, status text, headers, final URL, response body resource id, and content length.
- The response body resource implements `Resource::read`, allowing JS `ReadableStream` to consume bytes incrementally.
- Closing the cancel resource aborts the underlying request.

This architecture is the right target for funee.

## Target Funee Architecture

The target runtime should have a dedicated fetch bootstrap instead of one monolithic inline shim.

Suggested structure:

- `src/runtime/fetch/bootstrap.js`: installs globals and exports internal fetch components.
- `src/runtime/fetch/headers.js`: `Headers` and header-list helpers.
- `src/runtime/fetch/body.js`: body model, body extraction, consumption, clone/tee behavior.
- `src/runtime/fetch/request.js`: `Request` implementation and `RequestInit` conversion.
- `src/runtime/fetch/response.js`: `Response` implementation and `ResponseInit` conversion.
- `src/runtime/fetch/fetch.js`: global `fetch`, main fetch algorithm, redirects, abort handling.
- `src/runtime/fetch/infra.js`: minimal shared helpers copied/adapted from Deno's infra layer.
- `src/fetch.rs` or `src/runtime/fetch.rs`: Rust ops and HTTP transport resources.

The JS side should own Fetch Standard behavior. The Rust side should own network I/O and byte streams.

## Runtime Bootstrap Model

Funee currently executes inline JS constants from `src/run_js.rs`. That can work initially, but fetch will become large enough that external runtime files are preferable.

Plan:

1. Add a helper that loads runtime JS from repo files at compile time with `include_str!`.
2. Keep execution order explicit in `run_js`.
3. Execute fetch modules before user code.
4. Avoid Deno's `core.loadExtScript` dependency. Use a funee-specific module registry or concatenate modules in dependency order.
5. Keep global installation explicit: `globalThis.Headers`, `globalThis.Request`, `globalThis.Response`, and `globalThis.fetch`.

Initial execution order:

1. `infra.js`
2. `headers.js`
3. `body.js`
4. `request.js`
5. `response.js`
6. `fetch.js`
7. `bootstrap.js`

## JavaScript API Target

The runtime should provide these globals:

```ts
declare const Headers: {
  new(init?: HeadersInit): Headers;
};

declare const Request: {
  new(input: RequestInfo | URL, init?: RequestInit): Request;
};

declare const Response: {
  new(body?: BodyInit | null, init?: ResponseInit): Response;
  error(): Response;
  redirect(url: string | URL, status?: number): Response;
  json(data: unknown, init?: ResponseInit): Response;
};

declare function fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
```

Core body types to support first:

- `null`
- `string`
- `ArrayBuffer`
- `ArrayBufferView`, including `Uint8Array`
- `ReadableStream<Uint8Array>` once runtime streams are available

Types to add later:

- `Blob`
- `FormData`
- `URLSearchParams`

## Header Model

Adopt Deno's header-list model instead of a plain object map.

Target behavior:

- Store headers internally as ordered `[name, value]` pairs.
- Validate header names using HTTP token rules.
- Validate header values by rejecting `NUL`, `CR`, and `LF`.
- Normalize values with HTTP whitespace trimming.
- Preserve original casing internally where useful, but compare names case-insensitively.
- Iteration lowercases names and sorts as the standard requires.
- Combine duplicate non-`set-cookie` values with `", "` for `get()` and iteration.
- Preserve multiple `set-cookie` values separately for iteration and `getSetCookie()` if implemented.

This can be adapted closely from Deno's `20_headers.js`, with Deno-specific `webidl`, `primordials`, and private inspect hooks removed or replaced.

## Body Model

Adopt Deno's `InnerBody` concept.

Target model:

- A body is either static bytes/string or a `ReadableStream<Uint8Array>`.
- Static bodies are cheap and can be cloned before consumption.
- Stream bodies become unusable when locked or disturbed.
- `bodyUsed` reflects whether the body was consumed or disturbed.
- `text()`, `json()`, `bytes()`, `arrayBuffer()`, and eventually `blob()` share one consumption path.
- `clone()` tees streams where possible and throws if the body is already unusable.

Minimal first implementation:

- Store static body as `Uint8Array`.
- Convert strings with `TextEncoder`.
- Consume to `Uint8Array` once.
- Implement `text()`, `json()`, `bytes()`, and `arrayBuffer()`.
- Implement `blob()` only after funee has a real `Blob`, or return a minimal Blob-compatible object as an interim step if required by tests.

Streaming implementation:

- Response bodies should be backed by a Rust resource id.
- JS creates a `ReadableStream` whose `pull()` calls an op to read bytes from that resource.
- Stream cancellation closes the resource.
- Body consumption collects stream chunks into one `Uint8Array`.

## Request Model

Adapt Deno's `Request` implementation with a smaller WebIDL layer.

Target behavior:

- `new Request(input, init)` accepts string, `URL`, or existing `Request`.
- Relative URLs are resolved against `globalThis.location` if present; otherwise invalid relative URLs throw.
- Methods are normalized for common methods: `DELETE`, `GET`, `HEAD`, `OPTIONS`, `POST`, `PUT`.
- `CONNECT`, `TRACE`, and `TRACK` throw.
- Invalid HTTP tokens throw.
- `GET` and `HEAD` with a body throw.
- `headers` is a `Headers` object with request guard behavior if guards are implemented.
- `redirect` supports `follow`, `error`, and `manual`.
- `signal` supports aborting before and during fetch.
- `clone()` throws when body is unusable.

Funee can omit Deno-specific `client` support.

## Response Model

Adapt Deno's `Response` implementation with a smaller WebIDL layer.

Target behavior:

- `new Response(body, init)` validates `status` and `statusText`.
- Status must be `101` or in `[200, 599]`.
- Null-body statuses `101`, `204`, `205`, and `304` reject non-null bodies.
- `ok` is true for `[200, 299]`.
- `url` removes hash before exposure.
- `redirected` is true when the internal URL list has more than one URL.
- Network errors are represented as type `error`, status `0`.
- `Response.redirect()` accepts only `301`, `302`, `303`, `307`, and `308`.
- `Response.json()` serializes with `JSON.stringify` and sets `content-type: application/json` unless provided.
- Fetch-created responses should expose immutable headers.

## Fetch Algorithm

The JS fetch implementation should follow Deno's structure:

1. Validate arguments.
2. Construct a `Request` from input/init.
3. If the request signal is already aborted, reject immediately with the abort reason.
4. Ensure default `Accept: */*` and `Accept-Language: *` headers if absent.
5. Convert request body to one of:
   - static bytes
   - request body resource id for streaming
   - no body
6. Call Rust `op_fetch_start`.
7. Await Rust `op_fetch_send`.
8. Build an inner response with status, status text, headers, URL, and body stream resource.
9. Handle redirects in JS.
10. Convert inner response to public `Response`.
11. Wire abort to close cancellation and body resources.

Redirect behavior should be JS-owned:

- `redirect: "error"`: reject/return network error on redirect status.
- `redirect: "manual"`: return the redirect response without following.
- `redirect: "follow"`: follow redirects up to 20 hops.
- For `301`/`302` with `POST`, switch to `GET` and drop request body headers.
- For `303` with non-`GET`/`HEAD`, switch to `GET` and drop request body headers.
- Do not redeliver a non-replayable streaming body after redirect.
- Drop sensitive headers on cross-origin or downgrade redirects:
  - `authorization`
  - `proxy-authorization`
  - `cookie`

This logic can be adapted from Deno's `26_fetch.js`.

## Rust Ops Target

Replace the current JSON/string-body `op_fetch` with resource-oriented ops.

Suggested op names:

- `op_fetch_start`
- `op_fetch_send`
- `op_fetch_read_response_body`
- `op_fetch_cancel`
- `op_fetch_close_response_body`

Alternative: use resource-table `close()` and `Resource::read` like Deno if funee already exposes enough `deno_core` resource plumbing.

### `op_fetch_start`

Input:

```rust
struct FetchStartArgs {
  method: String,
  url: String,
  headers: Vec<(String, String)>,
  has_body: bool,
  body_bytes: Option<Vec<u8>>,
  body_resource: Option<ResourceId>,
}
```

Output:

```rust
struct FetchStartResult {
  request_rid: ResourceId,
  cancel_rid: Option<ResourceId>,
}
```

Responsibilities:

- Parse method and URL.
- Reject unsupported URL schemes initially except `http` and `https`.
- Build an HTTP request with redirects disabled.
- Add headers exactly as provided, except controlled headers like `content-length` if the HTTP client manages them.
- Attach static body bytes or streaming body resource.
- Store the pending request future as a resource.
- Store a cancellation handle as a resource.

### `op_fetch_send`

Input:

```rust
request_rid: ResourceId
```

Output:

```rust
struct FetchSendResult {
  status: u16,
  status_text: String,
  headers: Vec<(String, String)>,
  url: String,
  response_body_rid: Option<ResourceId>,
  content_length: Option<u64>,
}
```

Responsibilities:

- Await the request future.
- Return response headers before the body is fully consumed.
- Store the response body stream as a resource.
- Return body resource id unless method/status has a null body.

### `op_fetch_read_response_body`

Input:

```rust
struct FetchReadArgs {
  response_body_rid: ResourceId,
  limit: usize,
}
```

Output:

```rust
Option<Vec<u8>>
```

Responsibilities:

- Read up to `limit` bytes from the response stream.
- Return `None` or empty bytes at EOF.
- Propagate stream errors as JS `TypeError` or `NetworkError` equivalents.

### Cancellation

Cancellation should be real, not only JS-visible:

- The JS abort listener closes or calls the cancel rid.
- Rust cancel resource aborts the pending request or response body read.
- If abort wins, fetch rejects with the abort reason or an `AbortError`-compatible error.

## HTTP Client Choice

There are two viable paths.

### Option A: Keep Reqwest Initially

Pros:

- Minimal dependency churn.
- Current code already uses it.
- Handles TLS, compression, HTTP versions, and connection pooling.
- Faster path to a resource-backed fetch.

Cons:

- Must disable redirects and implement redirect behavior in JS.
- Request streaming may need careful adaptation.
- Response streaming needs `bytes_stream()` integration.
- Some low-level header behavior is less directly visible than Hyper.

Recommendation: use this for the first migration.

### Option B: Move To Deno-Like Hyper Stack

Pros:

- Closer to Deno architecture.
- Full control over request/response bodies.
- Easier to mirror Deno's resource body model.

Cons:

- More code and dependencies.
- TLS/proxy/decompression behavior must be assembled manually.
- More risk for the first migration.

Recommendation: consider later only if `reqwest` blocks spec behavior.

## Minimal Web Platform Support Needed

To avoid importing Deno's full `deno_web`, funee should implement a small internal support layer.

Required early:

- `TextEncoder` and `TextDecoder` if not already present.
- `URL` support, currently available via JS/runtime or host support.
- A minimal `DOMException` or abort-compatible error class.
- `AbortController` and `AbortSignal` if not already present.
- `ReadableStream` support for response bodies.

Can be delayed:

- `Blob`
- `File`
- `FormData`
- `URLSearchParams` body extraction, if `URLSearchParams` exists but body encoding is not required yet.
- MIME sniffing for `blob()` and `formData()`.

## Implementation Phases

Each phase should be test-driven with one focused behavior at a time when changing runtime behavior.

### Phase 1: Split Fetch Runtime Files

Outcome:

- Move existing inline fetch JS into dedicated runtime files loaded with `include_str!`.
- Preserve existing behavior.
- No intentional API behavior changes.

Why:

- Makes future Deno-derived code reviewable.
- Avoids growing `src/run_js.rs` further.

Acceptance checks:

- Existing fetch tests pass.
- `globalThis.fetch`, `Headers`, and `Response` still exist.

### Phase 2: Header List Semantics

Outcome:

- Replace plain object header storage with ordered header lists.
- Adapt Deno's validation and iteration behavior.
- Support duplicate headers and `set-cookie` preservation.

Acceptance checks:

- Header lookup is case-insensitive.
- `append()` preserves multiple values.
- `get()` combines duplicate non-`set-cookie` values.
- Invalid header names/values throw.
- Iteration returns sorted lowercase names.

### Phase 3: Body Consumption Semantics

Outcome:

- Add `InnerBody`-style body representation.
- Store static bodies as bytes.
- Implement `body`, `bodyUsed`, `text()`, `json()`, `bytes()`, `arrayBuffer()`, and `clone()` consistently for static bodies.

Acceptance checks:

- Reading a body twice throws.
- Cloning before consumption allows both bodies to be read.
- Binary bytes round-trip through `arrayBuffer()` and `bytes()`.
- `json()` uses decoded text and throws on invalid JSON.

### Phase 4: Response Compliance

Outcome:

- Replace current `Response` with Deno-style inner response model.
- Validate status and status text.
- Enforce null-body status restrictions.
- Implement `Response.error`, `Response.redirect`, and `Response.json` correctly.

Acceptance checks:

- `new Response("x", { status: 204 })` throws.
- `new Response(null, { status: 204 })` works.
- `Response.redirect("/x", 302)` sets `Location`.
- Invalid redirect status throws.
- `Response.error()` returns status `0`, type `error`, immutable headers.

### Phase 5: Request Compliance

Outcome:

- Add or replace `Request` with Deno-style request model.
- Implement method validation, body validation, redirect mode, headers, signal, and clone.

Acceptance checks:

- `new Request(url).method === "GET"`.
- Lowercase common methods normalize to uppercase.
- Forbidden methods throw.
- GET/HEAD with body throws.
- Cloning an unused request preserves headers/body.
- Cloning a consumed request throws.

### Phase 6: Rust Resource-Backed Fetch Start/Send

Outcome:

- Replace string JSON `op_fetch` result with request and response resources.
- Disable HTTP-client redirects.
- Return response headers before full body consumption.
- Keep response body as byte stream resource.

Acceptance checks:

- `fetch(url)` resolves once headers arrive.
- `response.text()` consumes the response body later.
- Binary response bodies are not corrupted.
- Large responses do not require one Rust-side string allocation before creating `Response`.

### Phase 7: JS-Owned Redirects

Outcome:

- Move redirect following into JS fetch algorithm.
- Implement `follow`, `error`, and `manual` modes.
- Preserve URL list for `url` and `redirected`.

Acceptance checks:

- `redirect: "error"` rejects on redirect.
- `redirect: "manual"` returns a 3xx response with `Location`.
- `redirect: "follow"` follows up to 20 redirects.
- `POST` plus `303` becomes `GET` without body.
- Sensitive headers are dropped on cross-origin redirects.

### Phase 8: Abort Support

Outcome:

- Implement `AbortController`/`AbortSignal` if missing.
- Wire abort signals to fetch cancellation resources.
- Cancel response body streams on abort.

Acceptance checks:

- Already-aborted signal rejects immediately.
- Aborting before headers rejects fetch.
- Aborting during body read errors the body stream/read.
- Rust request/body resources are closed after abort.

### Phase 9: Response `ReadableStream`

Outcome:

- Expose `response.body` as a real `ReadableStream<Uint8Array>` backed by Rust reads.
- Implement stream cancellation.
- Make body consumption helpers collect from the stream.

Acceptance checks:

- `response.body.getReader().read()` returns byte chunks.
- Canceling the stream closes the Rust body resource.
- `bodyUsed` changes when the stream is read or locked/disturbed.
- `response.clone()` tees the stream before consumption.

### Phase 10: Optional Body Types

Outcome:

- Add `Blob`, `FormData`, and `URLSearchParams` body extraction as needed.
- Add `Response.blob()` and `Request.formData()`/`Response.formData()` when supporting types exist.

Acceptance checks:

- Blob request/response bodies preserve type and bytes.
- `URLSearchParams` body sets `application/x-www-form-urlencoded;charset=UTF-8`.
- Multipart form data parsing works only when intentionally implemented.

## Testing Strategy

Use layered tests.

### Unit-Level Runtime Tests

These should run without real network:

- `Headers` constructor and methods.
- Header validation.
- Body consumption and cloning.
- `Request` constructor validation.
- `Response` constructor/static method validation.

### Mock Upstream Fetch Tests

Use funee's in-memory host or local mock upstream:

- Basic GET text/JSON.
- Binary response body.
- Request headers and body bytes.
- Response duplicate headers.
- Redirect modes.
- Abort before response and during response.

### Compatibility Backstops

Add a small curated subset of Web Platform Tests concepts, not necessarily the full WPT runner initially:

- Headers normalization and iteration.
- Body unusable behavior.
- Request GET/HEAD body rejection.
- Response null-body status rejection.
- Redirect method rewriting.

Later, if funee wants stronger guarantees, add a WPT adapter for fetch/headers/request/response tests.

## Code Reuse Policy

Deno is MIT licensed, so code can be copied with attribution where appropriate.

When adapting Deno code:

- Keep the Deno copyright header in files or sections that are materially copied.
- Prefer small, reviewed chunks over bulk vendoring.
- Remove Deno-only dependencies instead of adding large compatibility shims.
- Keep funee-specific changes obvious.
- Record source file and Deno commit hash in comments or the PR description.

Best candidates for direct adaptation:

- Header-list algorithms from `20_headers.js`.
- Body static/stream consumption structure from `22_body.js`.
- Request method/body validation from `23_request.js`.
- Response status/null-body/redirect helpers from `23_response.js`.
- Redirect algorithm from `26_fetch.js`.

Avoid copying wholesale:

- Deno telemetry hooks.
- Deno permissions.
- `Deno.HttpClient` support.
- Deno custom inspect hooks unless funee has equivalent console internals.
- Deno `core.loadExtScript` module loading mechanics.

## Risks And Mitigations

Risk: The full Fetch Standard is large.

Mitigation: Implement behavior in phases and keep each phase test-driven.

Risk: Deno JS code depends on `webidl` and `primordials` everywhere.

Mitigation: Build a tiny funee WebIDL/conversion helper or inline only the conversions needed by fetch.

Risk: Streaming requires runtime stream primitives.

Mitigation: First make bodies byte-correct with buffered bytes, then add resource-backed streams.

Risk: `reqwest` may hide behavior needed for exact compliance.

Mitigation: Disable redirects and compression behavior where needed; move to Hyper only if a concrete incompatibility remains.

Risk: Existing code may depend on current simplified behavior.

Mitigation: Prefer standards-compatible behavior and update tests/types together. Only add compatibility aliases if an external consumer needs them.

## Recommended First Milestone

The first milestone should not change behavior. It should only make fetch runtime code easier to evolve:

1. Move the inline fetch JS from `src/run_js.rs` into dedicated runtime JS files loaded with `include_str!`.
2. Add one focused test proving current `fetch` still returns JSON from a mock upstream.
3. Keep `op_fetch` unchanged for this milestone.

After that, proceed to header-list semantics, then byte-correct body handling, then resource-backed transport.

This path keeps each change reviewable while converging on Deno's proven architecture.
