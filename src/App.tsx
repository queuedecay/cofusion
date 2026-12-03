import {
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Braces,
  Check,
  ChevronDown,
  ChevronRight,
  Circle,
  Cloud,
  Code2,
  Command,
  Cpu,
  Database,
  FileCode2,
  FileText,
  GitBranch,
  Github,
  Layers3,
  LoaderCircle,
  Paperclip,
  Play,
  RotateCcw,
  Search,
  Send,
  Server,
  Settings2,
  ShieldCheck,
  Sparkles,
  Terminal,
  Workflow,
  X,
  Zap,
} from "lucide-react";
import {
  assemblySteps,
  contributions,
  defaultCustomizations,
  snippets,
  snippetText,
  type Contribution,
} from "../shared/context";
import {
  attachmentSchema,
  bytes,
  formatBytes,
  inputSchema,
  LIMITS,
  serializePrompt,
  type AppEvent,
  type Attachment,
  type Connection,
  type Pattern,
  type PromptInput,
  type Route,
} from "../shared/contracts";
import { demoEvents, patternCopy } from "../shared/demo";
import { initialRun, runReducer } from "../shared/journey";
import * as api from "./api";

const stages = [
  { title: "The prompt", subtitle: "Start with an idea", icon: Terminal },
  { title: "The harness", subtitle: "Shape the environment", icon: Settings2 },
  {
    title: "Context assembly",
    subtitle: "See the bigger picture",
    icon: Layers3,
  },
  { title: "Into the cloud", subtitle: "Meet Copilot Fusion", icon: Cloud },
  { title: "The decision", subtitle: "Signals, not guesswork", icon: Cpu },
  {
    title: "The orchestration",
    subtitle: "The right way to work",
    icon: Workflow,
  },
  {
    title: "Session begins",
    subtitle: "Ready for what comes next",
    icon: Sparkles,
  },
];
const headings = [
  ["One prompt.", "A world of possibility."],
  ["Your setup.", "Your way of working."],
  ["More than a prompt.", "A complete picture."],
  ["Local harness.", "Cloud intelligence."],
  ["The right model.", "For this moment."],
  ["Not just who.", "How they work together."],
  ["All the pieces.", "One seamless session."],
];
const descriptions = [
  "Follow an idea from your fingertips to the models that bring it to life.",
  "Explore the customizations that can shape a Copilot session.",
  "Watch the harness assemble the information a model can work with.",
  "Your harness prepares the request. Copilot Fusion routes it in the cloud.",
  "Fusion evaluates the task and chooses an efficient execution pattern.",
  "One model, an escalation path, or independent critiques. The task sets the stage.",
  "The routing story ends here. Your next great idea starts now.",
];
const examplePrompt =
  "Find out why users are being logged out unexpectedly, and propose a fix for the session refresh flow.";
const examples = [
  { label: "Debug a tricky issue", icon: Code2, prompt: examplePrompt },
  {
    label: "Build something new",
    icon: Sparkles,
    prompt:
      "Design a responsive project dashboard with activity charts and accessible navigation.",
  },
  {
    label: "Explain the code",
    icon: Braces,
    prompt:
      "Explain how session renewal works and where an expired token is handled.",
  },
];
const sourceLinks = [
  [
    "Copilot Fusion",
    "https://docs.github.com/en/copilot/concepts/models/copilot-fusion",
  ],
  [
    "Context management",
    "https://docs.github.com/en/copilot/concepts/prompting-and-context/context-management",
  ],
  [
    "Semantic indexing",
    "https://docs.github.com/en/copilot/concepts/prompting-and-context/repository-indexing",
  ],
  [
    "Agent skills",
    "https://docs.github.com/en/copilot/concepts/customizations/agent-skills",
  ],
];
function Badge({
  children,
  tone = "",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
function Note({ children }: { children: ReactNode }) {
  return (
    <div className="note">
      <ShieldCheck size={16} />
      <span>{children}</span>
    </div>
  );
}
const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
  });

export default function App() {
  const [stage, setStage] = useState(0);
  const [assembly, setAssembly] = useState(0);
  const [mode, setMode] = useState<"demo" | "live">("demo");
  const [pattern, setPattern] = useState<Pattern>("cascade");
  const [escalate, setEscalate] = useState(false);
  const [prompt, setPrompt] = useState(examplePrompt);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [readingFiles, setReadingFiles] = useState(false);
  const [custom, setCustom] = useState(defaultCustomizations);
  const [selected, setSelected] = useState(["renew", "middleware"]);
  const [inspect, setInspect] = useState("foundation");
  const [error, setError] = useState("");
  const [connection, setConnection] = useState<Connection>();
  const [connecting, setConnecting] = useState(false);
  const [tier, setTier] = useState("");
  const [run, dispatch] = useReducer(runReducer, initialRun);
  const [sourceOpen, setSourceOpen] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const runId = useRef(0);
  const running = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const input: PromptInput = { prompt, attachments };
  const layers = useMemo(
    () => contributions({ prompt, attachments }, custom, selected, assembly),
    [prompt, attachments, custom, selected, assembly],
  );
  const measured = layers
    .filter((layer) => layer.provenance === "measured")
    .reduce((sum, layer) => sum + (layer.size ?? 0), 0);
  const illustrative = layers
    .filter((layer) => layer.provenance === "illustrative")
    .reduce((sum, layer) => sum + (layer.size ?? 0), 0);
  const locked = run.status !== "idle";
  const route = run.route;
  const complete = run.events.findLast((event) => event.type === "complete");
  const fallback = run.events.findLast((event) => event.type === "fallback");
  const phases = [
    ...new Map(
      run.events
        .filter((event) => event.type === "phase")
        .map((event) => [event.id, event]),
    ).values(),
  ];

  useEffect(() => {
    heading.current?.focus();
  }, [stage]);
  useEffect(
    () => () => {
      controller.current?.abort();
    },
    [],
  );

  async function addFiles(files: FileList | null) {
    if (!files || readingFiles) return;
    setReadingFiles(true);
    setError("");
    try {
      if (attachments.length + files.length > LIMITS.files)
        throw new Error("Attach at most 10 text files.");
      const added: Attachment[] = [];
      for (const file of Array.from(files)) {
        if (
          !/\.(txt|md|mdx|json|jsonc|[cm]?[jt]sx?|py|go|rs|css|html|ya?ml|toml|xml|csv|sh|sql)$/i.test(
            file.name,
          )
        )
          throw new Error(
            `${file.name}: select a supported text or code file.`,
          );
        if (file.size > LIMITS.file)
          throw new Error(`${file.name} exceeds 200 KB.`);
        const content = new TextDecoder("utf-8", { fatal: true }).decode(
          await file.arrayBuffer(),
        );
        added.push(attachmentSchema.parse({ name: file.name, content }));
      }
      const next = [...attachments, ...added];
      inputSchema.parse({ prompt, attachments: next });
      setAttachments(next);
    } catch (issue) {
      setError(
        issue instanceof Error
          ? issue.message
          : "Could not read the selected text files.",
      );
    } finally {
      setReadingFiles(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  function validate() {
    const result = inputSchema.safeParse(input);
    if (!result.success) {
      setError(result.error.issues.map((issue) => issue.message).join(" "));
      return false;
    }
    setError("");
    return true;
  }
  function reset() {
    runId.current++;
    controller.current?.abort();
    running.current = false;
    dispatch({ type: "reset" });
    setStage(0);
    setAssembly(0);
    setError("");
  }
  function cancel() {
    controller.current?.abort();
    dispatch({
      type: "error",
      message:
        "Run cancelled. Any cloud usage already incurred still applies in Live mode.",
    });
    dispatch({ type: "end" });
    running.current = false;
  }
  async function connect() {
    setConnecting(true);
    setError("");
    try {
      const result = await api.connect();
      setConnection(result);
      setTier(result.tiers[0]?.id ?? "");
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "Unable to connect.");
    } finally {
      setConnecting(false);
    }
  }
  async function start() {
    if (running.current || locked || !validate()) return;
    if (mode === "live" && (!connection?.available || !tier)) {
      setError(
        "Connect to Copilot and choose an advertised Fusion preference first.",
      );
      return;
    }
    const currentId = ++runId.current;
    const abort = new AbortController();
    controller.current = abort;
    running.current = true;
    dispatch({ type: "start" });
    setStage(4);
    const emit = (event: AppEvent) => {
      if (runId.current === currentId && !abort.signal.aborted) dispatch(event);
    };
    try {
      if (mode === "live") await api.streamRun(input, tier, abort.signal, emit);
      else
        for (const event of demoEvents(pattern, escalate)) {
          await wait(event.type === "route" ? 1100 : 500, abort.signal);
          emit(event);
        }
    } catch (issue) {
      if (!abort.signal.aborted)
        emit({
          type: "error",
          message: issue instanceof Error ? issue.message : "The run failed.",
        });
    } finally {
      emit({ type: "end" });
      if (currentId === runId.current) running.current = false;
    }
  }
  function next() {
    if (stage === 0 && !validate()) return;
    if (stage === 2 && assembly < 5) {
      setAssembly((value) => value + 1);
      return;
    }
    if (stage === 3 && !locked) {
      void start();
      return;
    }
    setStage((value) => Math.min(value + 1, 6));
  }
  function back() {
    if (stage === 2 && assembly > 0) {
      setAssembly((value) => value - 1);
      return;
    }
    if (stage === 3) setAssembly(5);
    setStage((value) => Math.max(value - 1, 0));
  }
  function toggleSnippet(id: string) {
    setSelected((value) =>
      value.includes(id) ? value.filter((item) => item !== id) : [...value, id],
    );
  }
  const nextDisabled =
    (stage === 3 &&
      mode === "live" &&
      !locked &&
      (!connection?.available || connecting)) ||
    ((stage === 4 || stage === 5) && !route);

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="CoFusion home">
          <span className="brand-mark">
            <Workflow size={21} />
          </span>
          cofusion<span className="brand-slash">/</span>
          <span className="brand-sub">a prompt's journey</span>
        </a>
        <div className="top-actions">
          <span className="cloud-label">
            <Cloud size={14} /> Powered by a cloud service
          </span>
          <button
            className="icon-button"
            aria-label="Public sources"
            aria-expanded={sourceOpen}
            onClick={() => setSourceOpen(!sourceOpen)}
          >
            <BookOpen size={18} />
          </button>
          <a
            className="icon-button"
            href="https://github.com/queuedecay/cofusion"
            target="_blank"
            rel="noreferrer"
            aria-label="CoFusion on GitHub"
          >
            <Github size={19} />
          </a>
        </div>
      </header>
      {sourceOpen && (
        <aside className="sources">
          <strong>Built on public information</strong>
          {sourceLinks.map(([label, url]) => (
            <a key={url} href={url} target="_blank" rel="noreferrer">
              {label}
              <ArrowRight size={13} />
            </a>
          ))}
          <p>
            Educational illustration, not a view into private routing logic.
          </p>
        </aside>
      )}
      <div className="workspace">
        <aside className="journey-rail" aria-label="Journey progress">
          <div className="rail-heading">
            THE JOURNEY <span>01 — 07</span>
          </div>
          <nav>
            {stages.map(({ title, subtitle, icon: Icon }, index) => (
              <button
                key={title}
                className={`rail-item ${stage === index ? "active" : ""} ${index < stage ? "done" : ""}`}
                disabled={index > stage}
                aria-current={stage === index ? "step" : undefined}
                onClick={() => {
                  if (index === 2 && stage > 2) setAssembly(5);
                  setStage(index);
                }}
              >
                <span className="rail-icon">
                  {index < stage ? <Check size={17} /> : <Icon size={17} />}
                </span>
                <span>
                  <strong>{title}</strong>
                  <small>{subtitle}</small>
                </span>
                <ChevronRight className="rail-chevron" size={14} />
              </button>
            ))}
          </nav>
          <div className="rail-bottom">
            <div className="tiny-orbit">
              <Cloud size={21} />
            </div>
            <strong>
              One experience.
              <br />
              Many possibilities.
            </strong>
            <p>
              The local harness assembles.
              <br />
              Fusion routes in the cloud.
            </p>
            <span className="rail-version">AN INTERACTIVE EXPLORER · V0.1</span>
          </div>
        </aside>
        <main>
          <div className="page-intro">
            <div className="eyebrow">
              <span className="little-line" /> INSIDE COPILOT FUSION{" "}
              <span className="intro-index">/ 0{stage + 1}</span>
            </div>
            <h1 ref={heading} tabIndex={-1}>
              {headings[stage][0]}
              <br />
              <span>{headings[stage][1]}</span>
            </h1>
            <p>{descriptions[stage]}</p>
          </div>
          <div className="experience-layout">
            <section
              className={`experience-card stage-${stage}`}
              aria-label={stages[stage].title}
            >
              <div className="card-topline">
                <span>
                  <span
                    className={`status-dot ${run.status === "running" ? "pulsing" : ""}`}
                  />{" "}
                  {stage < 3 ? "LOCAL HARNESS" : "COPILOT FUSION"}
                  <span className="topline-divider">/</span>
                  {stage === 2
                    ? `ASSEMBLY 0${assembly + 1}`
                    : `STEP 0${stage + 1}`}
                </span>
                <Badge tone={mode === "live" ? "green" : "violet"}>
                  {mode === "demo" ? "Illustrative demo" : "Live SDK"}
                </Badge>
              </div>
              <div className="stage-content" key={stage}>
                {stage === 0 && (
                  <>
                    <div className="section-heading">
                      <span className="square-icon">
                        <Terminal size={20} />
                      </span>
                      <div>
                        <h2>What would you like to build?</h2>
                        <p>Bring an idea. We'll follow the rest.</p>
                      </div>
                    </div>
                    <div className="composer">
                      <div className="composer-caption">
                        <Github size={16} />
                        <span>New Copilot session</span>
                        <span className="caption-dots">···</span>
                      </div>
                      <label className="sr-only" htmlFor="prompt">
                        Your prompt
                      </label>
                      <textarea
                        id="prompt"
                        value={prompt}
                        disabled={locked}
                        onChange={(event) => setPrompt(event.target.value)}
                        placeholder="Ask Copilot to build, fix, or explain something…"
                        spellCheck={false}
                      />
                      {attachments.length > 0 && (
                        <div className="attachments">
                          {attachments.map((file, index) => (
                            <span
                              className="file-chip"
                              key={`${file.name}-${index}`}
                            >
                              <FileText size={13} />
                              {file.name}
                              <small>{formatBytes(bytes(file.content))}</small>
                              <button
                                aria-label={`Remove ${file.name}`}
                                disabled={locked}
                                onClick={() =>
                                  setAttachments(
                                    attachments.filter(
                                      (_, position) => position !== index,
                                    ),
                                  )
                                }
                              >
                                <X size={12} />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="composer-toolbar">
                        <input
                          className="sr-only"
                          type="file"
                          id="files"
                          ref={fileInput}
                          multiple
                          disabled={locked || readingFiles}
                          accept=".txt,.md,.mdx,.json,.jsonc,.ts,.tsx,.js,.jsx,.mjs,.cjs,.py,.go,.rs,.css,.html,.yaml,.yml,.toml,.xml,.csv,.sh,.sql"
                          onChange={(event) => {
                            void addFiles(event.target.files);
                          }}
                        />
                        <button
                          className="text-button"
                          disabled={locked || readingFiles}
                          onClick={() => fileInput.current?.click()}
                        >
                          <Paperclip size={15} />
                          {readingFiles ? "Reading…" : "Add context"}
                        </button>
                        <span className="composer-model">
                          <Sparkles size={13} /> Copilot Fusion
                          <ChevronDown size={12} />
                        </span>
                      </div>
                    </div>
                    <div className="composer-meta">
                      <span>
                        <FileText size={12} />
                        {formatBytes(bytes(prompt))} prompt ·{" "}
                        {attachments.length} files
                      </span>
                      <span>UTF-8 text only · up to 200 KB/file</span>
                    </div>
                    <div className="example-label">A LITTLE INSPIRATION</div>
                    <div className="example-grid">
                      {examples.map(({ label, icon: Icon, prompt: text }) => (
                        <button
                          disabled={locked}
                          key={label}
                          onClick={() => setPrompt(text)}
                        >
                          <Icon size={17} />
                          <span>{label}</span>
                          <ArrowRight size={13} />
                        </button>
                      ))}
                    </div>
                    <div className="mode-selector">
                      <div>
                        <strong>Choose your journey</strong>
                        <small>
                          Demo stays offline. Live uses your Copilot
                          subscription.
                        </small>
                      </div>
                      <div className="segmented" aria-label="Execution mode">
                        {(["demo", "live"] as const).map((value) => (
                          <button
                            key={value}
                            disabled={locked}
                            aria-pressed={mode === value}
                            onClick={() => setMode(value)}
                            className={mode === value ? "selected" : ""}
                          >
                            {value === "demo" ? (
                              <Play size={12} />
                            ) : (
                              <Zap size={12} />
                            )}
                            {value === "demo" ? "Demo" : "Live SDK"}
                          </button>
                        ))}
                      </div>
                    </div>
                    {mode === "live" && (
                      <div className="connection-box">
                        <button
                          className="button secondary"
                          onClick={() => {
                            void connect();
                          }}
                          disabled={connecting || locked}
                        >
                          {connecting ? (
                            <LoaderCircle size={15} className="spin" />
                          ) : (
                            <Command size={15} />
                          )}
                          {connecting
                            ? "Connecting…"
                            : connection?.available
                              ? "Refresh connection"
                              : "Connect local Copilot"}
                        </button>
                        <p role="status">
                          {connection?.message ??
                            "Uses existing sign-in on the host running this app. No cloud prompt is sent while connecting."}
                        </p>
                        {connection?.tiers.length ? (
                          <label className="field-label">
                            Available preference
                            <select
                              disabled={locked}
                              value={tier}
                              onChange={(event) => setTier(event.target.value)}
                            >
                              {connection.tiers.map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.name}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : null}
                      </div>
                    )}
                    <Note>
                      Nothing is sent while you compose. You're in control of
                      takeoff.
                    </Note>
                  </>
                )}
                {stage === 1 && (
                  <>
                    <div className="section-heading">
                      <span className="square-icon">
                        <Settings2 size={20} />
                      </span>
                      <div>
                        <h2>Make the harness your own</h2>
                        <p>
                          These controls are a simulation, not live
                          configuration.
                        </p>
                      </div>
                    </div>
                    <div className="custom-card">
                      <div className="custom-title">
                        <FileText size={18} />
                        <div>
                          <h3>Custom instructions</h3>
                          <p>Example guidance, applied where relevant</p>
                        </div>
                        <Badge>Simulated</Badge>
                      </div>
                      <div className="custom-fields">
                        <label className="field-label">
                          Bundle size
                          <select
                            value={custom.instructionKB}
                            onChange={(event) =>
                              setCustom({
                                ...custom,
                                instructionKB: Number(event.target.value),
                              })
                            }
                          >
                            {[10, 30, 100].map((size) => (
                              <option key={size} value={size}>
                                {size} KB total
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="field-label">
                          Markdown files
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={custom.mdFiles}
                            onChange={(event) =>
                              setCustom({
                                ...custom,
                                mdFiles: Math.max(
                                  0,
                                  Math.min(100, Number(event.target.value)),
                                ),
                              })
                            }
                          />
                        </label>
                      </div>
                    </div>
                    <div className="custom-card">
                      <div className="custom-title">
                        <Sparkles size={18} />
                        <div>
                          <h3>Agent skills</h3>
                          <p>Discovered first. Loaded when relevant.</p>
                        </div>
                        <Badge>Simulated</Badge>
                      </div>
                      <div className="custom-fields">
                        <label className="field-label">
                          Example skill size
                          <select
                            value={custom.skillKB}
                            onChange={(event) =>
                              setCustom({
                                ...custom,
                                skillKB: Number(event.target.value),
                              })
                            }
                          >
                            {[10, 30, 100].map((size) => (
                              <option key={size} value={size}>
                                {size} KB
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="check-label">
                          <input
                            type="checkbox"
                            checked={custom.skillLoaded}
                            onChange={(event) =>
                              setCustom({
                                ...custom,
                                skillLoaded: event.target.checked,
                              })
                            }
                          />
                          <span>
                            Load debugging skill
                            <small>
                              Other skills remain available, not loaded
                            </small>
                          </span>
                        </label>
                      </div>
                    </div>
                    <div className="custom-card">
                      <div className="custom-title">
                        <Server size={18} />
                        <div>
                          <h3>MCP servers</h3>
                          <p>Capabilities, not an entire server's data</p>
                        </div>
                        <Badge>Simulated</Badge>
                      </div>
                      <div className="mcp-options">
                        {(
                          [
                            { key: "githubMcp", label: "GitHub", icon: Github },
                            {
                              key: "docsMcp",
                              label: "Documentation",
                              icon: BookOpen,
                            },
                          ] as const
                        ).map(({ key, label, icon: Icon }) => (
                          <label
                            key={key}
                            className={`mcp-option ${custom[key] ? "checked" : ""}`}
                          >
                            <Icon size={19} />
                            <span>{label}</span>
                            <input
                              type="checkbox"
                              checked={custom[key]}
                              onChange={(event) =>
                                setCustom({
                                  ...custom,
                                  [key]: event.target.checked,
                                })
                              }
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                    <Note>
                      1 KB = 1,000 bytes. File count isn't complexity, and bytes
                      aren't tokens. These settings never change your live
                      payload.
                    </Note>
                  </>
                )}
                {stage === 2 && (
                  <>
                    <div className="assembly-tabs" aria-label="Assembly steps">
                      {assemblySteps.map((step, index) => (
                        <button
                          key={step.label}
                          className={
                            index === assembly
                              ? "selected"
                              : index < assembly
                                ? "passed"
                                : ""
                          }
                          onClick={() => setAssembly(index)}
                          aria-current={assembly === index ? "step" : undefined}
                        >
                          <span>
                            {index < assembly ? <Check size={11} /> : index + 1}
                          </span>
                          <small>{step.label}</small>
                        </button>
                      ))}
                    </div>
                    <div className="assembly-title">
                      <h2>{assemblySteps[assembly].title}</h2>
                      <p>{assemblySteps[assembly].description}</p>
                    </div>
                    {assembly === 4 && (
                      <div className="retrieval-scene">
                        <div className="retrieval-flow">
                          <div>
                            <FileCode2 size={22} />
                            <strong>Sample codebase</strong>
                            <small>Auth flow fixture</small>
                          </div>
                          <ArrowRight size={16} />
                          <div className="index-node">
                            <Database size={25} />
                            <strong>Semantic index</strong>
                            <small>External · size unknown</small>
                          </div>
                          <ArrowRight size={16} />
                          <div>
                            <Search size={22} />
                            <strong>Relevant snippets</strong>
                            <small>Selected below</small>
                          </div>
                        </div>
                        <div className="query">
                          <Search size={13} />
                          <span>
                            Example query: session expiry and token renewal
                          </span>
                          <Badge>Illustrative</Badge>
                        </div>
                        <div className="snippet-list">
                          {snippets.map((snippet) => (
                            <details key={snippet.id}>
                              <summary>
                                <input
                                  type="checkbox"
                                  aria-label={`Include ${snippet.id} snippet`}
                                  checked={selected.includes(snippet.id)}
                                  onClick={(event) => event.stopPropagation()}
                                  onChange={() => toggleSnippet(snippet.id)}
                                />
                                <FileCode2 size={14} />
                                <span>
                                  {snippet.path}
                                  <small>
                                    Lines {snippet.start}–{snippet.end} ·{" "}
                                    {snippet.why}
                                  </small>
                                </span>
                                <ChevronDown size={14} />
                              </summary>
                              <pre>{snippetText(snippet)}</pre>
                            </details>
                          ))}
                        </div>
                        <p className="microcopy">
                          Authored examples only. No repository is read or
                          indexed. Overlapping included lines count once.
                        </p>
                      </div>
                    )}
                    <ContextDiagram
                      layers={layers}
                      measured={measured}
                      illustrative={illustrative}
                      inspect={inspect}
                      onInspect={setInspect}
                    />
                    {assembly === 2 && (
                      <div className="available-tray">
                        <span className="mini-label">
                          AVAILABLE, NOT LOADED
                        </span>
                        <Badge>
                          <Sparkles size={11} /> Release notes
                        </Badge>
                        <Badge>
                          <Sparkles size={11} /> Design review
                        </Badge>
                        {!custom.skillLoaded && <Badge>Debugging</Badge>}
                      </div>
                    )}
                    {assembly === 3 && (
                      <Note>
                        Fresh session: no earlier messages or tool outputs.
                        Later tool results can expand context; long sessions may
                        compact history.
                      </Note>
                    )}
                    {assembly === 4 && (
                      <Note>
                        Supported Copilot surfaces can retrieve code before a
                        request or through later tool calls. This scene does not
                        claim index access in the local SDK.
                      </Note>
                    )}
                    {assembly === 5 && (
                      <Note>
                        This is a teaching sequence, not a recording of internal
                        assembly order. Runtime overhead remains unknown. Review
                        and send on the next step.
                      </Note>
                    )}
                  </>
                )}
                {stage === 3 && (
                  <>
                    <CloudScene />
                    <div className="boundary-title">
                      <Badge tone="violet">
                        <Cloud size={12} /> A CLOUD SERVICE
                      </Badge>
                      <h2>
                        Meet the intelligence
                        <br />
                        behind the handoff.
                      </h2>
                      <p>
                        Copilot Fusion is a cloud-based model router and
                        orchestrator. Your local harness prepares context.
                        Fusion chooses how to approach the task.
                      </p>
                    </div>
                    <div className="payload-review">
                      <div>
                        <Send size={17} />
                        <strong>
                          {mode === "live"
                            ? "What you're about to send"
                            : "A simulated handoff"}
                        </strong>
                        <Badge tone={mode === "live" ? "green" : ""}>
                          {mode === "live"
                            ? formatBytes(bytes(serializePrompt(input)))
                            : "No network request"}
                        </Badge>
                      </div>
                      <p>
                        {mode === "live"
                          ? `Your prompt + ${attachments.length} explicit text attachment(s), including app-added delimiters. Runtime-added instructions and other overhead are not measured here.`
                          : "The next steps replay a curated example. Your prompt, files, and simulated customizations stay in this browser."}
                      </p>
                      <small>
                        Not included: simulated skills, instruction bundles, MCP
                        servers, retrieved fixture snippets, or the semantic
                        index.
                      </small>
                    </div>
                    {mode === "demo" ? (
                      <>
                        <label className="field-label">
                          Explore an example orchestration
                          <select
                            disabled={locked}
                            value={pattern}
                            onChange={(event) => {
                              if (
                                event.target.value === "single" ||
                                event.target.value === "cascade" ||
                                event.target.value === "critique"
                              )
                                setPattern(event.target.value);
                            }}
                          >
                            {Object.entries(patternCopy).map(
                              ([value, copy]) => (
                                <option key={value} value={value}>
                                  {copy.title}
                                </option>
                              ),
                            )}
                          </select>
                        </label>
                        {pattern === "cascade" && (
                          <label className="check-label escalation-toggle">
                            <input
                              type="checkbox"
                              disabled={locked}
                              checked={escalate}
                              onChange={(event) =>
                                setEscalate(event.target.checked)
                              }
                            />
                            <span>
                              Illustrate an escalation
                              <small>
                                Unchecked: judge accepts the draft. Checked: a
                                stronger model repairs it.
                              </small>
                            </span>
                          </label>
                        )}
                      </>
                    ) : (
                      <Note>
                        Sending uses your Copilot subscription and transmits
                        content to GitHub Copilot. No commands, file edits, or
                        real MCP calls are allowed.
                      </Note>
                    )}
                  </>
                )}
                {stage === 4 && (
                  <>
                    <div
                      className={`router-core ${run.status === "running" ? "working" : ""}`}
                    >
                      <div className="router-orbit orbit-one" />
                      <div className="router-orbit orbit-two" />
                      <span>
                        <Cpu size={40} />
                      </span>
                      <i className="orbit-point point-one" />
                      <i className="orbit-point point-two" />
                      <i className="orbit-point point-three" />
                    </div>
                    <div className="decision-heading">
                      <Badge tone={mode === "live" ? "green" : "violet"}>
                        {mode === "live"
                          ? "Observed SDK telemetry"
                          : "Simulated decision"}
                      </Badge>
                      <h2>
                        {route
                          ? "A route takes shape."
                          : run.status === "ended"
                            ? "No route to reveal."
                            : "Finding the right approach."}
                      </h2>
                      <p>
                        {route
                          ? "A model and a workflow, selected together."
                          : "Only reported model and pattern information will appear here."}
                      </p>
                    </div>
                    <div className="signals">
                      {[
                        {
                          icon: Braces,
                          title: "Code generation",
                          key: "codeGen",
                        },
                        { icon: Cpu, title: "Reasoning", key: "reasoning" },
                        { icon: Search, title: "Debugging", key: "debugging" },
                        { icon: Command, title: "Tool use", key: "toolUse" },
                      ].map(({ icon: Icon, title, key }) => (
                        <div key={key}>
                          <Icon size={16} />
                          <span>{title}</span>
                          <small>
                            {route?.scores?.[key] !== undefined
                              ? `Reported: ${route.scores[key]}`
                              : "Public capability signal"}
                          </small>
                        </div>
                      ))}
                    </div>
                    <div className="route-result" aria-live="polite">
                      {route ? (
                        <>
                          <div>
                            <span className="mini-label">
                              PRIMARY MODEL ·{" "}
                              {mode === "demo" ? "SIMULATED" : "REPORTED"}
                            </span>
                            <strong>{route.primary}</strong>
                          </div>
                          <ArrowRight size={19} />
                          <div>
                            <span className="mini-label">
                              EXECUTION PATTERN
                            </span>
                            <strong>{patternCopy[route.pattern].title}</strong>
                          </div>
                        </>
                      ) : (
                        <>
                          <LoaderCircle
                            size={19}
                            className={run.status === "running" ? "spin" : ""}
                          />
                          <p>
                            {run.status === "running"
                              ? "Waiting for a Fusion route…"
                              : "Routing telemetry unavailable."}
                          </p>
                        </>
                      )}
                    </div>
                    <Note>
                      Fusion also considers availability and efficiency. These
                      categories are public information—not a reconstruction of
                      private reasoning or a size-based routing formula.
                    </Note>
                  </>
                )}
                {stage === 5 && route && (
                  <>
                    <div className="section-heading">
                      <span className="square-icon">
                        <Workflow size={21} />
                      </span>
                      <div>
                        <h2>
                          {patternCopy[route.pattern].title}: a plan for the
                          task
                        </h2>
                        <p>
                          {mode === "live"
                            ? "Based on the route reported by Copilot."
                            : "A curated example, not a real routing result."}
                        </p>
                      </div>
                    </div>
                    <p className="pattern-description">
                      {patternCopy[route.pattern].description}
                    </p>
                    <WorkflowDiagram route={route} />
                    {route.hint && (
                      <div className="hint">
                        <Sparkles size={16} />
                        <p>{route.hint}</p>
                      </div>
                    )}
                    <div className="model-roles">
                      <span className="mini-label">MODELS IN THE PLAN</span>
                      <div>
                        <span>Primary</span>
                        <strong>{route.primary}</strong>
                      </div>
                      {route.judge && (
                        <div>
                          <span>Judge</span>
                          <strong>{route.judge}</strong>
                        </div>
                      )}
                      {route.repair && (
                        <div>
                          <span>Conditional repair</span>
                          <strong>{route.repair}</strong>
                        </div>
                      )}
                      {route.critics?.map((critic) => (
                        <div key={critic.phaseId}>
                          <span>Critic</span>
                          <strong>{critic.model}</strong>
                        </div>
                      ))}
                      {route.secondary &&
                        !route.judge &&
                        !route.critics?.length && (
                          <div>
                            <span>Secondary</span>
                            <strong>{route.secondary}</strong>
                          </div>
                        )}
                    </div>
                    {phases.length > 0 && (
                      <div className="phase-statuses">
                        <span className="mini-label">
                          {mode === "demo" ? "SIMULATED" : "OBSERVED"} PHASE
                          STATUS
                        </span>
                        {phases.map((phase) => (
                          <div key={phase.id}>
                            <span>
                              {phase.status === "running" ? (
                                <LoaderCircle size={12} className="spin" />
                              ) : phase.status === "succeeded" ? (
                                <Check size={12} />
                              ) : (
                                <X size={12} />
                              )}
                              {phase.role}
                            </span>
                            <small>{phase.status}</small>
                          </div>
                        ))}
                      </div>
                    )}
                    <Note>
                      Planned is not completed. Additional calls happen only
                      when warranted; intermediate drafts are not shown.
                    </Note>
                  </>
                )}
                {stage === 6 && route && (
                  <>
                    <div className="finale">
                      <div className="finale-spark">
                        <Sparkles size={36} />
                      </div>
                      <Badge tone="green">
                        <Check size={12} />{" "}
                        {mode === "demo"
                          ? "Demo route explored"
                          : "Live route observed"}
                      </Badge>
                      <h2>
                        And just like that,
                        <br />
                        <span>you're in flow.</span>
                      </h2>
                      <p>
                        Context assembled. A route selected.
                        <br />
                        The familiar session is ready to begin.
                      </p>
                    </div>
                    <div className="session-preview">
                      <div className="composer-caption">
                        <Github size={17} />
                        <strong>Copilot</strong>
                        <span className="session-status">
                          <span className="status-dot" />
                          {mode === "demo" ? "Demo session" : "Route observed"}
                        </span>
                      </div>
                      <div className="preview-message">
                        <span className="avatar">Y</span>
                        <p>{prompt}</p>
                      </div>
                      <div className="preview-model">
                        <Sparkles size={15} />
                        <div>
                          <strong>{route.primary}</strong>
                          <small>
                            {patternCopy[route.pattern].title} orchestration ·{" "}
                            {mode === "demo"
                              ? "illustrative"
                              : "reported by SDK"}
                          </small>
                        </div>
                        <Badge>Fusion</Badge>
                      </div>
                      <div className="inactive-composer">
                        Your session begins here…
                        <Send size={15} />
                      </div>
                    </div>
                    <p className="microcopy centered">
                      This is the end of the showcase, not a continuing chat.{" "}
                      {mode === "live" && !complete
                        ? "A route was observed, but execution completion has not been reported."
                        : ""}
                    </p>
                  </>
                )}
                {fallback?.type === "fallback" && stage >= 4 && (
                  <div className="notice warning">
                    <strong>Routing fallback reported</strong>
                    <p>
                      {fallback.model} · {fallback.reason}. A selected Fusion
                      pattern has not been inferred from this fallback.
                    </p>
                  </div>
                )}
                {stage >= 4 && run.status === "running" && (
                  <div className="run-controls">
                    <span>
                      <LoaderCircle size={13} className="spin" />
                      {mode === "live"
                        ? "Live request in progress"
                        : "Playing an illustrative example"}
                    </span>
                    <button className="text-button" onClick={cancel}>
                      <X size={13} />
                      Cancel run
                    </button>
                  </div>
                )}
                {(error || run.error) && (
                  <div className="notice error" role="alert">
                    <strong>Something needs your attention</strong>
                    <p>{error || run.error}</p>
                    {mode === "live" && (
                      <button
                        className="text-button"
                        onClick={() => {
                          reset();
                          setMode("demo");
                        }}
                      >
                        Switch explicitly to Demo <ArrowRight size={13} />
                      </button>
                    )}
                  </div>
                )}
              </div>
              <footer className="card-footer">
                <button
                  className="text-button"
                  onClick={back}
                  disabled={stage === 0}
                >
                  <ArrowLeft size={15} />
                  Back
                </button>
                {locked && stage !== 6 ? (
                  <button
                    className="text-button footer-restart"
                    onClick={reset}
                  >
                    <RotateCcw size={12} />
                    Restart
                  </button>
                ) : (
                  <span>
                    {stage === 2
                      ? `${assembly + 1} of 6 assembly steps`
                      : `${stage + 1} of 7`}
                  </span>
                )}
                {stage === 6 ? (
                  <button className="button primary" onClick={reset}>
                    <RotateCcw size={15} />
                    Explore again
                  </button>
                ) : (
                  <button
                    className="button primary"
                    disabled={nextDisabled || readingFiles}
                    onClick={next}
                  >
                    {stage === 3 && !locked
                      ? mode === "live"
                        ? "Send to Fusion"
                        : "Run the demo"
                      : stage === 2 && assembly < 5
                        ? "Add next layer"
                        : stage === 0
                          ? "Follow this prompt"
                          : stage === 5
                            ? "Begin the session"
                            : "Continue"}
                    {stage === 3 ? (
                      <Send size={15} />
                    ) : (
                      <ArrowRight size={15} />
                    )}
                  </button>
                )}
              </footer>
            </section>
            <aside className="inspector">
              <div className="inspector-label">
                <span className="status-dot" /> UNDER THE HOOD
              </div>
              <h3>
                {stage === 2
                  ? "The context canvas"
                  : stage < 2
                    ? "Small input.\nBig journey."
                    : "A thoughtful handoff."}
              </h3>
              <p>
                {stage === 2
                  ? "Watch the picture grow, one contribution at a time. Context is finite, but its sources can be vast."
                  : stage < 2
                    ? "There's more to a response than the words you type. Let's make the invisible a little more visible."
                    : "Fusion selects an execution pattern and models for the task. This explorer keeps facts and illustrations apart."}
              </p>
              <div className="mini-pipeline">
                <div className={stage <= 2 ? "lit" : ""}>
                  <Terminal size={16} />
                  <span>Your harness</span>
                  <small>LOCAL</small>
                </div>
                <span className="pipeline-line" />
                <div className={stage >= 3 && stage <= 5 ? "lit" : ""}>
                  <Cloud size={17} />
                  <span>Copilot Fusion</span>
                  <small>CLOUD</small>
                </div>
                <span className="pipeline-line" />
                <div className={stage === 6 ? "lit" : ""}>
                  <Sparkles size={16} />
                  <span>Your session</span>
                </div>
              </div>
              <div className="inspector-rule" />
              {stage === 2 ? (
                <>
                  <span className="mini-label">CURRENT ASSEMBLY</span>
                  <div className="side-metric">
                    <span className="color-dot green" />
                    Measured input<strong>{formatBytes(measured)}</strong>
                  </div>
                  <div className="side-metric">
                    <span className="color-dot violet" />
                    Illustrative layers
                    <strong>{formatBytes(illustrative)}</strong>
                  </div>
                  <div className="side-metric">
                    <span className="color-dot slate" />
                    Runtime overhead<strong>Unknown</strong>
                  </div>
                  <p className="microcopy">
                    Separate totals. Not a real context-window percentage. 1 KB
                    = 1,000 UTF-8 bytes.
                  </p>
                </>
              ) : (
                <>
                  <span className="mini-label">GOOD TO KNOW</span>
                  <div className="inspector-tip">
                    <Cloud size={18} />
                    <p>
                      <strong>Fusion is a cloud service.</strong>
                      <br />
                      The app and SDK runtime are local. Routing and
                      orchestration happen through Copilot's cloud service.
                    </p>
                  </div>
                </>
              )}
              {stage >= 4 && (
                <div className="event-log">
                  <span className="mini-label">
                    {mode === "demo"
                      ? "SIMULATED ACTIVITY"
                      : "OBSERVED ACTIVITY"}
                  </span>
                  {run.events
                    .filter((event) => event.type !== "end")
                    .slice(-5)
                    .map((event, index) => (
                      <div key={index}>
                        <Circle size={7} />
                        <span>
                          {event.type === "phase"
                            ? `${event.role}: ${event.status}`
                            : event.type === "route"
                              ? `${patternCopy[event.route.pattern].title} route selected`
                              : event.type === "complete"
                                ? `Outcome: ${event.outcome}`
                                : event.type === "fallback"
                                  ? "Fallback reported"
                                  : event.type === "error"
                                    ? "Run reported an error"
                                    : "Routing started"}
                        </span>
                      </div>
                    ))}
                  {mode === "live" && complete?.type === "complete" && (
                    <p className="microcopy">
                      Runtime-reported usage:{" "}
                      {complete.inputTokens.toLocaleString()} input /{" "}
                      {complete.outputTokens.toLocaleString()} output tokens.
                      Not a per-layer breakdown.
                    </p>
                  )}
                </div>
              )}
              <a
                className="learn-link"
                href={sourceLinks[stage === 2 ? 1 : 0][1]}
                target="_blank"
                rel="noreferrer"
              >
                Read the public docs <ArrowRight size={13} />
              </a>
            </aside>
          </div>
          <footer className="page-footer">
            <span>
              <ShieldCheck size={12} />
              An educational explorer. Not an official GitHub product.
            </span>
            <button
              className="text-button"
              onClick={() => setSourceOpen(!sourceOpen)}
            >
              Public sources
              <BookOpen size={12} />
            </button>
          </footer>
        </main>
      </div>
    </div>
  );
}

function ContextDiagram({
  layers,
  measured,
  illustrative,
  inspect,
  onInspect,
}: {
  layers: Contribution[];
  measured: number;
  illustrative: number;
  inspect: string;
  onInspect: (id: string) => void;
}) {
  const active = layers.find((layer) => layer.id === inspect) ?? layers.at(-1);
  return (
    <div className="context-diagram">
      <div className="diagram-title">
        <Layers3 size={15} />
        <strong>Growing context</strong>
        <Badge>Teaching sequence</Badge>
      </div>
      {(["measured", "illustrative"] as const).map((provenance) => {
        const included = layers.filter(
          (layer) => layer.provenance === provenance && (layer.size ?? 0) > 0,
        );
        const total = provenance === "measured" ? measured : illustrative;
        const scale =
          provenance === "measured"
            ? Math.max(1000, 10 ** Math.ceil(Math.log10(total || 1)))
            : Math.max(150_000, Math.ceil(total / 50_000) * 50_000);
        return (
          <div className="context-track" key={provenance}>
            <div className="track-label">
              <span>
                {provenance === "measured"
                  ? "Measured app input"
                  : "Illustrative harness context"}
              </span>
              <strong>{formatBytes(total)}</strong>
            </div>
            <div
              className="track-bar"
              aria-label={`${provenance} context contributions`}
            >
              {included.length ? (
                <div
                  className="track-fill"
                  style={{ width: `${(total / scale) * 100}%` }}
                >
                  {included.map((layer) => (
                    <button
                      className={`track-segment ${layer.color} ${active?.id === layer.id ? "inspected" : ""}`}
                      style={{ flexGrow: layer.size ?? 0 }}
                      key={layer.id}
                      onClick={() => onInspect(layer.id)}
                      aria-label={`${layer.label}: ${formatBytes(layer.size ?? 0)}, ${provenance}`}
                      title={`${layer.label} · ${formatBytes(layer.size ?? 0)}`}
                    />
                  ))}
                </div>
              ) : (
                <span className="empty-track">
                  No included contributions yet
                </span>
              )}
            </div>
            <div className="track-scale">
              Display scale: {formatBytes(scale)} · not model capacity
            </div>
          </div>
        );
      })}
      <div className="unknown-layer">
        <span className="hatch-key" />
        Actual runtime additions<span>Size unknown</span>
      </div>
      <div className="contribution-list">
        {layers.map((layer) => (
          <button
            key={layer.id}
            onClick={() => onInspect(layer.id)}
            className={active?.id === layer.id ? "selected" : ""}
          >
            <span className={`color-dot ${layer.color}`} />
            <span>{layer.label}</span>
            <small>{layer.provenance}</small>
            <strong>
              {layer.size === null ? "Unknown" : formatBytes(layer.size)}
            </strong>
          </button>
        ))}
      </div>
      {active && (
        <div className="contribution-detail">
          <span className="mini-label">
            {active.label} · {active.provenance}
          </span>
          <p>{active.detail}</p>
        </div>
      )}
    </div>
  );
}
function CloudScene() {
  return (
    <div className="cloud-scene" aria-hidden="true">
      <div className="local-device">
        <Terminal size={27} />
        <span>YOUR HARNESS</span>
        <small>localhost</small>
      </div>
      <div className="data-bridge">
        <i />
        <i />
        <i />
        <span>the cloud boundary</span>
      </div>
      <div className="cloud-device">
        <div className="cloud-glow" />
        <Cloud size={48} />
        <span>COPILOT FUSION</span>
        <small>Cloud routing & orchestration</small>
      </div>
    </div>
  );
}
function WorkflowDiagram({ route }: { route: Route }) {
  if (!route.phases.length && route.pattern !== "single") {
    return (
      <Note>
        The {patternCopy[route.pattern].title} pattern was reported, but its
        phase plan was not supplied. No individual phases are inferred.
      </Note>
    );
  }
  const phases = route.phases.length
    ? route.phases
    : [{ role: "One model", kind: "primary", conditional: false }];
  const groups: Route["phases"][] = [];
  for (const phase of phases) {
    const previous = groups.at(-1);
    if (phase.kind === "critic" && previous?.[0].kind === "critic")
      previous.push(phase);
    else groups.push([phase]);
  }
  return (
    <div className="workflow-diagram">
      {groups.map((group, index) => (
        <div className="workflow-group" key={index}>
          {group[0].kind === "critic" && (
            <span className="mini-label parallel-label">
              INDEPENDENT CRITIQUE · PARALLEL
            </span>
          )}
          <div
            className={`workflow-row ${group[0].kind === "critic" ? "parallel" : ""}`}
          >
            {group.map((phase, phaseIndex) => (
              <div className="workflow-step" key={phaseIndex}>
                <span className="workflow-step-icon">
                  {phase.kind === "critic" || phase.kind === "judge" ? (
                    <Search size={20} />
                  ) : phase.kind === "revision" || phase.kind === "repair" ? (
                    <GitBranch size={20} />
                  ) : (
                    <Cpu size={20} />
                  )}
                </span>
                <strong>{phase.role}</strong>
                <span>
                  {phase.conditional
                    ? "Conditional · may not run"
                    : route.phases.length
                      ? "Planned phase"
                      : "Phase-free Single"}
                </span>
              </div>
            ))}
          </div>
          {index < groups.length - 1 && (
            <ArrowDown className="group-arrow" size={18} />
          )}
        </div>
      ))}
    </div>
  );
}
