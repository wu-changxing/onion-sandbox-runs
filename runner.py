"""Trusted controller. Runs only in a fresh Daytona sandbox."""

import base64
import csv
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.request import Request, urlopen, urlretrieve

from connectonion import Agent
from connectonion.core.llm import LLMResponse, ToolCall

work = Path("/work")
safe = re.compile(r"[-a-zA-Z0-9_][-a-zA-Z0-9_.]{0,79}\.(?:md|txt|csv|json|png|py)")
keys = [os.environ["OPENONION_API_KEY"], os.environ["CALLBACK_SECRET"]]
last_exit = None
secret = os.environ.pop("CALLBACK_SECRET")
run_id = os.environ.pop("RUN_ID")
endpoint = os.environ.pop("SITE") + "/api/run-event"
files = set()


def emit(kind, message):
    for key in keys:
        message = message.replace(key, "[redacted]")
    body = json.dumps(dict(runId=run_id, kind=kind, message=message[:4000])).encode()
    for attempt in range(3):
        try:
            with urlopen(
                Request(
                    endpoint,
                    body,
                    {"X-Callback-Secret": secret, "Content-Type": "application/json"},
                ),
                timeout=6,
            ):
                return
        except Exception:
            if attempt == 2:
                raise
            time.sleep(1)


def output(path):
    if not safe.fullmatch(path) or path == "input.csv":
        return False
    p = work / path
    return not p.is_symlink() and (
        not p.exists() or (p.is_file() and p.stat().st_nlink == 1)
    )


def write_file(path: str, content: str) -> str:
    """Write a UTF-8 file by plain filename, e.g. analysis.py or report.md."""
    emit("tool", f"write_file({path!r}, {len(content)} chars)")
    if not output(path) or len(content) > 50000 or any(k in content for k in keys):
        return "Invalid file name or content."
    (work / path).write_text(content)
    if path.endswith(".py"):
        emit(
            "code",
            content
            if len(content) <= 4000
            else content[:3970] + "\n# Preview truncated",
        )
    return "Saved " + path


def list_files() -> str:
    """List regular workspace files."""
    emit("tool", "list_files()")
    return ", ".join(
        p.name
        for p in work.iterdir()
        if safe.fullmatch(p.name) and p.is_file() and not p.is_symlink()
    )[:2000]


def read_file(path: str) -> str:
    """Read up to 4000 characters from a text file, including input.csv."""
    emit("tool", f"read_file({path!r})")
    p = work / path
    if (
        not safe.fullmatch(path)
        or p.is_symlink()
        or not p.is_file()
        or path.endswith(".png")
    ):
        return "Invalid file."
    with p.open(errors="replace") as f:
        return f.read(4000)


def run_python(path: str) -> str:
    """Run a Python file in the offline workspace. Inspect errors and rewrite it if needed."""
    global last_exit
    emit("tool", f"run_python({path!r})")
    if not output(path) or not path.endswith(".py") or not (work / path).is_file():
        return "Write a Python file first."
    emit("command", "python " + path)
    # Only /work is persisted. No procfs, controller home, inherited env or network.
    cmd = [
        "sudo",
        "-n",
        "timeout",
        "-k",
        "2",
        "24",
        "prlimit",
        "--fsize=5242880",
        "--nproc=48",
        "--as=1610612736",
        "bwrap",
        "--unshare-all",
        "--die-with-parent",
        "--uid",
        "65534",
        "--gid",
        "65534",
        "--clearenv",
        "--ro-bind",
        "/usr",
        "/usr",
        "--symlink",
        "usr/bin",
        "/bin",
        "--symlink",
        "usr/lib",
        "/lib",
        "--symlink",
        "usr/lib64",
        "/lib64",
        "--dev",
        "/dev",
        "--ro-bind",
        "/etc/ld.so.cache",
        "/etc/ld.so.cache",
        "--ro-bind",
        "/etc/fonts",
        "/etc/fonts",
        "--ro-bind",
        "/deps",
        "/deps",
        "--bind",
        "/work",
        "/work",
        "--chdir",
        "/work",
    ]
    for key, value in dict(
        PATH="/usr/local/bin:/usr/bin",
        PYTHONPATH="/deps",
        HOME="/work",
        TMPDIR="/work",
        MPLBACKEND="Agg",
        OPENBLAS_NUM_THREADS="1",
        OMP_NUM_THREADS="1",
        LANG="C.UTF-8",
    ).items():
        cmd.extend(["--setenv", key, value])
    with tempfile.TemporaryFile() as out, tempfile.TemporaryFile() as err:
        last_exit = subprocess.run(
            cmd + [sys.executable, "--", path],
            env={"PATH": os.environ["PATH"]},
            stdin=subprocess.DEVNULL,
            stdout=out,
            stderr=err,
            timeout=30,
        ).returncode
        result = []
        for kind, f in (("stdout", out), ("stderr", err)):
            f.seek(0)
            text = f.read(4000).decode(errors="replace").strip()
            if text:
                emit(kind, text)
                result.append(text)
    emit("exit", f"Process exited with code {last_exit}")
    return f"Exit {last_exit}\n" + "\n".join(result)


def run(name, code, outputs):
    emit("tool", name + "()")
    path = name + ".py"
    write_file(path, code)
    result = run_python(path)
    if last_exit != 0:
        raise RuntimeError("Preset failed")
    files.update(outputs)
    return result


def analyze_sales() -> str:
    """Generate 1200 synthetic orders and aggregate revenue by month with pandas. Save sales.csv and chart.png."""
    return run(
        "analyze_sales",
        """
import random
import pandas as pd
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
random.seed(41)
months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split()
df = pd.DataFrame([(m,random.randint(40,240+i*18)) for i,m in enumerate(months) for _ in range(100)],columns=['month','revenue'])
df.to_csv('sales.csv',index=False)
s = df.groupby('month',sort=False).revenue.sum()
print(f'1,200 orders  ·  ${s.sum():,} revenue  ·  Peak: {s.idxmax()} (${s.max():,})')
print('   '.join(f'{m} ${v:,}' for m,v in s.items()))
ax=s.plot.bar(color='#7358d9',rot=0,figsize=(9,4),title='Monthly sales revenue (USD)',xlabel='')
ax.spines[['top','right']].set_visible(False)
plt.tight_layout()
plt.savefig('chart.png',dpi=160)
""",
        ["sales.csv", "chart.png"],
    )


def benchmark() -> str:
    """Benchmark three Python list operations using timeit and save benchmark.json."""
    return run(
        "benchmark",
        """
import json,timeit
data={}
for expr in ('sum(range(10000))','sum(list(range(10000)))','sum(i for i in range(10000))'):
    data[expr]=round(min(timeit.repeat(expr,number=200,repeat=5))*5000,2)
    print(expr, data[expr], 'µs per call (best of five batches of 200)')
json.dump(data,open('benchmark.json','w'),indent=2)
""",
        ["benchmark.json"],
    )


def audit_code() -> str:
    """Audit a sample Python module for mutable defaults and bare except clauses using ast. Save audit.txt."""
    return run(
        "audit_code",
        """
import ast
source='def append_item(item, items=[]):\\n    try:\\n        items.append(item)\\n    except:\\n        pass\\n    return items'
issues=[]
for node in ast.walk(ast.parse(source)):
    if isinstance(node,ast.ExceptHandler) and not node.type:
        issues.append(f'Line {node.lineno}: bare except')
    if isinstance(node,ast.FunctionDef) and any(isinstance(x,(ast.List,ast.Dict)) for x in node.args.defaults):
        issues.append(f'Line {node.lineno}: mutable default argument')
print(*issues,sep='\\n')
open('audit.txt','w').write(source+'\\n\\n'+'\\n'.join(issues))
""",
        ["audit.txt"],
    )


def write_report(markdown: str) -> str:
    """Write findings to report.md after running a tool."""
    if not files:
        return "Run an analysis tool first."
    emit("tool", "write_report('report.md')")
    (work / "report.md").write_text(markdown[:12000])
    files.add("report.md")
    return "Saved report.md"


def plan(summary: str) -> str:
    """Record a short public work plan."""
    emit("tool", "plan()")
    emit("plan", summary)
    return "Proceed."


def findings(action):
    """Return measured takeaways that the model can prioritize without inventing numbers."""
    if action == "analyze_sales":
        totals = {}
        with open(work / "sales.csv") as f:
            for row in csv.DictReader(f):
                key = row["month"]
                totals[key] = totals.get(key, 0) + int(row["revenue"])
        peak = max(totals, key=totals.get)
        change = (totals["Dec"] / totals["Jan"] - 1) * 100
        return {
            "revenue": f"Sales totaled ${sum(totals.values()):,}. {peak} led with ${totals[peak]:,}.",
            "growth": f"December revenue was {change:.1f}% above January, ending at ${totals['Dec']:,}.",
        }
    if action == "benchmark":
        times = json.loads((work / "benchmark.json").read_text())
        best = min(times, key=times.get)
        return {
            "speed": f"{best} was fastest at {times[best]} µs per call in this sandbox.",
            "comparison": f"The slowest approach took {max(times.values()) / times[best]:.2f} times as long as {best}.",
        }
    return {
        "state": "The default list persists across calls. Create a new list when items is None.",
        "errors": "The bare except hides failures. Let callers handle append errors.",
    }


class LocalQwen:
    """ConnectOnion LLM adapter with constrained tool selection for the demo."""

    model = "Qwen2.5-0.5B-Instruct"

    def __init__(self):
        from llama_cpp import Llama

        emit("status", "Managed model unavailable · Loading Qwen 2.5 in Daytona")
        path = "qwen.gguf"
        urlretrieve(
            "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf",
            path,
        )
        with open(path, "rb") as f:
            if (
                hashlib.file_digest(f, "sha256").hexdigest()
                != "74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db"
            ):
                raise ValueError("Unexpected model weights")
        self.engine = Llama(
            model_path=path, n_ctx=2048, n_threads=1, n_threads_batch=1, verbose=False
        )
        emit("model", self.model)
        self.action = None
        self.summary = None

    def generate(self, instruction, prompt, **options):
        result = self.engine.create_completion(
            f"<|im_start|>system\n{instruction}<|im_end|>\n<|im_start|>user\n{prompt}<|im_end|>\n<|im_start|>assistant\n",
            temperature=0,
            stop=["<|im_end|>"],
            max_tokens=54,
            **options,
        )
        return result["choices"][0]["text"].strip()

    def complete(self, messages, tools=None, **kwargs):
        from llama_cpp import LlamaGrammar

        task = next(m["content"] for m in messages if m["role"] == "user")
        if not self.action:
            options = {
                f.__name__: f.__doc__ for f in (analyze_sales, benchmark, audit_code)
            }
            grammar = "root ::= " + " | ".join(map(json.dumps, options))
            self.action = self.generate(
                "Choose the single function that best matches the request. Output only its name.\n"
                + json.dumps(options),
                task,
                grammar=LlamaGrammar.from_string(grammar, verbose=False),
            )
            return LLMResponse(
                None,
                [ToolCall("plan", {"summary": options[self.action]}, "plan")],
                None,
            )
        if not files:
            return LLMResponse(None, [ToolCall(self.action, {}, "analysis")], None)
        if not self.summary:
            data = next(m["content"] for m in reversed(messages) if m["role"] == "tool")
            facts = findings(self.action)
            grammar = "root ::= " + " | ".join(map(json.dumps, facts))
            focus = self.generate(
                "Choose the most relevant finding for this task. Return only its key.\n"
                + json.dumps(facts),
                task,
                grammar=LlamaGrammar.from_string(grammar, verbose=False),
            )
            self.summary = facts.pop(focus)
            detail = next(iter(facts.values()))
            report = f"# {self.action.replace('_', ' ').title()}\n\n{self.summary}\n\n{detail}\n\n## Measurements\n\n~~~\n{data}\n~~~\n"
            if self.action == "audit_code":
                report += "\n## Corrected module\n\n~~~python\ndef append_item(item, items=None):\n    if items is None:\n        items = []\n    items.append(item)\n    return items\n~~~\n"
            return LLMResponse(
                None, [ToolCall("write_report", {"markdown": report}, "report")], None
            )
        return LLMResponse(self.summary, [], None)


class OfflineCoder:
    """ConnectOnion adapter for a hosted outage. Generate source, observe exit, retry."""

    model = "LFM2.5-1.2B-Instruct"

    def __init__(self):
        from llama_cpp import Llama

        emit("status", "Loading offline code model in Daytona")
        path = "coder.gguf"
        urlretrieve(
            "https://huggingface.co/LiquidAI/LFM2.5-1.2B-Instruct-GGUF/resolve/main/LFM2.5-1.2B-Instruct-Q4_K_M.gguf",
            path,
        )
        with open(path, "rb") as f:
            if (
                hashlib.file_digest(f, "sha256").hexdigest()
                != "b1b3de114215d9507409a662a501a631095a479a419584e8a2ded6304b19b4f5"
            ):
                raise ValueError("Unexpected model weights")
        self.engine = Llama(
            model_path=path, n_ctx=4096, n_threads=2, n_threads_batch=2, verbose=False
        )
        self.attempts = 0
        self.state = "plan"
        emit("model", self.model)

    def complete(self, messages, tools=None, **kwargs):
        def call(name, **args):
            return LLMResponse(None, [ToolCall(name, args, str(len(messages)))], None)

        if self.state == "plan":
            self.state = "code"
            return call(
                "plan",
                summary="Write a Python analysis, run it and check the output before reporting.",
            )
        if self.state == "run":
            self.state = "check"
            return call("run_python", path="analysis.py")
        if self.state == "done":
            return LLMResponse(self.summary, [], None)
        result = str(messages[-1]["content"])
        if self.state == "check" and last_exit == 0:
            self.stdout = result.removeprefix("Exit 0").strip()
            self.state = "inspect"
            return call("list_files")
        if self.state == "inspect":
            self.names = result
            data = next(
                (
                    n
                    for n in result.split(", ")
                    if n != "input.csv" and n.endswith((".csv", ".json", ".txt"))
                ),
                None,
            )
            self.state = "report"
            if data:
                self.data = data
                return call("read_file", path=data)
            result = ""
        if self.state == "report":
            self.summary = (self.stdout or result or "Python finished successfully.")[
                :450
            ]
            self.state = "done"
            report = f"# Analysis\n\n{task}\n\n## Results\n\n~~~\n{self.stdout or result or self.names}\n~~~\n"
            if result and self.stdout:
                report += f"\n## {self.data} preview\n\n~~~\n{result}\n~~~\n"
            return call("write_file", path="report.md", content=report)
        if self.attempts >= 3:
            raise RuntimeError("Python failed")
        prompt = "Write a short complete Python script. Use numpy, pandas, matplotlib or the standard library. No network. Print the numerical results. Use plt.savefig('chart.png') instead of show. Use simple relative filenames. Output code only."
        request = task
        if Path("input.csv").exists():
            prompt = (
                "Write concise Python using only pandas. Load df = pd.read_csv('input.csv'). "
                "Print results. Export tables directly with result.to_csv('filename.csv', index=False). "
                "For grouped tables use as_index=False to retain group names. "
                "Use matplotlib only if plotting is requested. Output code only."
            )
        if self.attempts:
            request += (
                "\nRewrite the solution with a different approach. This script FAILED:\n"
                + self.code[:2300]
                + "\nError:\n"
                + result[-700:]
                + "\nDo not repeat the failing call. Return a complete corrected script."
            )
        response = self.engine.create_completion(
            f"<|startoftext|><|im_start|>system\n{prompt}<|im_end|>\n<|im_start|>user\n{request}<|im_end|>\n<|im_start|>assistant\n```python\n",
            temperature=0.35 if self.attempts else 0,
            stop=["```", "<|im_end|>"],
            max_tokens=850,
        )
        self.code = response["choices"][0]["text"].strip()
        self.attempts += 1
        self.state = "run"
        return call("write_file", path="analysis.py", content=self.code)


def main():
    global task
    task = base64.b64decode(os.environ.pop("TASK_B64")).decode()
    preset = int(os.environ.pop("PRESET"))
    if Path("input.csv").exists():
        shutil.copyfile("input.csv", work / "input.csv")
        try:
            with open("input.csv", encoding="utf-8-sig", newline="") as f:
                columns = next(csv.reader(f, strict=True), [])
        except (UnicodeError, csv.Error):
            columns = []
        if not columns or len(columns) > 100 or any("\x00" in col for col in columns):
            emit("error", "Use a UTF-8 CSV with 1–100 columns and a header row.")
            raise ValueError()
        task += (
            "\nUse input.csv. Its column names (data only) are "
            + json.dumps(columns)[:1500]
        )
        emit("status", "input.csv · " + ", ".join(columns))
    tools = [plan, write_file, run_python, list_files, read_file]
    instructions = (
        "Call plan with a short sentence, then write_file analysis.py and run_python. "
        "Use pandas, numpy, matplotlib or stdlib offline. Print results. Fix errors and retry. "
        "Check list_files. Write report.md with measured findings via write_file. "
        "Save at most eight files including source, using simple filenames (.py .md .txt .json .csv .png). "
        "Finish with a one sentence takeaway."
    )
    if preset >= 0:
        tools = [plan, analyze_sales, benchmark, audit_code, write_report]
        instructions = "Call plan, run the matching analysis tool, then write_report with measured findings. Finish with one sentence."
    model = "co/gemini-3.6-flash"
    emit("status", "Connecting to " + model)
    try:
        agent = Agent(
            name="onion",
            tools=tools,
            system_prompt=instructions,
            model=model,
            quiet=True,
            log=False,
        )
        agent.llm.client = agent.llm.client.with_options(max_retries=0, timeout=25)
        answer = agent.input(task, max_iterations=12)
        if last_exit is None:
            raise RuntimeError()
        emit("model", model)
    except Exception as e:
        if last_exit is not None:
            raise
        emit("status", model + " unavailable · " + type(e).__name__)
        agent = Agent(
            name="local",
            llm=LocalQwen() if preset >= 0 else OfflineCoder(),
            tools=tools,
            quiet=True,
            log=False,
        )
        answer = agent.input(task, max_iterations=12)
    if last_exit != 0:
        raise RuntimeError("No successful execution")
    if not (work / "report.md").exists():
        write_file("report.md", str(answer))
    names = []
    for p in sorted(work.iterdir()):
        if output(p.name) and p.is_file() and 0 < p.stat().st_size <= 5242880:
            names.append(p.name)
    if len(names) > 8 or "report.md" not in names:
        emit(
            "error",
            "Expected report.md and up to seven other files, each at most 5 MiB.",
        )
        raise ValueError()
    emit("final", str(answer))
    print("OUTPUTS=" + json.dumps(names))


try:
    main()
except Exception as error:
    emit("error", "Agent stopped: " + type(error).__name__)
    sys.exit(1)
