import { createRoot } from "react-dom/client";
import { useEffect, useState, useRef } from "react";
import {
  ConvexReactClient,
  ConvexProvider,
  useQuery,
  useMutation,
  useConvexConnectionState,
} from "convex/react";
import { api } from "../convex/_generated/api";
import type { Id, Doc } from "../convex/_generated/dataModel";
import { tasks } from "./tasks";
import {
  Activity,
  ArrowUpRight,
  Box,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  CircleX,
  Clock3,
  CodeXml,
  Copy,
  Download,
  FileText,
  FileImage,
  FileSpreadsheet,
  Gauge,
  History,
  Layers,
  LoaderCircle,
  Play,
  RotateCcw,
  Square,
  Terminal,
  Trash2,
  Wrench,
  Workflow,
  Check,
  FolderOpen,
  Braces,
} from "lucide-react";
import "./style.css";
const client = new ConvexReactClient(
  import.meta.env.VITE_CONVEX_URL || "https://graceful-marlin-528.convex.cloud",
);
const time = (t: number) => new Date(t).toLocaleTimeString("en-GB");
const title = (task: string) =>
  tasks.find((t) => t.task === task)?.title || task;
const icons = [ChartNoAxesCombined, Gauge, CodeXml];
const kinds: Record<string, [string, typeof Box]> = {
  status: ["Environment", Box],
  command: ["Command", Terminal],
  plan: ["Plan", Workflow],
  tool: ["Tool call", Wrench],
  stdout: ["Output", CodeXml],
  stderr: ["Stderr", CircleX],
  exit: ["Exit", CircleCheck],
  final: ["Answer", Check],
  storage: ["Storage", Layers],
  error: ["Error", CircleX],
};
function State({ status }: { status: string }) {
  const Icon =
    status === "running"
      ? LoaderCircle
      : status === "completed"
        ? CircleCheck
        : CircleX;
  return <Icon className={status} size={16} />;
}
function EventRow({ item }: { item: Doc<"runSteps"> }) {
  const [label, Icon] = kinds[item.kind] || kinds.status;
  return (
    <div className={"event " + item.kind}>
      <i>
        <Icon size={15} />
      </i>
      <span>{label}</span>
      <div>{item.message}</div>
      <time>{time(item._creationTime)}</time>
    </div>
  );
}
function Timeline({
  steps,
  active,
}: {
  steps: Doc<"runSteps">[];
  active: boolean;
}) {
  const [show, set] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (active && ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [active, steps.length]);
  const ready = steps.findIndex((s) => s.kind === "plan") - 1;
  return (
    <section className="panel timeline">
      <h3>
        <Activity />
        Run timeline <small>{steps.length} steps</small>
      </h3>
      <div className="feed" ref={ref} aria-live="polite">
        {ready > 0 && (
          <button className="setup" onClick={() => set(!show)}>
            <Box />
            Sandbox setup{" "}
            <span>
              {steps.some((s) => s.message.includes("Local inference"))
                ? "Qwen 2.5 · "
                : ""}
              {ready + 1} steps
            </span>
            {show ? <ChevronDown /> : <ChevronRight />}
          </button>
        )}
        {steps.slice(show || ready < 0 ? 0 : ready + 1).map((s) => (
          <EventRow item={s} key={s._id} />
        ))}
        {active && (
          <p>
            <LoaderCircle className="running" />
            Waiting for next event…
          </p>
        )}
      </div>
    </section>
  );
}
function App() {
  const runs = useQuery(api.runs.list);
  const [selected, select] = useState<Id<"runs"> | undefined>();
  const runId = selected || runs?.[0]?._id;
  const args = runId ? { runId } : ("skip" as const);
  const run = useQuery(api.runs.detail, args);
  const steps = useQuery(api.runs.steps, args);
  const files = useQuery(api.runs.artifacts, args);
  const create = useMutation(api.runs.create),
    replay = useMutation(api.runs.replay),
    cancel = useMutation(api.runs.cancel);
  const [task, input] = useState(""),
    [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [copied, copy] = useState(false);
  const connected = useConvexConnectionState().isWebSocketConnected;
  const active = run?.status === "running";
  const [now, tick] = useState(Date.now());
  useEffect(() => {
    if (active) {
      const i = setInterval(() => tick(Date.now()), 1000);
      return () => clearInterval(i);
    }
  }, [active]);
  async function action(fn: () => Promise<Id<"runs"> | null>) {
    lock(true);
    fail("");
    try {
      const id = await fn();
      if (id) {
        select(id);
        input("");
        tick(Date.now());
        if (innerWidth < 850) document.querySelector("main")?.scrollIntoView();
      }
    } catch (e: any) {
      fail(
        typeof e.data === "string"
          ? e.data
          : "Request failed. Check your connection and retry.",
      );
    } finally {
      lock(false);
    }
  }
  const launch = (task: string) => action(() => create({ task }));
  const chart = files?.find((f) => f.name === "chart.png");
  return (
    <>
      <header>
        <svg
          className="logo"
          viewBox="0 0 40 40"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
        >
          <path d="M20 3C18 11 4 12 4 23a16 14 0 0032 0C36 13 23 11 20 3Z" />
          <path d="M20 10C17 15 10 17 10 24a10 12 0 0020 0C30 17 23 15 20 10ZM20 17Q11 29 20 36Q29 29 20 17Z" />
        </svg>
        Onion Sandbox Runs
        <div className="stack">
          <b>Convex</b>
          <b>Daytona</b>
          <b>ConnectOnion</b>
        </div>
        <div className="connection">
          <i className={connected ? "online" : ""} />
          {connected ? "Connected" : "Connecting"}
        </div>
      </header>
      <div className="layout">
        <aside>
          <h2>New run</h2>
          <label>Quick presets</label>
          {tasks.map(({ title, task }, i) => {
            const Icon = icons[i];
            return (
              <button
                className="preset"
                disabled={busy}
                key={title}
                title={task}
                onClick={() => launch(task)}
              >
                <Icon />
                {title}
                <ArrowUpRight />
              </button>
            );
          })}
          <label htmlFor="task">Custom task</label>
          <textarea
            id="task"
            value={task}
            onChange={(e) => input(e.target.value)}
            maxLength={600}
            placeholder="Describe a sales, benchmark or code audit task…"
            onKeyDown={(e) => {
              if (
                task.trim() &&
                !busy &&
                e.key === "Enter" &&
                (e.metaKey || e.ctrlKey)
              )
                launch(task);
            }}
          />
          <button
            className="primary"
            disabled={busy || !task.trim()}
            onClick={() => launch(task)}
          >
            <Play fill="currentColor" />
            Run task
          </button>
          <p className="hint">Public runs · Don’t include secrets</p>
          {error && <div role="alert">{error}</div>}
          <h3 className="history">
            <History />
            Run history
          </h3>
          <nav>
            {runs?.map((r) => (
              <button
                key={r._id}
                className={runId === r._id ? "selected" : ""}
                onClick={() => {
                  select(r._id);
                  fail("");
                }}
              >
                <State status={r.status} />
                <span>{title(r.task)}</span>
                <time>{time(r._creationTime).slice(0, 5)}</time>
              </button>
            ))}
          </nav>
        </aside>
        <main>
          {!run ? (
            <h2>
              {runs?.length === 0
                ? "Choose a preset to start your first run"
                : "Loading console…"}
            </h2>
          ) : (
            <>
              <div className="top">
                <span>RUN / {run._id.slice(-8).toUpperCase()}</span>
                <Clock3 />
                {Math.max(
                  0,
                  Math.round(((run.ended || now) - run._creationTime) / 1000),
                )}
                s
              </div>
              <div className="heading">
                <h1>{title(run.task)}</h1>
                <b className={"badge " + run.status}>
                  <State status={run.status} />
                  {run.status}
                </b>
                <button
                  disabled={busy}
                  onClick={() =>
                    active
                      ? action(() => cancel({ runId: run._id }))
                      : action(() => replay({ runId: run._id }))
                  }
                >
                  {active ? <Square /> : <RotateCcw />}
                  {active ? "Cancel" : "Replay"}
                </button>
              </div>
              <p className="desc">{run.task}</p>
              <div className="workspace">
                <Timeline key={run._id} steps={steps || []} active={active} />
                <div className="rail">
                  <section className="panel">
                    <h3>
                      <Box />
                      Sandbox
                    </h3>
                    <article>
                      <div>
                        Provider<strong>Daytona</strong>
                      </div>
                      <div>
                        Runtime<strong>Python</strong>
                      </div>
                      <div>
                        Lifecycle
                        <strong className={run.deleted ? "completed" : ""}>
                          {run.deleted ? (
                            <>
                              <Trash2 />
                              Deleted
                            </>
                          ) : run.sandbox ? (
                            active ? (
                              "Active"
                            ) : (
                              "Cleanup pending"
                            )
                          ) : active ? (
                            "Provisioning"
                          ) : (
                            "Unavailable"
                          )}
                        </strong>
                      </div>
                      <label>Sandbox ID</label>
                      <button
                        className="copy"
                        title={run.sandbox}
                        onClick={async () => {
                          await navigator.clipboard.writeText(
                            run.sandbox || "",
                          );
                          copy(true);
                          setTimeout(() => copy(false), 1500);
                        }}
                      >
                        {run.sandbox?.slice(0, 18) || "—"}
                        {run.sandbox && <>…{copied ? <Check /> : <Copy />}</>}
                      </button>
                    </article>
                  </section>
                  <section className="panel">
                    <h3>
                      <FolderOpen />
                      Artifacts<small>{files?.length || 0}</small>
                    </h3>
                    {chart?.url && (
                      <a href={chart.url} target="_blank" rel="noreferrer">
                        <img alt="Monthly sales revenue" src={chart.url} />
                      </a>
                    )}
                    {!files?.length && (
                      <p>{active ? "Waiting for files…" : "No files saved"}</p>
                    )}
                    {files?.map((f) => {
                      const Icon = f.name.endsWith("csv")
                        ? FileSpreadsheet
                        : f.name.endsWith("png")
                          ? FileImage
                          : f.name.endsWith("json")
                            ? Braces
                            : FileText;
                      return (
                        <a
                          className="file"
                          href={f.url || undefined}
                          key={f._id}
                          download={f.name}
                          onClick={async (e) => {
                            if (!f.url) return;
                            e.preventDefault();
                            try {
                              const r = await fetch(f.url!);
                              if (!r.ok) throw Error();
                              const a = document.createElement("a");
                              a.href = URL.createObjectURL(await r.blob());
                              a.download = f.name;
                              a.click();
                              setTimeout(
                                () => URL.revokeObjectURL(a.href),
                                10000,
                              );
                            } catch {
                              fail("Download failed. Try again.");
                            }
                          }}
                        >
                          <Icon />
                          <div>
                            {f.name}
                            <time>{(f.size / 1024).toFixed(1)} KB</time>
                          </div>
                          <Download />
                        </a>
                      );
                    })}
                  </section>
                </div>
              </div>
            </>
          )}
        </main>
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <ConvexProvider client={client}>
    <App />
  </ConvexProvider>,
);
