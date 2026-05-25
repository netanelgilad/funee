# Deno Fetch Source Map

This document records the Deno source files to consult while building funee's next fetch runtime.

Reference Deno commit: `8ea25a3b12434ec8df531ed1fe3337ae8cf4edd3` from `denoland/deno` `main`.

License: Deno is MIT licensed. Keep the original Deno copyright header in any file that materially copies Deno code.

## Source Files

- `ext/fetch/20_headers.js`
  - Use for header list storage, normalization, validation, sorting, duplicate handling, and `set-cookie` behavior.
- `ext/fetch/22_body.js`
  - Use for `InnerBody`, body consumption, clone behavior, static body handling, and conversion to `text`, `json`, `bytes`, and `arrayBuffer`.
- `ext/fetch/23_request.js`
  - Use for `Request` construction, method validation, GET/HEAD body rejection, redirect mode, cloning, and signal attachment.
- `ext/fetch/23_response.js`
  - Use for `Response`, status validation, null-body status validation, redirect helpers, `Response.error`, `Response.redirect`, and `Response.json`.
- `ext/fetch/26_fetch.js`
  - Use for the main fetch algorithm, abort wiring, redirect behavior, body resource handling, and response construction.
- `ext/fetch/lib.rs`
  - Use for the Rust-side resource architecture: request resource, cancel resource, response body resource, `op_fetch`, and `op_fetch_send` split.
- `ext/web/00_infra.js`
  - Use only for the minimal helper algorithms needed by fetch: byte lowercasing, HTTP token validation, HTTP whitespace trimming, JSON serialization helper.
- `ext/web/03_abort_signal.js`
  - Use as a behavior reference for abort listener internals. Do not copy the full Deno implementation unless funee adopts the broader event model.
- `ext/web/06_streams.js`
  - Use as a behavior reference for resource-backed streams. Funee should provide a smaller stream adapter first.

## Adaptation Rules

- Remove Deno-only telemetry, custom inspect, `Deno.HttpClient`, permissions, worker, and WASM streaming integration.
- Replace Deno's `core.loadExtScript` module loading with funee's runtime bootstrap mechanism.
- Replace Deno's `primordials` usage with direct built-ins initially, unless funee later adds a hardened primordials layer.
- Replace Deno's WebIDL dependency with focused conversion helpers in `runtime/fetch-next/infra.js`.
- Keep JS-owned redirect handling. Rust HTTP clients must not auto-follow redirects for spec-compliant fetch.
