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
  GitCompareArrows,
  Paperclip,
  Dices,
  ShieldCheck,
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
const icons = [ChartNoAxesCombined, Gauge, CodeXml, Dices];
const kinds: Record<string, [string, typeof Box]> = {
  code: ["Source", CodeXml],
  model: ["Model", Layers],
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
      <div>
        {item.kind === "code" ? (
          <details>
            <summary>View Python</summary>
            <pre>{item.message}</pre>
          </details>
        ) : (
          item.message
        )}
      </div>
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
function useRun(runId?: Id<"runs">) {
  const args = runId ? { runId } : ("skip" as const);
  return {
    run: useQuery(api.runs.detail, args),
    steps: useQuery(api.runs.steps, args),
    files: useQuery(api.runs.artifacts, args),
  };
}
type View = ReturnType<typeof useRun>;
const duration = (run: Doc<"runs">, now: number) =>
  Math.max(0, Math.round(((run.ended || now) - run._creationTime) / 1000)) +
  "s";
function Lane({
  view,
  now,
  racing,
  label,
  fail,
  onCancel,
}: {
  view: View;
  now: number;
  racing: boolean;
  label: string;
  fail: (msg: string) => void;
  onCancel: () => void;
}) {
  const { run, steps, files } = view;
  if (!run) return <p>Loading sandbox…</p>;
  const active = run.status === "running";
  const legacy = steps?.some((s) => s.message.includes("Local inference"));
  const exit = steps
    ?.filter((s) => s.kind === "exit")
    .at(-1)
    ?.message.match(/-?\d+$/)?.[0];
  const chart = files?.find((f) => f.name.endsWith(".png"));
  return (
    <div className={racing ? "lane" : "workspace"}>
      <div>
        {racing && (
          <div className="lanehead">
            <b>{label}</b>
            <State status={run.status} />
            {run.status} · {duration(run, now)}{" "}
            {active && <button onClick={onCancel}>Cancel</button>}
          </div>
        )}
        <div className="metrics">
          <Box />{" "}
          {run.model ||
            (legacy
              ? "Qwen 2.5 · Local"
              : active
                ? "Provisioning…"
                : "Model unavailable")}
          <span>Exit {run.exit ?? exit ?? "—"}</span>
          <span className={run.deleted ? "completed" : ""}>
            {run.deleted
              ? "Deletion verified"
              : active
                ? "Running"
                : run.sandbox
                  ? "Cleanup pending"
                  : "No sandbox"}
          </span>
        </div>
        {steps?.some((s) => s.kind === "error") && (
          <p role="alert">{steps.find((s) => s.kind === "error")?.message}</p>
        )}
        <Timeline key={run._id} steps={steps || []} active={active} />
      </div>
      <div className="rail">
        <section className="panel receipt">
          <h3>
            <ShieldCheck />
            Run receipt<small>Daytona</small>
          </h3>
          <article>
            <div>
              Created
              <strong>
                {new Date(run._creationTime).toLocaleString("en-GB")}
              </strong>
            </div>
            <div>
              Ended
              <strong>
                {run.ended ? new Date(run.ended).toLocaleString("en-GB") : "—"}
              </strong>
            </div>
            <label>Sandbox ID</label>
            <code>{run.sandbox || "—"}</code>
            <details>
              <summary>SHA-256 · {files?.length || 0} files</summary>
              {files?.map((f) => (
                <div key={f._id}>
                  {f.name}
                  <code>{f.sha256 || "Legacy run"}</code>
                </div>
              ))}
            </details>
          </article>
        </section>
        <section className="panel">
          <h3>
            <FolderOpen />
            Artifacts<small>{files?.length || 0}</small>
          </h3>
          {chart?.url && (
            <a href={chart.url} target="_blank" rel="noreferrer">
              <img alt="Generated plot" src={chart.url} />
            </a>
          )}
          {!files?.length && (
            <p>{active ? "Waiting for files…" : "No files saved"}</p>
          )}
          {files?.map((f) => {
            const Icon = f.name.endsWith(".py")
              ? CodeXml
              : f.name.endsWith("csv")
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
                    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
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
  );
}
function Comparison({ a, b }: { a: View; b: View }) {
  const names = Array.from(
    new Set([...(a.files || []), ...(b.files || [])].map((f) => f.name)),
  );
  return (
    <section className="compare">
      <strong>
        <ShieldCheck />
        SHA-256
      </strong>
      {!names.length &&
        (a.run?.ended && b.run?.ended
          ? "No artifacts to compare"
          : "Waiting for artifacts…")}
      {names.map((name) => {
        const l = a.files?.find((f) => f.name === name),
          r = b.files?.find((f) => f.name === name);
        const match = l?.sha256 && l.sha256 === r?.sha256;
        return (
          <span key={name}>
            {name}{" "}
            <b className={match ? "completed" : "diff"}>
              {match
                ? "Identical"
                : l && r
                  ? "Different"
                  : a.run?.ended && b.run?.ended
                    ? l
                      ? "A only"
                      : "B only"
                    : "Pending"}
            </b>
          </span>
        );
      })}
    </section>
  );
}
function App() {
  const runs = useQuery(api.runs.list);
  const [selected, setSelected] = useState<Id<"runs">>();
  const value = new URLSearchParams(location.search).get("run");
  const linked = useQuery(
    api.runs.resolveLink,
    value && !selected ? { value } : "skip",
  );
  function select(id: Id<"runs">) {
    setSelected(id);
    history.replaceState(null, "", "/?run=" + id);
  }
  const [csv, attach] = useState<File>();
  const upload = useMutation(api.runs.uploadUrl),
    race = useMutation(api.runs.race);
  const runId = selected || (value ? linked || undefined : runs?.[0]?._id);
  const selectedView = useRun(runId);
  const { run } = selectedView;
  const pair = useQuery(api.runs.pair, run?.race ? { race: run.race } : "skip");
  const partner = useRun(
    pair ? (pair.left === runId ? pair.right : pair.left) : undefined,
  );
  const [a, b] =
    pair?.right === runId ? [partner, selectedView] : [selectedView, partner];
  const create = useMutation(api.runs.create),
    replay = useMutation(api.runs.replay),
    cancel = useMutation(api.runs.cancel);
  const [task, input] = useState(""),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const occupied = runs?.filter((r) => r.status === "running").length ?? 0;
  const connected = useConvexConnectionState().isWebSocketConnected;
  const active = run?.status === "running" || partner.run?.status === "running";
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
        attach(undefined);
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
  const launch = (task: string, racing = false) =>
    action(async () => {
      let data;
      if (csv) {
        const res = await fetch(await upload(), {
          method: "POST",
          headers: { "Content-Type": "text/csv" },
          body: csv,
        });
        if (!res.ok) throw Error();
        data = { file: (await res.json()).storageId, name: csv.name };
      }
      return (racing ? race : create)({ task, csv: data });
    });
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
          <label>Choose a prompt</label>
          {tasks.map(({ title, task }, i) => {
            const Icon = icons[i];
            return (
              <button
                className="preset"
                disabled={busy}
                key={title}
                title={task}
                onClick={() => {
                  input(task);
                  fail("");
                }}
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
            placeholder="Ask Python to compute, plot or analyze a CSV…"
            onKeyDown={(e) => {
              if (
                task.trim() &&
                !busy &&
                occupied < 2 &&
                e.key === "Enter" &&
                (e.metaKey || e.ctrlKey)
              )
                launch(task);
            }}
          />
          <input
            hidden
            id="csv"
            type="file"
            accept=".csv"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              fail("");
              attach(undefined);
              if (
                f.size > 1048576 ||
                !f.size ||
                !/^[-a-zA-Z0-9_. ()]{1,96}\.csv$/i.test(f.name)
              )
                return fail(
                  "Choose a nonempty CSV up to 1 MiB with a simple filename.",
                );
              attach(f);
            }}
          />
          <button
            className="attach"
            onClick={() =>
              csv ? attach(undefined) : document.getElementById("csv")?.click()
            }
          >
            <Paperclip />
            {csv ? csv.name + " ×" : "Attach CSV"}
            <time>{!csv && "1 MiB"}</time>
          </button>
          <div className="actions">
            <button
              className="primary"
              disabled={busy || occupied >= 2 || !task.trim()}
              onClick={() => launch(task)}
            >
              <Play fill="currentColor" />
              Run task
            </button>
            <button
              disabled={busy || occupied > 0 || !task.trim()}
              onClick={() => launch(task, true)}
              title="Run twice in parallel"
            >
              <GitCompareArrows />
              Race
            </button>
          </div>
          <p className="hint">Public tasks &amp; data · No secrets</p>
          {occupied > 0 && (
            <p className="hint">
              {occupied === 2
                ? "Both sandboxes are busy."
                : "Race needs two free sandboxes."}
            </p>
          )}
          {error && <div role="alert">{error}</div>}
          <h3 className="history">
            <History />
            Run history
          </h3>
          <nav>
            {runs
              ?.filter(
                (r, i, list) =>
                  !r.race || list.findIndex((x) => x.race === r.race) === i,
              )
              .map((r) => (
                <button
                  key={r._id}
                  className={
                    runId === r._id || (r.race && run?.race === r.race)
                      ? "selected"
                      : ""
                  }
                  onClick={() => {
                    select(r._id);
                    fail("");
                  }}
                >
                  <State status={r.status} />
                  <span>
                    {r.race ? "Race · " : ""}
                    {title(r.task)}
                  </span>
                  <time>{time(r._creationTime).slice(0, 5)}</time>
                </button>
              ))}
          </nav>
        </aside>
        <main>
          {!run ? (
            <h2>
              {run === null || linked === null
                ? "Run not found"
                : runs?.length === 0
                  ? "Choose a preset to start your first run"
                  : "Loading console…"}
            </h2>
          ) : (
            <>
              <div className="top">
                <span>
                  {run.race ? "RACE" : "RUN"} /{" "}
                  {(run.race || run._id).slice(-8).toUpperCase()}
                </span>
                {!run.race && (
                  <>
                    <Clock3 />
                    {duration(run, now)}
                  </>
                )}
                {run.filename && (
                  <>
                    {" "}
                    · <Paperclip />
                    {run.filename}
                  </>
                )}
              </div>
              <div className="heading">
                <h1>
                  {tasks.find((t) => t.task === run.task)?.title ||
                    (run.filename ? "CSV analysis" : "Custom Python")}
                </h1>
                {!run.race && (
                  <b className={"badge " + run.status}>
                    <State status={run.status} />
                    {run.status}
                  </b>
                )}
                {!active && (
                  <button
                    disabled={busy || occupied >= (run.race ? 1 : 2)}
                    onClick={() =>
                      action(() =>
                        replay({ runId: run._id, racing: !!run.race }),
                      )
                    }
                  >
                    <RotateCcw />
                    Replay{run.race ? " race" : ""}
                  </button>
                )}
                {!active && !run.race && (
                  <button
                    className="again"
                    disabled={busy || occupied >= (run.race ? 1 : 2)}
                    onClick={() =>
                      action(() => replay({ runId: run._id, racing: true }))
                    }
                  >
                    <GitCompareArrows />
                    Race
                  </button>
                )}
                {active && !run.race && (
                  <button
                    onClick={() => action(() => cancel({ runId: run._id }))}
                  >
                    <Square />
                    Cancel
                  </button>
                )}
              </div>
              <p className="desc">{run.task}</p>
              {run.race && <Comparison a={a} b={b} />}
              <div className={run.race ? "race" : ""}>
                {(run.race ? [a, b] : [a]).map((view, i) => (
                  <Lane
                    key={view.run?._id || i}
                    view={view}
                    racing={!!run.race}
                    now={now}
                    label={i ? "B" : "A"}
                    fail={fail}
                    onCancel={() =>
                      action(() => cancel({ runId: view.run!._id }))
                    }
                  />
                ))}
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
