// Copyright 2018-2026 the Deno authors. MIT license.
// Adapted scaffold for funee. This file is not loaded by the runtime yet.

((global) => {
  "use strict";

  const {
    Headers,
    headerListFromHeaders,
    headersFromHeaderList,
    HTTP_TOKEN_CODE_POINT_RE,
    extractBody,
    mixinBody,
  } = global.__funeeFetchNext;

  const kInner = Symbol("inner request");

  const forbiddenMethods = new Set(["CONNECT", "TRACE", "TRACK"]);
  const normalizedMethods = new Map([
    ["delete", "DELETE"], ["DELETE", "DELETE"],
    ["get", "GET"], ["GET", "GET"],
    ["head", "HEAD"], ["HEAD", "HEAD"],
    ["options", "OPTIONS"], ["OPTIONS", "OPTIONS"],
    ["post", "POST"], ["POST", "POST"],
    ["put", "PUT"], ["PUT", "PUT"],
  ]);

  const validateAndNormalizeMethod = (method) => {
    if (!HTTP_TOKEN_CODE_POINT_RE.test(method)) throw new TypeError("Method is not valid");
    const upper = method.toUpperCase();
    if (forbiddenMethods.has(upper)) throw new TypeError("Method is forbidden");
    return normalizedMethods.get(method) || method;
  };

  const cloneHeaderList = (headers) => headerListFromHeaders(headers).map(([name, value]) => [name, value]);

  class Request {
    constructor(input, init = {}) {
      let url;
      let method = "GET";
      let headers = new Headers();
      let body = null;
      let redirect = "follow";
      let signal = null;

      if (input instanceof Request) {
        const inner = input[kInner];
        url = inner.url;
        method = inner.method;
        headers = headersFromHeaderList(inner.headerList.map(([name, value]) => [name, value]), "request");
        body = inner.body ? inner.body.clone() : null;
        redirect = inner.redirect;
        signal = inner.signal;
      } else {
        url = new URL(String(input), global.location?.href).href;
      }

      if (init.method !== undefined) method = validateAndNormalizeMethod(String(init.method));
      if (init.headers !== undefined) headers = new Headers(init.headers);
      if (init.redirect !== undefined) {
        if (!["follow", "error", "manual"].includes(init.redirect)) throw new TypeError("Invalid redirect mode");
        redirect = init.redirect;
      }
      if (init.signal !== undefined) signal = init.signal;

      const initBody = init.body !== undefined && init.body !== null ? extractBody(init.body).body : body;
      if ((method === "GET" || method === "HEAD") && initBody !== null) {
        throw new TypeError("Request with GET/HEAD method cannot have body");
      }

      this[kInner] = {
        url,
        method,
        headerList: cloneHeaderList(headers),
        body: initBody,
        redirect,
        redirectCount: 0,
        urlList: [url],
        signal,
      };
    }

    get method() { return this[kInner].method; }
    get url() { return this[kInner].url; }
    get headers() { return headersFromHeaderList(this[kInner].headerList, "request"); }
    get redirect() { return this[kInner].redirect; }
    get signal() { return this[kInner].signal; }

    clone() {
      return new Request(this);
    }
  }

  mixinBody(Request.prototype, (request) => request[kInner].body);

  const toInnerRequest = (request) => request[kInner];

  global.__funeeFetchNext = {
    ...global.__funeeFetchNext,
    Request,
    toInnerRequest,
    validateAndNormalizeMethod,
  };
})(globalThis);
