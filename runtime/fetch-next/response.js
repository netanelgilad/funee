// Copyright 2018-2026 the Deno authors. MIT license.
// Adapted scaffold for funee. This file is not loaded by the runtime yet.

((global) => {
  "use strict";

  const {
    Headers,
    headerListFromHeaders,
    headersFromHeaderList,
    extractBody,
    mixinBody,
    serializeJSValueToJSONString,
  } = global.__funeeFetchNext;

  const kInner = Symbol("inner response");

  const nullBodyStatus = (status) => status === 101 || status === 204 || status === 205 || status === 304;
  const redirectStatus = (status) => status === 301 || status === 302 || status === 303 || status === 307 || status === 308;

  const newInnerResponse = (status = 200, statusText = "") => ({
    type: "default",
    status,
    statusText,
    headerList: [],
    body: null,
    urlList: [],
    error: undefined,
  });

  const initializeResponse = (response, bodyWithType, init = {}) => {
    const inner = response[kInner];
    const status = init.status === undefined ? 200 : Number(init.status);
    const statusText = init.statusText === undefined ? "" : String(init.statusText);

    if ((status < 200 || status > 599) && status !== 101) {
      throw new RangeError(`Invalid response status: ${status}`);
    }
    if (/[^\t\x20-\x7e\x80-\xff]/.test(statusText)) {
      throw new TypeError(`Invalid status text: "${statusText}"`);
    }

    inner.status = status;
    inner.statusText = statusText;
    if (init.headers !== undefined) inner.headerList = headerListFromHeaders(new Headers(init.headers));

    if (bodyWithType !== null) {
      if (nullBodyStatus(status)) throw new TypeError("Response with null body status cannot have body");
      inner.body = bodyWithType.body;
      if (bodyWithType.contentType !== null) {
        const headers = headersFromHeaderList(inner.headerList, "response");
        if (!headers.has("content-type")) headers.append("content-type", bodyWithType.contentType);
      }
    }
  };

  class Response {
    static error() {
      const response = new Response(null);
      response[kInner].type = "error";
      response[kInner].status = 0;
      return response;
    }

    static redirect(url, status = 302) {
      status = Number(status);
      if (!redirectStatus(status)) throw new RangeError(`Invalid redirect status code: ${status}`);
      return new Response(null, { status, headers: { Location: new URL(String(url), global.location?.href).href } });
    }

    static json(data, init = undefined) {
      const body = extractBody(serializeJSValueToJSONString(data));
      body.contentType = "application/json";
      const response = new Response(null);
      initializeResponse(response, body, init || {});
      return response;
    }

    constructor(body = null, init = {}) {
      this[kInner] = newInnerResponse();
      initializeResponse(this, body === null ? null : extractBody(body), init || {});
    }

    get type() { return this[kInner].type === "default" ? "basic" : this[kInner].type; }
    get status() { return this[kInner].status; }
    get ok() { return this.status >= 200 && this.status <= 299; }
    get statusText() { return this[kInner].statusText; }
    get headers() { return headersFromHeaderList(this[kInner].headerList, "response"); }
    get redirected() { return this[kInner].urlList.length > 1; }
    get url() {
      const url = this[kInner].urlList.at(-1);
      if (!url) return "";
      const parsed = new URL(url);
      parsed.hash = "";
      return parsed.href;
    }

    clone() {
      const cloned = new Response(null);
      const inner = this[kInner];
      cloned[kInner] = {
        ...inner,
        headerList: inner.headerList.map(([name, value]) => [name, value]),
        urlList: inner.urlList.slice(),
        body: inner.body ? inner.body.clone() : null,
      };
      return cloned;
    }
  }

  mixinBody(Response.prototype, (response) => response[kInner].body);

  const fromInnerResponse = (inner) => {
    const response = new Response(null);
    response[kInner] = inner;
    return response;
  };

  const toInnerResponse = (response) => response[kInner];

  global.__funeeFetchNext = {
    ...global.__funeeFetchNext,
    Response,
    fromInnerResponse,
    newInnerResponse,
    nullBodyStatus,
    redirectStatus,
    toInnerResponse,
  };
})(globalThis);
