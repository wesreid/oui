/**
 * A product's eval configuration: its suites, where their
 * recordings live, the channels it serves, its model, and its real agent
 * configuration, which the harness runs through the SDK's own turn runner.
 */
import type { ApprovalChannel, MessageInput } from '@ouispec/agent-core';
import type { AgentEvalScenario, AgentEvalSuite, AgentEvalTextMatcher } from '@ouispec/contract';
import type { AgentRuntimeConfig, LanguageModel, ProviderOptions, ToolExecutionContext, ToolExecutionResult } from '@ouispec/agent-worker';
import type { JudgeOptions } from './judge.js';
import type { EvalHistory } from './memory.js';
import type { EvalCandidate, EvalJudgeModel } from './models.js';
import type { EvalPageSource } from './page.js';

/**
 * How a run reaches the model:
 * - `replay`: from the recordings, with no network and no credentials (CI);
 * - `record`: the live model, and the recordings are written;
 * - `live`: the live model, and nothing is written.
 */
export type EvalMode = 'replay' | 'record' | 'live';

/** What a channel changes about a turn. */
export interface EvalChannel {
  /**
   * How the customer confirms an approval: `ui` (the card, the default), or a
   * conversation channel (`chat`, `sms`, `voice`, `phone`), where the readback
   * is sent and their next message confirms it. The turn carries it as its
   * `channel`.
   */
  approvals?: ApprovalChannel;
  /** What every customer message carries as `context.input`: `{ mode: 'voice', language }` marks it spoken. */
  input?: MessageInput;
  /** What every turn on this channel carries as its context, after the suite's. */
  context?: Record<string, unknown>;
}

/**
 * The parts of the product's agent configuration a turn runs with: the same
 * ones its worker is given. The harness keeps every one of them and replaces
 * only what reaches the outside (the model's network, storage, the realtime
 * server, each tool's execution).
 */
export type EvalAgentConfig = Pick<
  AgentRuntimeConfig<unknown>,
  | 'tools'
  | 'persona'
  | 'systemPrompt'
  | 'toolPolicy'
  | 'turnPolicy'
  | 'maxRounds'
  | 'maxTokens'
  | 'temperature'
  | 'toolTimeoutMs'
  | 'turnDeadlineMs'
  | 'retries'
  | 'beforeTurn'
  | 'filterEvent'
  | 'modelProviderOptions'
  | 'forcedToolChoice'
  | 'requireReplyBeforeChoice'
  | 'textOf'
> & {
  /**
   * The host's say before an approval is asked for, as its worker has it: its
   * display copy (`preview`) and its check (`validateBeforeApproval`). The
   * store is the harness's own.
   */
  approvals?: Pick<NonNullable<AgentRuntimeConfig<unknown>['approvals']>, 'preview' | 'validateBeforeApproval'>;
  /**
   * How the worker works the page, as its worker has it: how long it waits
   * for an answer, and how much of the page's index, state and answers the
   * model is given. The channel is the harness's: the scenario's page
   * answers, or, with none, nothing does.
   */
  uiActions?: Omit<NonNullable<AgentRuntimeConfig<unknown>['uiActions']>, 'channel'>;
};

/** What the model factory is handed: the fetch every model request must go through, and why the model is wanted. */
export interface EvalModelSeam {
  /** Pass it to the provider (`createAmazonBedrock({ fetch })`, `createOpenAI({ fetch })`): it replays, records or passes through. */
  fetch: typeof globalThis.fetch;
  mode: EvalMode;
  /** `agent` for the turns; `judge` for a rubric's verdict. */
  purpose: 'agent' | 'judge';
  /**
   * In a model matrix, for `purpose: 'agent'`: the candidate to build, by its
   * `id`. The run checks that the model built is that one.
   */
  candidate?: EvalCandidate;
  /** For `purpose: 'judge'`, when the configuration names it (`judgeModel`): the judge to build, by its `id`. */
  judgeModel?: EvalJudgeModel;
}

/** What one of the agent's turns may use, for a run's cost estimate: a turn's own `usage` bounds come first. */
export interface EvalTurnBudget {
  /** The input tokens of all its model calls together. */
  inputTokens: number;
  /** The output tokens of all its model calls together. */
  outputTokens: number;
  /** The share of its input read from the prompt cache, where the model has one (0 to 1). Default 0. */
  cachedShare?: number;
}

/**
 * What an estimate takes for what a suite does not say. A turn's budget is
 * its expectation's `usage` bounds: `inputTokens.max` (or
 * `callInputTokens.max` × `modelCalls.max`), `outputTokens.max` and
 * `cachedShare.min`; a turn that does not bound them takes `turn`'s.
 */
export interface EvalBudgets {
  /** Every turn's budget where its own expectation gives none. */
  turn?: EvalTurnBudget;
  /** One verdict of the judge. Default: 2,000 input tokens, and the judge's `maxOutputTokens` (1,024) out. */
  judgeCall?: { inputTokens: number; outputTokens: number };
}

/** A tool's stub as code: what the tool returns for a call, or `undefined` to fall through to the suite's data. */
export type EvalStubFunction = (
  args: Record<string, unknown>,
  context: { channel: string; scenario: AgentEvalScenario; tool: string; call: ToolExecutionContext },
) => ToolExecutionResult | undefined | Promise<ToolExecutionResult | undefined>;

export interface AgentEvalConfig {
  /**
   * Where relative paths (`suites`, `cassettes`) start: a directory, or a
   * file URL (`new URL('.', import.meta.url)`). Default: the CLI's config
   * file's directory, else the working directory.
   */
  root?: string | URL;
  /** The suites: files (`.json`, `.yaml`, `.yml`), or suites given as values. */
  suites: ReadonlyArray<string | AgentEvalSuite>;
  /** Where the recordings live, one file per scenario and channel. */
  cassettes: string;
  /** Every channel the product serves, by the name suites use. */
  channels: Readonly<Record<string, EvalChannel>>;
  /**
   * The model: any `ai` provider, built with the fetch the harness hands it.
   * In a model matrix it is handed each candidate (`seam.candidate`) and
   * builds that one; and the judge (`seam.judgeModel`) unless `judge` builds it.
   */
  model: (seam: EvalModelSeam) => LanguageModel;
  /**
   * The candidates a model matrix chooses from (`agent-evals --models all`, or
   * by id): the product's model registry, each with its provider options,
   * capabilities and prices. `--models <file>` gives them instead.
   */
  models?: readonly EvalCandidate[];
  /**
   * The judge of rubrics, by id: one model for the whole run, never a
   * candidate. A matrix whose suites have rubrics needs it, with its prices.
   */
  judgeModel?: EvalJudgeModel;
  /** What a run's cost estimate (`--estimate`, `--max-cost`) takes where a suite gives no budget. */
  budgets?: EvalBudgets;
  /**
   * How a matrix tells a reply that declines from one that does not, for its
   * refusal count, in turns that do not expect one: a string or a pattern.
   * Default: the usual phrasing (`DEFAULT_REFUSAL`). A call the provider
   * stopped for its content (`content-filter`) counts too.
   */
  refusal?: Exclude<AgentEvalTextMatcher, { rubric: string }>;
  /** The model's prompt-cache breakpoint, as the worker is given it. */
  promptCacheBreakpoint?: ProviderOptions;
  /** The judge of rubrics. Default: `model`, asked with `purpose: 'judge'` (and `judgeModel`, when given). */
  judge?: (seam: EvalModelSeam) => LanguageModel;
  /** The product's real agent configuration for a channel and scenario: the parts its worker runs with. */
  agent: (context: { channel: string; scenario: AgentEvalScenario; suite: AgentEvalSuite }) => EvalAgentConfig | Promise<EvalAgentConfig>;
  /** Stubs as code, by tool name, tried after a scenario's and a suite's data. */
  stubs?: Readonly<Record<string, EvalStubFunction>>;
  /** Who the customer is in every turn. Default `{ userId: 'eval-customer', accountId: 'eval-account' }`. */
  customer?: { userId?: string; accountId?: string };
  /**
   * The product's generated files a suite's page is built from: its manifest,
   * for a page that mounts the product's own controls (`page.controls`), and
   * its knowledge, which each turn carries for the page it is sent from.
   */
  page?: EvalPageSource;
  /**
   * The product's conversation store for a scenario on a channel: what its
   * worker's `getHistory` answers (its window, its summary, its step context)
   * and how its `persistMessages` stores a turn. Default: the whole
   * conversation, kept in memory (`createMemoryHistory()`).
   */
  history?: (context: { channel: string; scenario: AgentEvalScenario; suite: AgentEvalSuite }) => EvalHistory | Promise<EvalHistory>;
  /** How a rubric's verdict is asked for: how many times again when the judge gives none, and how much it may write. */
  judgeOptions?: JudgeOptions;
}

/** The configuration, as written: `defineEvals` checks nothing at run time beyond what TypeScript does, and returns it. */
export function defineEvals(config: AgentEvalConfig): AgentEvalConfig {
  return config;
}
