import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import type { Model } from "../src/types.ts";
import type { Models } from "../src/service.ts";

const base = process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent");
const managed = join(base, "bin", "pi");
const isolated = [
  "--no-tools",
  "--no-mcp",
  "--no-skills",
  "--no-extensions",
  "--no-context-files",
  "--no-prompt-templates",
  "--no-session",
];
export class PiRuntime {
  readonly dir: string;
  constructor(dir: string) {
    this.dir = dir;
  }
  current(): Model | null {
    try {
      const { defaultProvider: provider, defaultModel: model } = JSON.parse(
        readFileSync(join(base, "settings.json"), "utf8"),
      );
      return provider && model ? { provider, model } : null;
    } catch {
      return null;
    }
  }
  private run(args: string[], data = ""): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = execFile(
        existsSync(managed) ? managed : "pi",
        [...isolated, ...args],
        { cwd: this.dir, timeout: 120000, maxBuffer: 4 * 1024 * 1024 },
        (error, stdout) => {
          if (error)
            reject(
              Error(
                error.killed
                  ? "模型请求超时，请重试"
                  : "模型调用失败，请检查模型配置或重试",
              ),
            );
          else resolve(stdout);
        },
      );
      child.stdin?.on("error", () => {}).end(data);
    });
  }
  async listModels(): Promise<Models> {
    const current = this.current();
    try {
      const output = await this.run(["--list-models"]);
      const options = output
        .trim()
        .split("\n")
        .slice(1)
        .flatMap((line) => {
          const [provider, model] = line.trim().split(/\s+/);
          return provider && model
            ? [{ provider, model, label: `${provider} / ${model}` }]
            : [];
        });
      return { current, options, failed: [] };
    } catch {
      return { current: null, options: [], failed: ["Pi CLI"] };
    }
  }
  async complete(
    { provider, model }: Model,
    instruction: string,
    payload: unknown,
  ) {
    if (
      ![provider, model].every(
        (value) => typeof value === "string" && /^[^@\s-][^\s]*$/.test(value),
      )
    )
      throw Error("请检查模型配置");
    return this.run(
      [
        "-p",
        "--provider",
        provider,
        "--model",
        model,
        "--system-prompt",
        instruction,
      ],
      JSON.stringify(payload),
    );
  }
}
