/* eval-toast.ts — our own text for an eval mutation that fails after its screen was closed. A mutation
   hook passes `closedMessage: evalClosedMessage` in its `meta` (see `createQueryClient`); the toast is
   made outside React, so it reads the message file directly. Never the server's or provider's text. */
import { createTranslator } from "next-intl";
import evalMessages from "../../messages/en/eval.json";
import { evalErrorKey, evalErrorValues } from "./eval-format";

const translate = createTranslator({ locale: "en", messages: { eval: evalMessages }, namespace: "eval" });

export function evalClosedMessage(error: unknown): string {
  return (translate as (key: string, values?: Record<string, unknown>) => string)(evalErrorKey(error), evalErrorValues(error));
}
