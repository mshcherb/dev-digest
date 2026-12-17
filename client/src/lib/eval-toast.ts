/* eval-toast.ts — our own text for an eval mutation that fails after its screen was closed. A mutation
   hook passes `closedMessage: evalClosedMessage("<action>")` in its `meta` (see `createQueryClient`); the
   toast is made outside React, so it reads the message file directly. It names the action that failed
   ("Could not save the eval case.") and never carries the server's or the provider's text. */
import { createTranslator } from "next-intl";
import evalMessages from "../../messages/en/eval.json";

const translate = createTranslator({ locale: "en", messages: { eval: evalMessages }, namespace: "eval" });

export type EvalClosedAction = keyof typeof evalMessages.closedToast;

/** The `meta.closedMessage` of a mutation: one fixed sentence per action, whatever the error was. */
export function evalClosedMessage(action: EvalClosedAction): (error: unknown) => string {
  return () => (translate as (key: string) => string)(`closedToast.${action}`);
}
