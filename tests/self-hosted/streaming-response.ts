/// <reference path="../../funee-lib/host/index.d.ts" />

import { serve } from "host://http/server";
import {
  assertThat,
  is,
} from "../../funee-lib/assertions/index.ts";
import {
  scenario,
  runScenarios,
} from "../../funee-lib/validator/index.ts";
import { closure } from "../../funee-lib/macros/closure.ts";

const scenarios = [
  scenario({
    description: "http server :: streams response body chunks to client reader",
    verify: closure(async () => {
      await using server = serve({ port: 0 }, () => {
        const encoder = new TextEncoder();

        return new Response(
          new ReadableStream({
            async start(controller) {
              controller.enqueue(encoder.encode("first\n"));
              await new Promise((resolve) => setTimeout(resolve, 250));
              controller.enqueue(encoder.encode("second\n"));
              controller.close();
            },
          }),
          {
            headers: {
              "content-type": "text/plain",
            },
          },
        );
      });

      const response = await fetch(`http://127.0.0.1:${server.port}/stream`);
      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error("Expected response body reader");
      }
      const decoder = new TextDecoder();

      const first = await reader.read();
      const second = await reader.read();
      const end = await reader.read();

      await assertThat(response.status, is(200));
      await assertThat(response.headers.get("content-type"), is("text/plain"));
      await assertThat(first.done, is(false));
      await assertThat(decoder.decode(first.value), is("first\n"));
      await assertThat(second.done, is(false));
      await assertThat(decoder.decode(second.value), is("second\n"));
      await assertThat(end.done, is(true));
    }),
  }),
];

export default async () => {
  await runScenarios(scenarios);
};
