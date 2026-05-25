// Copyright 2018-2026 the Deno authors. MIT license.
// Adapted scaffold for funee. This file is not loaded by the runtime yet.

((global) => {
  "use strict";

  const HTTP_TOKEN_CODE_POINT_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
  const HTTP_TAB_OR_SPACE_PREFIX_RE = /^[\t\n\r ]+/;
  const HTTP_TAB_OR_SPACE_SUFFIX_RE = /[\t\n\r ]+$/;

  const byteLowerCase = (value) => String(value).toLowerCase();

  const httpTrim = (value) => {
    return String(value)
      .replace(HTTP_TAB_OR_SPACE_PREFIX_RE, "")
      .replace(HTTP_TAB_OR_SPACE_SUFFIX_RE, "");
  };

  const requiredArguments = (actual, required, prefix) => {
    if (actual < required) {
      throw new TypeError(`${prefix}: ${required} argument required, but only ${actual} present`);
    }
  };

  const toByteString = (value, prefix, context) => {
    const string = String(value);
    for (let i = 0; i < string.length; i++) {
      if (string.charCodeAt(i) > 255) {
        throw new TypeError(`${prefix}: ${context} is not a valid ByteString`);
      }
    }
    return string;
  };

  const serializeJSValueToJSONString = (data) => {
    const value = JSON.stringify(data);
    if (value === undefined) {
      throw new TypeError("Value is not JSON serializable");
    }
    return value;
  };

  global.__funeeFetchNext = {
    ...(global.__funeeFetchNext || {}),
    HTTP_TOKEN_CODE_POINT_RE,
    byteLowerCase,
    httpTrim,
    requiredArguments,
    serializeJSValueToJSONString,
    toByteString,
  };
})(globalThis);
