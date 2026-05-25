// Copyright 2018-2026 the Deno authors. MIT license.
// Adapted scaffold for funee. This file is not loaded by the runtime yet.

((global) => {
  "use strict";

  const {
    HTTP_TOKEN_CODE_POINT_RE,
    byteLowerCase,
    httpTrim,
    requiredArguments,
    toByteString,
  } = global.__funeeFetchNext;

  const kHeaderList = Symbol("header list");
  const kGuard = Symbol("guard");

  const checkHeaderValue = (value) => {
    for (let i = 0; i < value.length; i++) {
      const code = value.charCodeAt(i);
      if (code === 0x00 || code === 0x0a || code === 0x0d) return false;
    }
    return true;
  };

  const assertMutable = (headers) => {
    if (headers[kGuard] === "immutable") {
      throw new TypeError("Cannot change header: headers are immutable");
    }
  };

  const validateName = (name) => {
    if (!HTTP_TOKEN_CODE_POINT_RE.test(name)) {
      throw new TypeError(`Invalid header name: "${name}"`);
    }
  };

  const validateValue = (value) => {
    if (!checkHeaderValue(value)) {
      throw new TypeError(`Invalid header value: "${value}"`);
    }
  };

  const appendHeader = (headers, name, value) => {
    value = httpTrim(value);
    validateName(name);
    validateValue(value);
    assertMutable(headers);
    headers[kHeaderList].push([name, value]);
  };

  const getHeader = (list, name) => {
    const lowerName = byteLowerCase(name);
    const values = [];
    for (const entry of list) {
      if (byteLowerCase(entry[0]) === lowerName) values.push(entry[1]);
    }
    return values.length === 0 ? null : values.join(", ");
  };

  const sortedEntries = (list) => {
    const seen = Object.create(null);
    const entries = [];

    for (const [rawName, value] of list) {
      const name = byteLowerCase(rawName);
      if (name === "set-cookie") {
        entries.push([name, value]);
        continue;
      }

      const index = seen[name];
      if (index === undefined) {
        seen[name] = entries.length;
        entries.push([name, value]);
      } else {
        entries[index][1] = entries[index][1] ? `${entries[index][1]}, ${value}` : value;
      }
    }

    entries.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
    return entries;
  };

  const fillHeaders = (headers, init) => {
    if (init === undefined) return;

    if (init instanceof Headers) {
      for (const [name, value] of init) appendHeader(headers, name, value);
      return;
    }

    if (Array.isArray(init) || typeof init?.[Symbol.iterator] === "function") {
      for (const pair of init) {
        if (!pair || pair.length !== 2) {
          throw new TypeError(`Invalid header: length must be 2`);
        }
        appendHeader(headers, String(pair[0]), String(pair[1]));
      }
      return;
    }

    if (typeof init === "object" && init !== null) {
      for (const key of Object.keys(init)) appendHeader(headers, key, String(init[key]));
      return;
    }

    throw new TypeError("HeadersInit must be a Headers object, sequence, or record");
  };

  class Headers {
    constructor(init = undefined) {
      this[kHeaderList] = [];
      this[kGuard] = "none";
      fillHeaders(this, init);
    }

    append(name, value) {
      requiredArguments(arguments.length, 2, "Failed to execute 'append' on 'Headers'");
      appendHeader(this, toByteString(name, "Headers.append", "name"), toByteString(value, "Headers.append", "value"));
    }

    delete(name) {
      requiredArguments(arguments.length, 1, "Failed to execute 'delete' on 'Headers'");
      name = toByteString(name, "Headers.delete", "name");
      validateName(name);
      assertMutable(this);
      const lowerName = byteLowerCase(name);
      this[kHeaderList] = this[kHeaderList].filter((entry) => byteLowerCase(entry[0]) !== lowerName);
    }

    get(name) {
      requiredArguments(arguments.length, 1, "Failed to execute 'get' on 'Headers'");
      name = toByteString(name, "Headers.get", "name");
      validateName(name);
      return getHeader(this[kHeaderList], name);
    }

    has(name) {
      requiredArguments(arguments.length, 1, "Failed to execute 'has' on 'Headers'");
      name = toByteString(name, "Headers.has", "name");
      validateName(name);
      const lowerName = byteLowerCase(name);
      return this[kHeaderList].some((entry) => byteLowerCase(entry[0]) === lowerName);
    }

    set(name, value) {
      requiredArguments(arguments.length, 2, "Failed to execute 'set' on 'Headers'");
      name = toByteString(name, "Headers.set", "name");
      value = httpTrim(toByteString(value, "Headers.set", "value"));
      validateName(name);
      validateValue(value);
      assertMutable(this);

      const lowerName = byteLowerCase(name);
      let inserted = false;
      const next = [];
      for (const entry of this[kHeaderList]) {
        if (byteLowerCase(entry[0]) !== lowerName) {
          next.push(entry);
        } else if (!inserted) {
          next.push([name, value]);
          inserted = true;
        }
      }
      if (!inserted) next.push([name, value]);
      this[kHeaderList] = next;
    }

    getSetCookie() {
      return this[kHeaderList]
        .filter((entry) => byteLowerCase(entry[0]) === "set-cookie")
        .map((entry) => entry[1]);
    }

    entries() {
      return sortedEntries(this[kHeaderList])[Symbol.iterator]();
    }

    keys() {
      return sortedEntries(this[kHeaderList]).map((entry) => entry[0])[Symbol.iterator]();
    }

    values() {
      return sortedEntries(this[kHeaderList]).map((entry) => entry[1])[Symbol.iterator]();
    }

    forEach(callback, thisArg = undefined) {
      for (const [name, value] of this) callback.call(thisArg, value, name, this);
    }

    [Symbol.iterator]() {
      return this.entries();
    }
  }

  const headersFromHeaderList = (list, guard = "none") => {
    const headers = new Headers();
    headers[kHeaderList] = list;
    headers[kGuard] = guard;
    return headers;
  };

  const headerListFromHeaders = (headers) => headers[kHeaderList];
  const guardFromHeaders = (headers) => headers[kGuard];

  global.__funeeFetchNext = {
    ...global.__funeeFetchNext,
    Headers,
    fillHeaders,
    guardFromHeaders,
    headerListFromHeaders,
    headersFromHeaderList,
  };
})(globalThis);
