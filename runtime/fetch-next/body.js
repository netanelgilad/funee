// Copyright 2018-2026 the Deno authors. MIT license.
// Adapted scaffold for funee. This file is not loaded by the runtime yet.

((global) => {
  "use strict";

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  const isArrayBuffer = (value) => value instanceof ArrayBuffer;
  const isArrayBufferView = (value) => ArrayBuffer.isView(value);
  const isReadableStream = (value) => value && typeof value.getReader === "function";

  const toUint8Array = (value) => {
    if (typeof value === "string") return encoder.encode(value);
    if (value instanceof Uint8Array) return value.slice();
    if (isArrayBuffer(value)) return new Uint8Array(value).slice();
    if (isArrayBufferView(value)) {
      return new Uint8Array(value.buffer, value.byteOffset, value.byteLength).slice();
    }
    throw new TypeError("Unsupported BodyInit");
  };

  const collectReadableStream = async (stream) => {
    const reader = stream.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value instanceof Uint8Array ? value : toUint8Array(value);
      chunks.push(chunk);
      total += chunk.byteLength;
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  };

  class InnerBody {
    constructor(source = new Uint8Array()) {
      this.source = source;
      this.consumed = false;
    }

    unusable() {
      return this.consumed || (isReadableStream(this.source) && this.source.locked);
    }

    async consume() {
      if (this.unusable()) throw new TypeError("Body already consumed");
      this.consumed = true;
      if (isReadableStream(this.source)) return await collectReadableStream(this.source);
      return this.source.slice();
    }

    clone() {
      if (this.unusable()) throw new TypeError("Body is unusable");
      if (isReadableStream(this.source)) {
        if (typeof this.source.tee !== "function") {
          throw new TypeError("Cannot clone streaming body without ReadableStream.tee");
        }
        const [first, second] = this.source.tee();
        this.source = first;
        return new InnerBody(second);
      }
      return new InnerBody(this.source.slice());
    }
  }

  const extractBody = (value) => {
    if (value === null || value === undefined) return { body: null, contentType: null };
    if (isReadableStream(value)) return { body: new InnerBody(value), contentType: null };
    const bytes = toUint8Array(value);
    const contentType = typeof value === "string" ? "text/plain;charset=UTF-8" : null;
    return { body: new InnerBody(bytes), contentType };
  };

  const packageData = (bytes, type) => {
    switch (type) {
      case "bytes":
        return bytes;
      case "ArrayBuffer":
        return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      case "text":
        return decoder.decode(bytes);
      case "JSON":
        return JSON.parse(decoder.decode(bytes));
      default:
        throw new TypeError(`Unsupported body package type: ${type}`);
    }
  };

  const mixinBody = (prototype, bodyGetter) => {
    Object.defineProperties(prototype, {
      body: {
        get() {
          const body = bodyGetter(this);
          if (body === null) return null;
          if (isReadableStream(body.source)) return body.source;
          return new ReadableStream({
            start(controller) {
              controller.enqueue(body.source.slice());
              controller.close();
            },
          });
        },
      },
      bodyUsed: {
        get() {
          const body = bodyGetter(this);
          return body !== null && body.consumed;
        },
      },
      bytes: { value: async function bytes() { return packageData(await bodyGetter(this).consume(), "bytes"); } },
      arrayBuffer: { value: async function arrayBuffer() { return packageData(await bodyGetter(this).consume(), "ArrayBuffer"); } },
      text: { value: async function text() { return packageData(await bodyGetter(this).consume(), "text"); } },
      json: { value: async function json() { return packageData(await bodyGetter(this).consume(), "JSON"); } },
    });
  };

  global.__funeeFetchNext = {
    ...global.__funeeFetchNext,
    InnerBody,
    extractBody,
    mixinBody,
    packageData,
  };
})(globalThis);
