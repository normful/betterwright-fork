import type { BetterWright } from "./client.js";
import type { Guardrails } from "./prompt.js";
import type { BetterWrightOptions } from "./public.js";
import type { UntrustedValue } from "./untrusted-value.js";

/**
 * Options for `createPiExtension`. The environment-backed fields name their
 * `BETTERWRIGHT_PI_*` counterpart inline (see docs/environment.md);
 * `browser`, `browserOptions`, `closeBrowserOnShutdown`, and `guardrails`
 * are programmatic-only.
 */
export interface PiExtensionOptions {
  /**
   * Attach the active page as an image after a tool call that produced none.
   * Default true (`BETTERWRIGHT_PI_AUTO_SCREENSHOT`).
   */
  autoScreenshot?: boolean;
  /**
   * A caller-supplied browser instead of the one the extension creates. Only
   * the methods the tools call need to exist.
   */
  browser?: Pick<
    BetterWright,
    "run" | "close" | "downloadPolicy" | "fillCredential"
  >;
  /** Constructor options for the browser the extension creates. */
  browserOptions?: BetterWrightOptions;
  /** Close the browser on host shutdown. Default true. */
  closeBrowserOnShutdown?: boolean;
  /**
   * @deprecated No effect on the Pi path: the extension no longer injects
   * `agentSystemPrompt()`. Use `agentSystemPrompt()` or
   * `runAgentTask({ guardrails })` directly. Setting it warns once.
   */
  guardrails?: Guardrails;
  /**
   * Browser-tool step budget; reaching it makes every further browser call
   * throw, so the model must answer from collected evidence
   * (`BETTERWRIGHT_PI_MAX_STEPS`).
   */
  maxSteps?: number;
  /**
   * Require `betterwright_browser_evidence` to be initialized with every
   * atomic task requirement before `betterwright_browser` will run
   * (`BETTERWRIGHT_PI_REQUIRE_EVIDENCE`).
   */
  requireEvidence?: boolean;
  /** BetterWright session name for the created browser. Default `"pi"`. */
  session?: string;
  /** HTTP(S) page to open once before the first tool call. */
  startUrl?: string;
  /** Directory for JSONL step traces and copied screenshots. */
  traceDir?: string;
}

/** How Pi reaches a registered tool. `deferred` tools are callable but not declared. */
export type PiToolExposure =
  | "direct"
  | "model-only"
  | "codemode"
  | "deferred"
  | "hidden";

/** MCP-style hints Pi hands to permission extensions. Pi does not verify them. */
export interface PiToolAnnotations {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

/** The group a tool belongs to; codemode's `describeNamespace()` looks tools up by it. */
export interface PiToolNamespace {
  name: string;
  aliases?: readonly string[];
  description?: string;
  instructions?: string;
}

/** The slice of Pi's extension API the extension uses. */
export interface PiExtensionApiLike {
  registerTool(tool: {
    name: string;
    label: string;
    description: string;
    /** One-line snippet for the default system prompt's available-tools section. */
    readonly promptSnippet?: string;
    /** Guideline bullets appended to the default system prompt while the tool is active. */
    readonly promptGuidelines?: readonly string[];
    /** How the model reaches the tool. Default `"direct"`. */
    exposure?: PiToolExposure;
    /** Group the tool belongs to, for codemode's namespace lookup. */
    namespace?: PiToolNamespace;
    /** Hints for permission extensions; Pi does not verify them. */
    annotations?: PiToolAnnotations;
    /** Whether registering the tool activates it. Only meaningful for `direct`. */
    defaultActive?: boolean;
    /** Per-tool concurrency override. */
    executionMode?: "sequential" | "parallel";
    parameters: object;
    execute(
      toolCallId: string,
      params: Record<string, UntrustedValue>,
      signal?: AbortSignal,
      onUpdate?: UntrustedValue,
      context?: {
        hasUI?: boolean;
        ui?: {
          confirm(title: string, message: string): Promise<boolean>;
        };
      },
    ): Promise<UntrustedValue>;
    /** Compact rendering of the tool call; throws to fall back to Pi's own rendering. */
    renderCall?(args: UntrustedValue, theme: UntrustedValue, context: UntrustedValue): UntrustedValue;
    /** Rendering of the tool result; throws to fall back to Pi's own rendering. */
    renderResult?(
      result: UntrustedValue,
      options: { readonly expanded: boolean; readonly isPartial: boolean },
      theme: UntrustedValue,
      context: UntrustedValue,
    ): UntrustedValue;
  }): void;
  registerCommand?(name: string, command: {
    description: string;
    handler(args: string, context: { ui: { notify(message: string, type: "info" | "error"): void } }): Promise<void>;
  }): void;
  /** Returns an unsubscribe function in Pi; the extension relies on that return type only loosely. */
  on(event: string, handler: (...args: any[]) => UntrustedValue): () => void;
  getActiveTools?(): string[];
  setActiveTools?(names: string[]): void;
  /** Absent on older hosts; the extension probes it with `isCallable` before use. */
  sendMessage?(
    message: {
      customType: string;
      content: UntrustedValue;
      display?: boolean;
      details?: UntrustedValue;
    },
    options?: { triggerTurn?: boolean; deliverAs?: "steer" | "followUp" | "nextTurn" },
  ): void;
}

/** A Pi extension entrypoint: registers the tools and lifecycle handlers. */
export type PiExtension = (pi: PiExtensionApiLike) => void;

/** A retained proof image, scoped to the lifetime of one extension session. */
export interface PiEvidenceArtifact {
  path: string;
  originalPath: string;
  mimeType: string;
  /** Set by get after checking the retained copy on disk. */
  available?: boolean;
}

export interface PiEvidenceRequirement {
  id: string;
  description: string;
  status: "pending" | "proven";
  evidence: string | null;
  proofStep: number | null;
  proofUrl: string | null;
  proofArtifacts: PiEvidenceArtifact[];
}

/** Full current or archived journey returned by betterwright_browser_evidence get. */
export interface PiEvidenceChecklist {
  name: string | null;
  audited: boolean;
  ready: boolean;
  pending: string[];
  requirements: PiEvidenceRequirement[];
}

/** JSON Schemas for the registered tools, exported for tests and audits.
 * Evidence operations: initialize, prove, audit, list (offset/limit <= 100),
 * and get (exact name). Default responses use archivedCount; list/get read
 * retained history without modifying active state. See SETUP.md.
 */
export const PI_BROWSER_PARAMETERS: Readonly<object>;
export const PI_LOGIN_PARAMETERS: Readonly<object>;
export const PI_EVIDENCE_PARAMETERS: Readonly<object>;
export const PI_VISIBILITY_PARAMETERS: Readonly<object>;

/**
 * Build the extension `pi install npm:betterwright` loads: registers
 * `betterwright_browser`, `betterwright_browser_evidence`,
 * `betterwright_browser_visibility`, and `betterwright_browser_login` (the last
 * only when the vault is enabled) with `deferred` exposure, so no description or
 * guidance reaches the request until a host reaches them. The operating
 * guidance ships as the `betterwright-browser` Pi skill in `pi-skills/`; the
 * extension injects no system prompt of its own. See SETUP.md §2.
 */
export function createPiExtension(options?: PiExtensionOptions): PiExtension;

declare const extension: PiExtension;
export default extension;
