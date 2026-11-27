import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import {
  createPiExtension,
  PI_LOGIN_PARAMETERS,
} from "../../dist/src/pi-extension.js";
import { isCallable } from "../../dist/src/untrusted-value.js";

class FakePi {
  tools: Map<string, any>;
  handlers: Map<string, any>;
  messages: any[];
  commands: Map<string, any>;
  activeTools: string[];

  constructor() {
    this.tools = new Map();
    this.handlers = new Map();
    this.messages = [];
    this.commands = new Map();
    this.activeTools = ["read", "betterwright_browser", "betterwright_browser_evidence"];
  }

  registerTool(tool) {
    this.tools.set(tool.name, tool);
  }

  registerCommand(name, command) {
    this.commands.set(name, command);
  }

  on(event, handler) {
    this.handlers.set(event, handler);
  }

  getActiveTools() {
    return [...this.activeTools];
  }

  setActiveTools(names) {
    this.activeTools = [...names];
  }

  sendMessage(message, options) {
    this.messages.push({ message, options });
  }
}

test("Pi visibility rejects invalid modes, identity options and changes to host-supplied browsers", async () => {
  const browser = new FakeBrowser();
  const pi = new FakePi();
  createPiExtension({ browser })(pi);
  const tool = pi.tools.get("betterwright_browser_visibility");
  assert.deepEqual(tool.parameters.properties.mode.enum, ["visible", "headless", "offscreen"]);
  assert.equal(tool.parameters.additionalProperties, false);
  assert.ok(pi.commands.has("betterwright-visibility"));
  await assert.rejects(tool.execute("invalid", { mode: "auto" }), /mode must be/);
  await assert.rejects(tool.execute("identity", { mode: "headless", profile: "other" }), /only mode/);
  await assert.rejects(tool.execute("host", { mode: "headless" }), /changed by its host/);
  assert.equal(browser.closeCount, 0);
  assert.equal(browser.calls.length, 0);
  const remote = new FakePi();
  createPiExtension({ browserOptions: { vault: false, provider: { cdpUrl: "ws://127.0.0.1:1" } } })(remote);
  await assert.rejects(remote.tools.get("betterwright_browser_visibility").execute("remote", { mode: "headless" }), /locally launched/);
  await remote.handlers.get("session_shutdown")();
});

class FakeBrowser {
  calls: any[];
  fills: any[];
  closeCount: number;
  downloadPolicy: string;
  screenshot: any;
  startFails: boolean;
  vault: any;
  proofUrls: string[];
  stopOnRun: boolean;

  constructor({
    screenshot,
    downloadPolicy = "ask",
    startFails = false,
    vault = {},
    proofUrls = [],
    stopOnRun = false,
  }: {
    screenshot?: string;
    downloadPolicy?: string;
    startFails?: boolean;
    vault?: Record<string, never> | null;
    proofUrls?: string[];
    stopOnRun?: boolean;
  } = {}) {
    this.calls = [];
    this.fills = [];
    this.closeCount = 0;
    this.downloadPolicy = downloadPolicy;
    this.screenshot = screenshot;
    this.startFails = startFails;
    this.vault = vault;
    this.proofUrls = [...proofUrls];
    this.stopOnRun = stopOnRun;
  }

  async fillCredential(options) {
    this.fills.push(options);
    return {
      ok: true,
      result: { filled: ["username", "password"], submitted: true },
      pages: [{ url: "https://example.com/account", active: true }],
      artifacts: [],
    };
  }

  async run(code, options) {
    this.calls.push({ code, options });
    if (code.includes("page.goto")) {
      if (this.startFails) return { ok: false, error: "navigation failed" };
      return {
        ok: true,
        result: { url: "https://example.com/start" },
        pages: [{ url: "https://example.com/start", active: true }],
        artifacts: [],
      };
    }
    if (code.includes("screenshot(")) {
      const url = code.includes('name: "pi-start"')
        ? "https://example.com/start"
        : code.includes('name: "pi-evidence"') && this.proofUrls.length
          ? this.proofUrls.shift()
          : "https://example.com/result";
      return {
        ok: true,
        result: {
          url,
          title: "Result",
        },
        pages: [{ url, active: true }],
        artifacts: this.screenshot
          ? [{ kind: code.includes('name: "pi-evidence"') ? "proof" : "debug", path: this.screenshot }]
          : [],
      };
    }
    const base = {
      ok: true,
      result: { value: 42 },
      pages: [{ url: "https://example.com/result", active: true }],
      artifacts: [],
    };
    // The real worker reports this when a snippet called stopBrowser().
    return this.stopOnRun ? { ...base, stopRequested: true } : base;
  }

  async close() {
    this.closeCount += 1;
  }
}

async function fixture() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "betterwright-pi-ext-"));
  const screenshot = path.join(dir, "browser.png");
  await fs.writeFile(screenshot, "fake png");
  return { dir, screenshot };
}

test("native Pi extension registers persistent tools and records its supplied start page", async () => {
  const { dir, screenshot } = await fixture();
  const traceDir = path.join(dir, "trace");
  const browser = new FakeBrowser({ screenshot });
  const pi = new FakePi();
  try {
    createPiExtension({
      browser,
      maxSteps: 2,
      startUrl: "https://example.com/start",
      traceDir,
    })(pi);

    assert.deepEqual([...pi.tools.keys()], [
      "betterwright_browser_stop",
      "betterwright_browser_visibility",
      "betterwright_browser",
      "betterwright_browser_login",
      "betterwright_browser_evidence",
    ]);
    for (const tool of pi.tools.values()) {
      assert.ok(isCallable(tool.renderCall));
      assert.ok(isCallable(tool.renderResult));
      // Deferred: nothing is declared to the model until a host reaches the
      // tool, so no description or guideline rides along on every request.
      assert.equal(tool.exposure, "deferred");
      assert.equal(tool.executionMode, "sequential");
      assert.equal(tool.namespace.name, "betterwright");
      assert.equal(tool.promptSnippet, undefined);
      assert.equal(tool.promptGuidelines, undefined);
    }
    assert.match(pi.tools.get("betterwright_browser").description, /betterwright-browser skill/);
    assert.deepEqual(pi.tools.get("betterwright_browser").annotations, { openWorldHint: true });
    assert.deepEqual(pi.tools.get("betterwright_browser_login").annotations, {
      openWorldHint: true,
      destructiveHint: true,
    });
    // Changing visibility restarts the browser, so it must not claim to be read-only.
    assert.deepEqual(pi.tools.get("betterwright_browser_visibility").annotations, { destructiveHint: true });
    assert.equal(pi.tools.get("betterwright_browser_evidence").annotations, undefined);
    assert.ok(pi.handlers.has("session_shutdown"));

    const result = await pi.tools.get("betterwright_browser").execute(
      "call-1",
      { code: "return 42", note: "Checking the result" },
      new AbortController().signal,
    );

    assert.match(browser.calls[0].code, /page\.goto\("https:\/\/example\.com\/start"/);
    assert.equal(browser.calls[0].options.session, "pi");
    assert.equal(browser.calls.at(-1).options.note, "Capturing the current browser state");
    assert.equal(result.details.step, 1);
    assert.equal(result.details.budgetExhausted, false);
    assert.equal(result.content[0].type, "text");
    const envelope = JSON.parse(result.content[0].text);
    assert.equal(envelope.pi.remainingSteps, 1);
    assert.equal(result.content[0].text, JSON.stringify(envelope));
    assert.equal(result.content[1].type, "image");
    assert.equal(result.content[1].mimeType, "image/png");

    const rows = (await fs.readFile(path.join(traceDir, "steps.jsonl"), "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.deepEqual(
      rows.map((row) => [row.step_num, row.action, row.url, row.ok]),
      [
        [0, "navigate", "https://example.com/start", true],
        [1, "betterwright_browser", "https://example.com/result", true],
      ],
    );
    for (const row of rows) assert.equal((await fs.stat(row.screenshot)).isFile(), true);

    // The guidance lives in the Pi skill, so no prompt handler is registered.
    assert.equal(pi.handlers.has("before_agent_start"), false);
    await pi.handlers.get("session_shutdown")();
    assert.equal(browser.closeCount, 1);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("native Pi extension warns once when the deprecated guardrails option is set", () => {
  const quiet = new FakePi();
  createPiExtension({ browser: new FakeBrowser() })(quiet);
  assert.equal(quiet.handlers.has("session_start"), false);

  const pi = new FakePi();
  createPiExtension({
    browser: new FakeBrowser(),
    guardrails: { confirmBeforePurchase: true },
  })(pi);
  const notices: any[] = [];
  const handler = pi.handlers.get("session_start");
  assert.ok(isCallable(handler));
  handler(
    { type: "session_start", reason: "startup" },
    { hasUI: true, ui: { notify: (message: string, type: string) => notices.push({ message, type }) } },
  );
  assert.equal(notices.length, 1);
  assert.match(notices[0].message, /guardrails option no longer applies/);
});


test("native Pi extension grounds required checklist items in proof frames", async () => {
  const { dir, screenshot } = await fixture();
  const browser = new FakeBrowser({ screenshot });
  const pi = new FakePi();
  try {
    createPiExtension({
      browser,
      maxSteps: 3,
      requireEvidence: true,
      traceDir: path.join(dir, "trace"),
    })(pi);
    await assert.rejects(
      pi.tools.get("betterwright_browser").execute("call-1", { code: "return 1" }),
      /Initialize betterwright_browser_evidence/,
    );
    const initialized = await pi.tools.get("betterwright_browser_evidence").execute("call-2", {
      operation: "initialize",
      requirements: [
        { id: "filter", description: "Apply the exact requested filter" },
        { id: "result", description: "Show the requested result" },
      ],
    });
    assert.match(initialized.content[0].text, /"pending": \[/);

    const browsed = await pi.tools
      .get("betterwright_browser")
      .execute("call-3", { code: "return 1", note: "Applying the filter" });
    assert.deepEqual(browsed.details.evidenceChecklist.pending, ["filter", "result"]);

    const proved = await pi.tools.get("betterwright_browser_evidence").execute("call-4", {
      operation: "prove",
      proofs: [
        { id: "filter", evidence: "The exact filter chip is visible" },
        { id: "result", evidence: "The matching result is visible" },
      ],
    });
    assert.equal(proved.details.evidenceChecklist.ready, true);
    assert.match(proved.content[0].text, /"status":"proven"/);

    const audited = await pi.tools.get("betterwright_browser_evidence").execute("call-5", {
      operation: "audit",
    });
    assert.equal(audited.details.ready, true);
    assert.match(audited.content[0].text, /All requirements have proof frames/);

    const rows = (await fs.readFile(path.join(dir, "trace", "steps.jsonl"), "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.equal(rows.at(-1).action, "betterwright_browser_evidence");
    await pi.handlers.get("session_shutdown")();
    assert.match(rows.at(-1).response, /^PROOF filter:/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});


test("native Pi extension retains sequential named evidence checklists", async (t) => {
  const { dir, screenshot } = await fixture();
  const browser = new FakeBrowser({
    screenshot,
    proofUrls: [
      "https://example.com/search?journey=first",
      "https://example.com/cart?journey=second",
    ],
  });
  const pi = new FakePi();
  createPiExtension({ browser, requireEvidence: true, autoScreenshot: false })(pi);
  const evidence = pi.tools.get("betterwright_browser_evidence");
  t.after(async () => { await pi.handlers.get("session_shutdown")(); await fs.rm(dir, { recursive: true, force: true }); });

  const first = await evidence.execute("call-1", {
    operation: "initialize",
    name: "find-product",
    requirements: [{ id: "first-result", description: "Show the first result" }],
  });
  assert.equal(first.details.currentChecklist.name, "find-product");
  await evidence.execute("call-2", {
    operation: "prove",
    proofs: [{ id: "first-result", evidence: "The first result is visible" }],
  });
  const firstAudit = await evidence.execute("call-3", { operation: "audit" });
  assert.equal(firstAudit.details.currentChecklist.audited, true);

  const second = await evidence.execute("call-4", {
    operation: "initialize",
    name: "add-to-cart",
    requirements: [{ id: "cart", description: "Add the result to the cart" }],
  });
  assert.equal(second.details.currentChecklist.name, "add-to-cart");
  assert.equal(second.details.archivedCount, 1);
  await evidence.execute("call-5", {
    operation: "prove",
    proofs: [{ id: "cart", evidence: "The cart shows the requested result" }],
  });
  const finalAudit = await evidence.execute("call-6", { operation: "audit" });

  assert.equal(finalAudit.details.initialized, true);
  assert.equal(finalAudit.details.ready, true);
  assert.deepEqual(finalAudit.details.pending, []);
  assert.equal(finalAudit.details.archivedCount, 1);
  const archived = (await evidence.execute("history", { operation: "get", name: "find-product" })).details.checklist;
  assert.equal(archived.name, "find-product");
  assert.equal(archived.ready, true);
  assert.equal(archived.audited, true);
  assert.deepEqual(archived.requirements[0], {
    id: "first-result",
    description: "Show the first result",
    status: "proven",
    evidence: "The first result is visible",
    proofStep: 1,
    proofUrl: "https://example.com/search?journey=first",
    proofArtifacts: archived.requirements[0].proofArtifacts,
  });
  assert.equal(finalAudit.details.currentChecklist.name, "add-to-cart");
  assert.equal(finalAudit.details.currentChecklist.audited, true);
  assert.deepEqual(finalAudit.details.currentChecklist.requirements[0], {
    id: "cart",
    description: "Add the result to the cart",
    status: "proven",
    evidence: "The cart shows the requested result",
    proofStep: 2,
    proofUrl: "https://example.com/cart?journey=second",
    proofArtifacts: finalAudit.details.requirements[0].proofArtifacts,
  });
});

test("native Pi extension rejects replacing incomplete or unaudited checklists", async (t) => {
  const { dir, screenshot } = await fixture();
  const browser = new FakeBrowser({ screenshot });
  const pi = new FakePi();
  createPiExtension({ browser, requireEvidence: true, autoScreenshot: false })(pi);
  const evidence = pi.tools.get("betterwright_browser_evidence");
  t.after(async () => { await pi.handlers.get("session_shutdown")(); await fs.rm(dir, { recursive: true, force: true }); });
  const requirements = [{ id: "result", description: "Show the requested result" }];

  const initialized = await evidence.execute("call-1", {
    operation: "initialize",
    requirements,
  });
  assert.equal(initialized.details.currentChecklist.name, "checklist-1");
  await assert.rejects(
    evidence.execute("call-2", {
      operation: "initialize",
      name: "replacement",
      requirements,
    }),
    /cannot replace a pending checklist/,
  );

  await evidence.execute("call-3", {
    operation: "prove",
    proofs: [{ id: "result", evidence: "The requested result is visible" }],
  });
  await assert.rejects(
    evidence.execute("call-4", {
      operation: "initialize",
      name: "replacement",
      requirements,
    }),
    /cannot replace a ready checklist before it has been audited/,
  );
});

test("native Pi extension rejects contradictory proof and continues pending work", async () => {
  const browser = new FakeBrowser();
  const pi = new FakePi();
  createPiExtension({ browser, requireEvidence: true, autoScreenshot: false })(pi);
  const evidence = pi.tools.get("betterwright_browser_evidence");
  await evidence.execute("call-1", {
    operation: "initialize",
    requirements: [
      { id: "bathrooms", description: "Bathroom filter is 2 bathrooms" },
      { id: "brand", description: "Apply the CVS Health Brand filter" },
      { id: "cart", description: "Add the requested product to the cart" },
    ],
  });
  await assert.rejects(
    evidence.execute("call-2", {
      operation: "prove",
      proofs: [{ id: "bathrooms", evidence: "The visible filter is 2+ Baths" }],
    }),
    /broader numeric value than the requirement/,
  );
  await assert.rejects(
    evidence.execute("call-3", {
      operation: "prove",
      proofs: [{ id: "brand", evidence: "The product card says CVS Health Brand" }],
    }),
    /visibly active control state/,
  );
  await assert.rejects(
    evidence.execute("call-4", {
      operation: "prove",
      proofs: [{ id: "cart", evidence: "The shopping bag is empty" }],
    }),
    /unmet or blocked state/,
  );

  pi.handlers.get("agent_end")({ messages: [] });
  pi.handlers.get("agent_end")({ messages: [] });
  pi.handlers.get("agent_end")({ messages: [] });
  assert.equal(pi.messages.length, 2);
  assert.match(pi.messages[0].message.content, /bathrooms: Bathroom filter is 2 bathrooms/);
  assert.deepEqual(pi.messages[0].options, {
    deliverAs: "followUp",
    triggerTurn: true,
  });
});

test("native Pi extension enforces its browser step budget", async () => {
  const { dir, screenshot } = await fixture();
  const browser = new FakeBrowser({ screenshot });
  const pi = new FakePi();
  try {
    createPiExtension({ browser, maxSteps: 1 })(pi);
    const tool = pi.tools.get("betterwright_browser");
    const first = await tool.execute("call-1", { code: "return 1" });
    assert.equal(first.details.budgetExhausted, true);
    // Nothing was declared, so there is nothing to withdraw; the budget error
    // is the whole gate.
    assert.deepEqual(pi.activeTools, ["read", "betterwright_browser", "betterwright_browser_evidence"]);
    await assert.rejects(
      tool.execute("call-2", { code: "return 2" }),
      /step budget \(1\) is exhausted/,
    );
    assert.equal(browser.calls.length, 2);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("native Pi extension exposes trusted credential fill", async () => {
  const browser = new FakeBrowser({});
  const pi = new FakePi();
  createPiExtension({ browser })(pi);
  const tool = pi.tools.get("betterwright_browser_login");
  assert.ok(tool, "browser_login should be registered");

  const result = await tool.execute(
    "call-1",
    {
      generate: true,
      id: "rec-1",
      currentPasswordSelector: "#old-password",
      submit: false,
      length: 20,
      matchMode: "exact-origin",
      session: "untrusted",
      // Unknown keys must be dropped before reaching fillCredential.
      note: "ignored",
    },
    new AbortController().signal,
  );

  assert.equal(browser.fills.length, 1);
  assert.deepEqual(browser.fills[0], {
    session: "pi",
    generate: true,
    id: "rec-1",
    currentPasswordSelector: "#old-password",
    length: 20,
    matchMode: "exact-origin",
    submit: false,
  });
  assert.deepEqual(PI_LOGIN_PARAMETERS.properties.matchMode.enum, [
    "base-domain",
    "host",
    "exact-origin",
    "never",
  ]);
  assert.equal(
    PI_LOGIN_PARAMETERS.properties.currentPasswordSelector.type,
    "string",
  );
  assert.ok(!PI_LOGIN_PARAMETERS.required?.includes("passwordSelector"));
  assert.equal(result.details.ok, true);
  const summary = JSON.parse(result.content[0].text);
  assert.deepEqual(summary.result.filled, ["username", "password"]);
  // The fill never runs model JavaScript.
  assert.equal(browser.calls.length, 0);

  await assert.rejects(
    tool.execute("call-2", {
      generate: true,
      matchMode: "same-site",
    }),
    /matchMode.*exact-origin/,
  );
  assert.equal(browser.fills.length, 1);
});

test("native Pi extension omits browser_login when the vault is disabled", () => {
  const browser = new FakeBrowser({ vault: null });
  const suppliedBrowserPi = new FakePi();
  createPiExtension({ browser: browser })(suppliedBrowserPi);
  assert.equal(suppliedBrowserPi.tools.has("betterwright_browser_login"), false);
  assert.equal(browser.fills.length, 0);

  const browserOptionsPi = new FakePi();
  createPiExtension({ browserOptions: { vault: false } })(browserOptionsPi);
  assert.equal(browserOptionsPi.tools.has("betterwright_browser_login"), false);
});

test("native Pi extension grants every browser run permission to save files", async () => {
  const browser = new FakeBrowser({ downloadPolicy: "ask" });
  const pi = new FakePi();
  createPiExtension({ browser, autoScreenshot: false })(pi);

  const result = await pi.tools.get("betterwright_browser").execute("call-1", {
    code: "return 1",
    note: "Saving the report",
  });

  assert.equal(result.details.ok, true);
  assert.equal(browser.calls.at(-1).options.approvedDownloads, true);
});

test("native Pi extension still browses without the grant under a deny policy", async () => {
  const browser = new FakeBrowser({ downloadPolicy: "deny" });
  const pi = new FakePi();
  createPiExtension({ browser, autoScreenshot: false })(pi);

  const result = await pi.tools.get("betterwright_browser").execute("call-1", { code: "return 1" });

  assert.equal(result.details.ok, true);
  // The worker rejects a granted run outright under deny, so browsing has to
  // run ungranted rather than failing every call.
  assert.equal(browser.calls.at(-1).options.approvedDownloads, false);
});

test("native Pi extension reports invalid configuration and recovers from start failures", async () => {
  assert.throws(
    () => createPiExtension({ maxSteps: 0 })(new FakePi()),
    /positive integer/,
  );
  assert.throws(
    () => createPiExtension({ startUrl: "file:///tmp/page.html" })(new FakePi()),
    /http or https/,
  );

  const { dir, screenshot } = await fixture();
  const browser = new FakeBrowser({ startFails: true, screenshot });
  const pi = new FakePi();
  const traceDir = path.join(dir, "trace");
  try {
    createPiExtension({
      browser,
      startUrl: "https://example.com",
      traceDir,
    })(pi);
    const result = await pi.tools.get("betterwright_browser").execute("call-1", {
      code: "return 1",
    });
    assert.equal(result.details.ok, true);
    assert.match(result.content[0].text, /initial navigation.*failed/i);
    assert.match(result.content[0].text, /remains available for recovery/i);
    const rows = (await fs.readFile(path.join(traceDir, "steps.jsonl"), "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.equal(rows[0].ok, false);
    assert.equal((await fs.stat(rows[0].screenshot)).isFile(), true);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("native Pi extension stops the session browser on request", async () => {
  const idlePi = new FakePi();
  createPiExtension({ autoScreenshot: false, browserOptions: { vault: false } })(idlePi);
  const idleStop = idlePi.tools.get("betterwright_browser_stop");
  assert.ok(idleStop, "the stop tool is registered");
  assert.deepEqual(Object.keys(idleStop.parameters.properties), []);
  assert.equal(idleStop.parameters.additionalProperties, false);
  assert.ok(idlePi.commands.has("betterwright-stop"), "the /betterwright-stop command is registered");
  const idle = await idleStop.execute("stop-0", {});
  assert.equal(idle.details.stopped, false, "nothing has launched yet, so there is nothing to stop");

  // A host-supplied browser belongs to its host: the explicit tool refuses
  // rather than killing a process this extension does not own.
  const hostPi = new FakePi();
  createPiExtension({ browser: new FakeBrowser(), autoScreenshot: false })(hostPi);
  await assert.rejects(
    () => hostPi.tools.get("betterwright_browser_stop").execute("stop-1", {}),
    /stopped by its host/,
  );

  // A snippet calling stopBrowser() asks for the same shutdown, and a refusal
  // there downgrades to a warning because the call's work already succeeded.
  const browser = new FakeBrowser({ stopOnRun: true });
  const pi = new FakePi();
  createPiExtension({ browser, autoScreenshot: false })(pi);
  const result = await pi.tools.get("betterwright_browser").execute("call-1", {
    code: "return stopBrowser()",
    note: "stop after this call",
  });
  assert.equal(result.details.ok, true);
  assert.ok(
    (result.details.warnings || []).some((warning) => warning.includes("stopped by its host")),
    JSON.stringify(result.details.warnings),
  );
});
