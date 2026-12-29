import { api, toast, v2 } from "./core.js";

// The frame is a sibling of the replaceable canvas. Returning to Notebooks
// preserves the Lab document and kernel until the user explicitly stops it.
const post = route => api("/api/jupyter/"+route, {method:"POST"});
const delay = ms => new Promise(resolve => setTimeout(resolve,ms));

export function usesServerLab() {
  return Boolean(v2.bootstrap?.demoLabEnabled ||
    (v2.brand?.jupyterHub && !v2.demoData && !v2.bootstrap?.sharedDemo));
}

export function prepareLab(canvas) {
  const managed = usesServerLab();
  const engine = managed ? "hub" : "lite";
  const existing = document.getElementById("v2-jupyterlab");
  if (existing?.dataset.engine === engine) return existing;
  existing?.remove();
  const frame = document.createElement("iframe");
  frame.dataset.engine = engine;
  frame.id = "v2-jupyterlab";
  frame.title = "JupyterLab";
  if (managed) frame.name = "veridian-private-lab";
  canvas.after(frame);
  if (!managed) return frame;
  const demo = Boolean(v2.bootstrap?.demoLabEnabled);
  frame.connectLab = connect;
  frame.setLabState = state;
  if (sessionStorage.getItem("veridian.lab.stopped")) state("stopped","Server stopped");
  else if (!demo && v2.bootstrap?.activePersona?.canExecuteActions === false) state("restricted","Server access requires execution permission");
  else void connect();
  return frame;

  function state(mode, label) {
    frame.dataset.state = mode;
    frame.dataset.label = label;
    frame.classList.toggle("lab-offline", mode !== "ready");
    frame.dispatchEvent(new Event("labstate"));
  }
  async function connect() {
    if (frame.dataset.state === "ready" && !confirm("Reconnect to your server? Save any open files first.")) return;
    sessionStorage.removeItem("veridian.lab.stopped");
    state("starting","Starting private server…");
    try {
      const {origin} = await post("start");
      for (let attempt=0;attempt<90;attempt++) {
        if (!frame.isConnected) return;
        const launch = await post("launch");
        if (!frame.isConnected) return;
        if (!launch.ready) { await delay(1500); continue; }
        if (demo && /^\/user\/v[a-f0-9]{32}\/lab$/.test(launch.demoPath)) {
          frame.src = launch.demoPath;
          state("ready","Temporary server · Download before stopping");
          return;
        }
        if (launch.origin !== origin || new URL(origin).protocol !== "https:") throw Error("Invalid notebook origin");
        const form = document.createElement("form");
        form.method = "POST";
        form.action = origin + "/_launch";
        form.enctype = "text/plain";
        form.target = frame.name;
        const ticket = document.createElement("input");
        ticket.type = "hidden";
        ticket.name = "ticket";
        ticket.value = launch.ticket;
        form.append(ticket);
        document.body.append(form);
        form.submit();
        form.remove();
        state("ready","Private server");
        return;
      }
      throw Error("Server startup timed out.");
    } catch (e) {
      state("error",e.message || "Unable to connect");
    }
  }
}

export function mountServerLab(canvas, frame, demo) {
  const { connectLab:connect, setLabState:state } = frame;
  const toolbar = canvas.querySelector("#lab-fullscreen").parentElement;
  const status = document.createElement("span");
  status.setAttribute("role","status");
  const button = (label, fn) => {
    const b = document.createElement("button");
    b.className = "v2-btn v2-btn-sm";
    b.textContent = label;
    b.onclick = fn;
    toolbar.append(b);
    return b;
  };
  toolbar.prepend(status);
  toolbar.querySelector("a")?.remove();
  const start = button("Connect", () => connect());
  const stop = button("Stop server", async () => {
    if (!confirm(demo ? "Stop and erase this demo session? Download any files you need first." : "Stop your server? Save open files first. Running kernels and unsaved changes will be lost.")) return;
    state("stopping","Stopping server…");
    try {
      frame.src = "about:blank";
      await post("stop");
      sessionStorage.setItem("veridian.lab.stopped","1");
      state("stopped","Server stopped");
    } catch (e) {
      state("error","Stop failed");
      toast(e.message,true);
    }
  });
  const full = toolbar.querySelector("#lab-fullscreen");
  // Update a remounted toolbar if a start or stop completed on another tab.
  if (frame.labListener) frame.removeEventListener("labstate",frame.labListener);
  frame.labListener = () => {
    const mode = frame.dataset.state;
    status.textContent = frame.dataset.label;
    start.hidden = !["stopped","error","ready"].includes(mode);
    start.textContent = mode === "ready" ? "Reconnect" : "Connect";
    stop.hidden = mode !== "ready";
    full.hidden = mode !== "ready" || !document.fullscreenEnabled;
  };
  frame.addEventListener("labstate",frame.labListener);
  frame.labListener();
}
