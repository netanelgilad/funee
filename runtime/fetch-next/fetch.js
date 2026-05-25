// Copyright 2018-2026 the Deno authors. MIT license.
// Adapted scaffold for funee. This file is not loaded by the runtime yet.

((global) => {
  "use strict";

  const {
    Request,
    fromInnerResponse,
    newInnerResponse,
    redirectStatus,
    toInnerRequest,
  } = global.__funeeFetchNext;

  const REQUEST_BODY_HEADER_NAMES = ["content-encoding", "content-language", "content-location", "content-type"];
  const REDIRECT_SENSITIVE_HEADER_NAMES = ["authorization", "proxy-authorization", "cookie"];

  const isSubdomain = (subdomain, domain) => {
    const dot = subdomain.length - domain.length - 1;
    return dot > 0 && subdomain[dot] === "." && subdomain.endsWith(domain);
  };

  const dropHeaders = (headerList, names) => {
    for (let i = 0; i < headerList.length; i++) {
      if (names.includes(headerList[i][0].toLowerCase())) {
        headerList.splice(i, 1);
        i--;
      }
    }
  };

  const httpRedirectFetch = async (request, response, terminator) => {
    const locationEntry = response.headerList.find((entry) => entry[0].toLowerCase() === "location");
    if (!locationEntry) return response;

    const currentUrl = new URL(request.urlList.at(-1));
    const locationUrl = new URL(locationEntry[1], response.urlList.at(-1) || undefined);
    if (locationUrl.hash === "") locationUrl.hash = currentUrl.hash;
    if (locationUrl.protocol !== "http:" && locationUrl.protocol !== "https:") {
      throw new TypeError("Can not redirect to a non HTTP(s) url");

    if (request.redirectCount === 20) throw new TypeError("Maximum number of redirects (20) reached");

    request.redirectCount++;

    if (((response.status === 301 || response.status === 302) && request.method === "POST") ||
      (response.status === 303 && request.method !== "GET" && request.method !== "HEAD")) {
      request.method = "GET";
      request.body = null;
      dropHeaders(request.headerList, REQUEST_BODY_HEADER_NAMES);
    }

    if ((locationUrl.protocol !== currentUrl.protocol && locationUrl.protocol !== "https:") ||
      (locationUrl.host !== currentUrl.host && !isSubdomain(locationUrl.host, currentUrl.host))) {
      dropHeaders(request.headerList, REDIRECT_SENSITIVE_HEADER_NAMES);
    }

    request.urlList.push(locationUrl.href);
    return await mainFetch(request, terminator);
  };

  const mainFetch = async (request, terminator) => {
    // Placeholder transport boundary. Future implementation calls:
    // const { requestRid, cancelRid } = op_fetch_start(...);
    // const resp = await op_fetch_send(requestRid);
    // and creates an InnerBody from resp.responseBodyRid.
    const transportFetch = global.__funeeFetchNextTransportFetch;
    if (typeof transportFetch !== "function") {
      throw new TypeError("fetch-next transport is not installed");
    }

    const response = await transportFetch(request, terminator);
    response.urlList = request.urlList.slice();

    if (redirectStatus(response.status)) {
      switch (request.redirect) {
        case "error":
          throw new TypeError("Encountered redirect while redirect mode is set to 'error'");
        case "manual":
          return response;
        case "follow":
          return await httpRedirectFetch(request, response, terminator);
      }
    }

    return response;
  };

  const fetch = async (input, init = undefined) => {
    const requestObject = new Request(input, init);
    const request = toInnerRequest(requestObject);
    const signal = request.signal;

    if (signal?.aborted) throw signal.reason;

    if (!request.headerList.some((entry) => entry[0].toLowerCase() === "accept")) {
      request.headerList.push(["Accept", "*/*"]);
    }
    if (!request.headerList.some((entry) => entry[0].toLowerCase() === "accept-language")) {
      request.headerList.push(["Accept-Language", "*"]);
    }

    const response = await mainFetch(request, signal);
    return fromInnerResponse(response);
  };

  global.__funeeFetchNext = {
    ...global.__funeeFetchNext,
    fetch,
    mainFetch,
    httpRedirectFetch,
  };
})(globalThis);
