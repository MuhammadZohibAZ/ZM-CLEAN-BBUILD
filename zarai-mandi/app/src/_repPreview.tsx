// Rep app preview harness (not part of the customer app): runs the P4 rep app on its own, renders single screens
// for screenshots and the Figma exports, and holds the hooks the scripts in app/scripts drive.
//   /_rep-preview.html?app=p4[&start=home]     the rep app, live (also what /rep.html opens)
//   /_rep-preview.html?proto=p4&screen=home    one screen (add &tall=1 for full length, &dump=1 for the Figma export)
//   /_rep-preview.html?proto=cust&screen=rates customer screens for the Figma export
import { useEffect } from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import { LangProvider } from "./customer-face/shared/i18n/LangProvider";
import App from "./App";
import { P1Brand } from "./_protos/brand";
import { P4 } from "./_protos/p4";
import { CUST } from "./_protos/cust";
import { LiveApp } from "./_protos/app";
import { signOutRep } from "./lib/repAccount";

const PROTOS: Record<string, Record<string, () => React.ReactElement>> = { p1: { brand: P1Brand }, p4: P4, cust: CUST };

const q = new URLSearchParams(location.search);

// ?click=Text one|Text two clicks those buttons in turn after the page renders.
if (q.get("click")) {
  q.get("click")!.split("|").forEach((label, i) => {
    setTimeout(() => {
      // "fill:placeholder=value" types into an input; "fillall:value" types into every empty visible input; anything else clicks by text
      if (label.startsWith("fill:") || label.startsWith("fillall:")) {
        const setVal = (inp: HTMLInputElement, v: string) => {
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
          setter.call(inp, v);
          inp.dispatchEvent(new Event("input", { bubbles: true }));
        };
        if (label.startsWith("fillall:")) {
          const v = label.slice(8);
          [...document.querySelectorAll<HTMLInputElement>("input")].filter((i) => i.offsetParent && !i.value && i.type !== "file").forEach((i) => setVal(i, v));
        } else {
          const [ph, v] = label.slice(5).split("=");
          const inp = [...document.querySelectorAll<HTMLInputElement>("input")].find((i) => (i.placeholder || "").includes(ph));
          if (inp) setVal(inp, v);
        }
        return;
      }
      const el = [...document.querySelectorAll<HTMLElement>("button, a, label")].find((b) => b.textContent?.trim().includes(label) || b.getAttribute("aria-label") === label);
      if (el) el.click();
      else [...document.querySelectorAll<HTMLElement>("div, li, span, p")].reverse().find((n) => n.textContent?.trim() === label)?.click();
    }, 1500 + i * 700);
  });
}

// ?real=1 renders the whole app and lists elements wider than the screen.
function WideAudit() {
  useEffect(() => {
    const id = setTimeout(() => {
      const W = document.documentElement.clientWidth;
      const rows: string[] = [];
      document.querySelectorAll<HTMLElement>("body *").forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width > W + 1 && rows.length < 25) rows.push(Math.round(r.width) + "px " + el.tagName + "." + String(el.className).slice(0, 90));
      });
      const pre = document.createElement("pre");
      pre.textContent = "WIDE W=" + W + " | " + rows.join(" | ") + " | END";
      document.body.appendChild(pre);
    }, 5000);
    return () => clearTimeout(id);
  }, []);
  return <App />;
}

// ?dump=1 exposes window.__figDump(): the rendered screen as editable layers (JSON) for the Figma "Rep builder" plugin.
if (q.get("dump")) {
  (window as unknown as { __figDump: () => Promise<string> }).__figDump = async () => {
    const { dumpScreen } = await import("./_figmaDump");
    const root = Array.from(document.getElementById("preview")!.children).find((c) => c.tagName === "DIV") as HTMLElement;
    return JSON.stringify(await dumpScreen(root));
  };
}

// ?measure=Label|nav:2|aria:Back reports where those elements sit, for prototype hotspots.
if (q.get("measure")) {
  setTimeout(() => {
    const root = (document.getElementById("preview")!.firstElementChild as HTMLElement).getBoundingClientRect();
    const find = (label: string): HTMLElement | undefined => {
      if (label.startsWith("nav:")) return document.querySelectorAll<HTMLElement>("nav button")[Number(label.slice(4))];
      if (label.startsWith("aria:")) return document.querySelector<HTMLElement>(`[aria-label="${label.slice(5)}"]`) ?? undefined;
      return [...document.querySelectorAll<HTMLElement>("button, a, label")].find((b) => b.textContent?.trim().includes(label));
    };
    const out: Record<string, number[] | null> = {};
    // "scroll" = how much taller the page is than the screen (biggest vertical scroller)
    const scrollers = [...document.querySelectorAll<HTMLElement>("*")].filter((el) => getComputedStyle(el).overflowY === "auto" && el.scrollHeight > el.clientHeight + 1);
    out["scroll"] = [scrollers.reduce((m, el) => Math.max(m, el.scrollHeight - el.clientHeight), 0)];
    // "box" = the main scroller as [top, height, full content height], for prototype scroll areas
    const main = scrollers.sort((a, b) => b.clientHeight - a.clientHeight)[0];
    if (main) { const b = main.getBoundingClientRect(); out["box"] = [Math.round(b.top - root.top), Math.round(b.height), main.scrollHeight]; }
    for (const label of q.get("measure")!.split("|")) {
      const r = find(label)?.getBoundingClientRect();
      out[label] = r ? [Math.round(r.left - root.left), Math.round(r.top - root.top), Math.round(r.width), Math.round(r.height)] : null;
    }
    const pre = document.createElement("pre");
    pre.textContent = "MEASURE" + JSON.stringify(out) + "END";
    document.body.appendChild(pre);
  }, Number(q.get("mdelay") ?? 6000));
}

function OneScreen() {
  const S = PROTOS[q.get("proto")!]?.[q.get("screen") ?? "home"];
  const BOARD_W: Record<string, number> = { brand: 1280, standee: 960, mockups: 2600, mockupHero: 1920, mockupFeatures: 1920, mockupFlow: 1920 };
  const bw = BOARD_W[q.get("screen") ?? ""];
  if (!S) return <p>unknown screen</p>;
  return (
    <div style={{ width: bw ?? 400, height: q.get("tall") || bw ? "auto" : 817 }}>
      {q.get("tall") && <style>{"[data-screen]{height:auto!important;overflow:visible!important}[data-body]{overflow:visible!important;flex:none!important}"}</style>}
      <S />
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("preview")!).render(
  <LangProvider>
    {q.get("app") ? (
      // ?app=p4 runs the rep app live (real navigation, motion, timed toasts)
      // signed=1 (set by rep.html): the real rep app, signed in through the main app's onboarding
      <LiveApp variant={q.get("app") + "/"} screens={PROTOS[q.get("app")!] ?? {}} start={q.get("start") ?? "obLang"} onSignOut={q.get("signed") ? signOutRep : undefined} />
    ) : q.get("proto") ? (
      <OneScreen />
    ) : q.get("real") ? (
      <WideAudit />
    ) : (
      <LiveApp variant="p4/" screens={P4} start={q.get("start") ?? "obLang"} />
    )}
  </LangProvider>,
);
