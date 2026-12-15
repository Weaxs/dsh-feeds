import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
export const home = mkdtempSync(join(tmpdir(), "feeds-test-"));
export const resolveDshHome = () => home;
export class TypertRemoteService {}
export const Remote = () => () => {};
const identity = <T>(value: T) => value;
export {
  identity as defineTool,
  identity as createSystemMessage,
  identity as createUserMessage,
};
