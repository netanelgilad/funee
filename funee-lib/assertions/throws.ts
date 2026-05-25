/**
 * Assertion helpers for thrown errors.
 */

import { assertion, Assertion } from "./Assertion.ts";
import { AssertionError } from "./AssertionError.ts";

type ThrowingFunction = () => unknown | Promise<unknown>;

const typeName = (value: unknown): string => {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
};

/**
 * Assert that a function throws, then apply an assertion to the thrown value.
 */
export const throws = (errorAssertion: Assertion<unknown>): Assertion<ThrowingFunction> => {
  return assertion(async (actual: unknown) => {
    if (typeof actual !== "function") {
      throw AssertionError({
        message: "Expected a function that throws but got " + typeName(actual),
        actual,
        expected: "throwing function",
        operator: "throws",
      });
    }

    try {
      await (actual as ThrowingFunction)();
    } catch (error) {
      await errorAssertion(error);
      return;
    }

    throw AssertionError({
      message: "Expected function to throw, but it completed successfully",
      actual: "completed successfully",
      expected: "thrown error",
      operator: "throws",
    });
  });
};

/**
 * Apply an assertion to the thrown error's constructor.
 */
export const errorInstanceOf = (constructorAssertion: Assertion<unknown>): Assertion<unknown> => {
  return assertion(async (error: unknown) => {
    if (error === null || (typeof error !== "object" && typeof error !== "function")) {
      throw AssertionError({
        message: "Expected thrown value to be an object with a constructor",
        actual: error,
        expected: "Error object",
        operator: "errorInstanceOf",
      });
    }

    await constructorAssertion((error as { constructor?: unknown }).constructor);
  });
};

/**
 * Apply an assertion to the thrown error's message.
 */
export const errorMessage = (messageAssertion: Assertion<string>): Assertion<unknown> => {
  return assertion(async (error: unknown) => {
    if (error === null || (typeof error !== "object" && typeof error !== "function") || typeof (error as { message?: unknown }).message !== "string") {
      throw AssertionError({
        message: "Expected thrown value to have a string message",
        actual: error,
        expected: "Error with message",
        operator: "errorMessage",
      });
    }

    await messageAssertion((error as { message: string }).message);
  });
};
