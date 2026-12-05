import { h } from "../lib/dom.js";
import { latencyTone, tone, bytes, rate, ago } from "../lib/format.js";
import { derived, pickProbes, statusOf } from "../lib/node.js";
import { trafficText } from "../lib/traffic.js";
import flags from "./flags.js";

const METERS = [["cpu", "CPU"], ["mem", "内存"], ["disk", "磁盘"], ["traffic", "用量"]];
const CURRENCY = { CNY: "¥", USD: "$", EUR: "€", GBP: "£", JPY: "¥" };
const BILLING = { 30: " / 月", 90: " / 季", 180: " / 半年", 365: " / 年" };
const PROBE_TIME = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit" });
const SYSTEMS = [
  [/ubuntu/i, "U", "ubuntu"], [/alpine/i, "A", "alpine"], [/armbian/i, "A", "armbian"],
  [/debian/i, "D", "debian"], [/windows/i, "W", "windows"],
];

function systemMark(os) {
  return SYSTEMS.find(([pattern]) => pattern.test(os || "")) ?? [null, "L", "linux"];
}

function flagCode(region = "") {
  if (/^[A-Za-z]{2}$/.test(region)) return region.toLowerCase();
  const letters = [...region].map((character) => character.codePointAt(0) - 0x1f1e6);
  return letters.length === 2 && letters.every((letter) => letter >= 0 && letter < 26)
    ? String.fromCharCode(...letters.map((letter) => letter + 97)) : "";
}

function setRegion(element, region) {
  const code = flagCode(region);
  if (element.dataset.region === region) return;
  element.dataset.region = region;
  element.replaceChildren(Object.hasOwn(flags, code)
    ? h("img", { src: flags[code], alt: code.toUpperCase(), width: 16, height: 12 })
    : document.createTextNode(region));
}

function planLabel(node) {
  if (node.price === -1) return "免费";
  if (node.long_term) return "长期";
  if (!(node.price > 0)) return "—";
  return (CURRENCY[node.currency] || (node.currency ? node.currency + " " : ""))
    + node.price + (BILLING[node.billing_cycle] || (node.billing_cycle > 0 ? " / " + node.billing_cycle + " 天" : ""));
}

function metricLine(label, content) {
  return h("div", { class: "card-line" }, h("span", { class: "card-line-label" }, label), content);
}

export function createCard(node, ctx) {
  const ui = { meters: {} };
  ui.flag = h("span", { class: "node-region" }, node.country || "");
  ui.system = h("span", { class: "node-system", "aria-hidden": "true" });
  ui.name = h("span", { class: "node-name" }, node.name);
  ui.lamp = h("i", { class: "lamp", "aria-hidden": "true" });
  ui.status = h("span", {});
  const title = h("div", { class: "node-title" }, ui.flag, ui.system, ui.name,
    h("span", { class: "node-status" }, ui.lamp, ui.status));

  ui.plan = h("b", { class: "node-plan" });
  ui.os = h("span", { class: "node-os" });
  const meta = h("div", { class: "node-meta" }, ui.plan, ui.os);

  const meters = h("div", { class: "meters" });
  for (const [key, label] of METERS) {
    const fill = h("div", { class: "fill" });
    const track = h("div", { class: "track", "aria-hidden": "true" }, fill);
    const value = h("span", { class: "meter-value" }, "—");
    const row = h("div", { class: "meter", dataset: { m: key } },
      h("span", { class: "meter-label" }, label), track, value);
    ui.meters[key] = { row, track, fill, value };
    meters.append(row);
  }

  ui.load = h("span", { class: "load-values" }, "—");
  ui.netDown = h("span", { class: "net-down" }, "—");
  ui.netUp = h("span", { class: "net-up" }, "—");
  ui.monthDown = h("span", {}, "—");
  ui.monthUp = h("span", {}, "—");
  ui.reset = h("time", { class: "traffic-reset", hidden: true });
  const details = h("div", { class: "card-lines" },
    metricLine("负载", ui.load),
    metricLine("网速", h("div", { class: "card-directional" }, ui.netDown, ui.netUp)),
    metricLine("月流量", h("div", { class: "card-directional" }, ui.monthDown, ui.monthUp, ui.reset)));

  ui.probePanel = h("div", { class: "card-probe-panel" + (ctx.config.cardPingLayout === "rows" ? " is-stacked" : ""), "aria-label": "近一小时探测" });
  const body = h("div", { class: "node-body" }, meta, meters, details,
    ctx.config.showNodePing !== false ? ui.probePanel : null);
  const el = h("article", {
    class: "node", dataset: { id: String(node.id) }, tabindex: "0", role: "button",
    "aria-label": node.name + " 节点详情",
  }, title, body);
  el._ui = ui;
  updateCard(el, node, ctx);
  return el;
}

function displayBytesPair(used, total, base) {
  return Number.isFinite(total) && total > 0 ? bytes(used, base) + " / " + bytes(total, base) : bytes(used, base);
}

function setMeter(meter, percent, label, options = {}) {
  const valid = Number.isFinite(percent);
  meter.value.textContent = label;
  meter.row.dataset.tone = valid ? tone(percent) : "none";
  meter.track.classList.toggle("is-unlimited", options.unlimited === true);
  meter.fill.hidden = !valid || percent <= 0;
  meter.fill.style.setProperty("--pct", valid ? String(Math.max(0, Math.min(100, percent))) : "0");
  meter.track.title = valid ? percent.toFixed(1) + "%" : "";
}

export function updateCard(el, node, ctx) {
  const ui = el._ui;
  const d = derived(node);
  const status = statusOf(node);
  const [ , symbol, system] = systemMark(node.os);
  const m = node.metrics ?? {};

  el.classList.toggle("is-off", !node.online);
  setRegion(ui.flag, node.country || "");
  ui.name.textContent = node.name;
  ui.name.title = node.name;
  ui.system.className = "node-system " + system;
  ui.system.textContent = symbol;
  ui.system.title = node.os || "";
  ui.lamp.className = "lamp tone-" + status.tone;
  ui.status.textContent = !node.online ? "离线" : node.metrics ? "在线" : "无数据";
  ui.status.title = !node.online && Number.isFinite(node.last_seen_ago) ? "上次上报 " + ago(node.last_seen_ago) + " 前" : "";

  ui.plan.textContent = planLabel(node);
  ui.os.textContent = node.os || "系统未知";
  ui.os.title = [node.os, node.kernel, node.arch].filter(Boolean).join(" · ");
  setMeter(ui.meters.cpu, d.cpu, Number.isFinite(d.cpu) ? d.cpu.toFixed(2) + "%" : "—");
  setMeter(ui.meters.mem, d.mem, displayBytesPair(m.mem_used, m.mem_total ?? node.mem_total, 1024));
  setMeter(ui.meters.disk, d.disk, displayBytesPair(m.disk_used, m.disk_total ?? node.disk_total, 1024));
  setMeter(ui.meters.traffic, d.traffic, trafficText(node, d.used), { unlimited: !(node.traffic_limit > 0) });

  ui.load.textContent = d.load?.map((value) => value.toFixed(2)).join("  ") || "—";
  ui.netDown.textContent = "▼ " + rate(d.rx);
  ui.netUp.textContent = "▲ " + rate(d.tx);
  ui.monthDown.textContent = "▼ " + bytes(m.month_rx, d.base);
  ui.monthUp.textContent = "▲ " + bytes(m.month_tx, d.base);
  ui.monthDown.title = "探针本周期下载量";
  ui.monthUp.title = "探针本周期上传量";
  ui.reset.hidden = !node.traffic_reset;
  if (node.traffic_reset) {
    ui.reset.textContent = node.traffic_reset.label;
    ui.reset.dateTime = node.traffic_reset.dateTime;
    ui.reset.title = node.traffic_reset.title;
  }

  const data = ctx.pings?.get(node.id);
  const probeStateChanged = ui.probes !== data || ui.probesOnline !== node.online;
  if (ctx.config.showNodePing !== false && (probeStateChanged || !ui.probePanel.childElementCount)) {
    ui.probes = data;
    ui.probesOnline = node.online;
    renderProbes(ui.probePanel, pickProbes(data, ctx.config.cardPingLines, 4), Boolean(data) || !node.online);
  }
}

function sparkline(samples, kind) {
  const metric = kind === "latency" ? "延迟" : "丢包";
  const spark = h("div", { class: "probe-spark " + kind, "aria-hidden": "true" });
  for (const { time, latency, loss } of samples) {
    const value = kind === "latency" ? latency : loss;
    const stamp = PROBE_TIME.format(time);
    const failed = kind === "latency" && value === null && loss === 100;
    const state = failed ? "bad" : kind === "latency" ? latencyTone(value)
      : value === null ? "none" : value >= 50 ? "bad" : value > 0 ? "warn" : "ok";
    const label = failed ? "探测失败" : value === null ? "无采样"
      : kind === "latency" ? Math.round(value) + " ms" : value.toFixed(1) + "%";
    spark.append(h("i", { class: "tone-" + state, title: stamp + " · " + metric + " " + label }));
  }
  return spark;
}

function renderProbes(panel, probes, loaded) {
  const header = h("div", { class: "probe-header", "aria-hidden": "true" },
    h("span", {}), h("span", {}, "延迟"), h("span", {}, "丢包"));
  const rows = probes.map((probe) => {
    const loss = probe.loss;
    const lossTone = loss === null ? "none" : loss >= 50 ? "bad" : loss > 0 ? "warn" : "ok";
    const time = Number.isFinite(probe.ms) ? Math.round(probe.ms) + "ms" : probe.loss === 100 ? "超时" : "—";
    const timeTone = probe.loss === 100 ? "bad" : latencyTone(probe.ms);
    const lossLabel = loss === null ? "—" : (loss % 1 ? loss.toFixed(1) : String(loss)) + "%";
    return h("div", { class: "probe-row", title: probe.name },
      h("span", { class: "probe-name" }, probe.label || probe.name),
      h("div", { class: "probe-metric", "aria-label": "延迟 " + time },
        h("b", { class: "probe-number tone-" + timeTone }, time), sparkline(probe.samples, "latency")),
      h("div", { class: "probe-metric", "aria-label": "丢包 " + lossLabel },
        h("b", { class: "probe-number tone-" + lossTone }, lossLabel), sparkline(probe.samples, "loss")));
  });
  panel.replaceChildren(header, ...(rows.length ? rows : [
    h("p", { class: "probe-empty" }, loaded ? "暂无探测数据" : "正在读取探测数据…"),
  ]));
}
