/** 表格视图：1999 年的列表控件。节点多的时候比卡片好使。 */
import { h } from "../lib/dom.js";
import { derived, pickProbes, statusOf } from "../lib/node.js";
import { bytes, rate, uptime, latencyTone, tone } from "../lib/format.js";
import { trafficText } from "../lib/traffic.js";

export const COLUMNS = [
  { key: "name", label: "节点", cls: "name-col" },
  { key: "group", label: "分组" },
  { key: "status", label: "状态" },
  { key: "uptime", label: "运行时间" },
  { key: "load", label: "1 分钟负载", num: true },
  { key: "cpu", label: "CPU", num: true },
  { key: "mem", label: "内存", num: true },
  { key: "disk", label: "磁盘", num: true },
  { key: "traffic", label: "流量", num: true },
  { key: "rx", label: "↓ 下载", num: true },
  { key: "tx", label: "↑ 上传", num: true },
  { key: "ping", label: "延迟", num: true },
  { key: "expires", label: "到期", num: true },
];

export function createTable(nodes, ctx, sort, onSort) {
  const headRow = h("tr");
  for (const col of COLUMNS) {
    const active = sort.key === col.key;
    const arrow = active ? (sort.dir > 0 ? "▲" : "▼") : "";
    const btn = h("button", {
      class: "th-btn",
      type: "button",
      "aria-label": `按 ${col.label} 排序`,
      onclick: () => onSort(col.key),
    }, col.label, arrow ? h("span", { class: "arrow" }, arrow) : null);
    headRow.append(h("th", {
      class: col.num ? "num" : "",
      scope: "col",
      "aria-sort": active ? (sort.dir > 0 ? "ascending" : "descending") : "none",
    }, btn));
  }

  const tbody = h("tbody");
  const rows = new Map();
  for (const node of nodes) {
    const row = buildRow(node, ctx);
    rows.set(node.id, row);
    tbody.append(row.el);
  }

  const widths = ["230", "100", "88", "78", "66", "56", "56", "60", "174", "86", "86", "80", "68"];
  const cols = h("colgroup", {}, widths.map((w) => h("col", w ? { style: { width: `${w}px` } } : {})));
  headRow.append(h("th", { class: "spacer", scope: "col" }, ""));
  const table = h("table", { class: "nodes" }, cols, h("thead", {}, headRow), tbody);
  const el = h("div", { class: "table-scroll" }, table);
  return { el, rows };
}

function buildRow(node, ctx) {
  const d = derived(node);
  const cells = {};

  const lamp = h("i", { class: "lamp" });
  const name = h("span", { class: "name" }, node.name);
  cells.name = h("td", {}, h("div", { class: "name-cell" }, lamp, name,
    h("span", { class: "flag", style: { fontSize: "9px", color: "var(--ink-faint)", fontFamily: "var(--mono)" } }, node.country || "--")));

  cells.group = h("td", {}, node.group || "未分组");
  cells.status = h("td", {});
  cells.uptime = h("td", { class: "uptime" }, "");
  cells.load = h("td", { class: "num" }, "");
  cells.cpu = h("td", { class: "num" }, "");
  cells.mem = h("td", { class: "num" }, "");
  cells.disk = h("td", { class: "num" }, "");
  cells.traffic = h("td", { class: "num" }, "");
  cells.rx = h("td", { class: "num" }, "");
  cells.tx = h("td", { class: "num" }, "");
  cells.ping = h("td", { class: "num" }, "");
  cells.expires = h("td", { class: "num" }, "");

  const el = h("tr", {
    dataset: { id: String(node.id) },
    tabindex: "-1",
  }, cells.name, cells.group, cells.status, cells.uptime, cells.load, cells.cpu, cells.mem,
    cells.disk, cells.traffic, cells.rx, cells.tx, cells.ping, cells.expires);

  const row = { el, cells, lamp, name };
  updateRow(row, node, ctx);
  return row;
}

export function updateRow(row, node, ctx) {
  const d = derived(node);
  const st = statusOf(node);
  row.el.classList.toggle("is-off", !node.online);
  row.lamp.className = `lamp tone-${st.tone === "ok" ? "ok" : st.tone === "bad" ? "bad" : "off"}`;
  row.name.textContent = node.name;
  row.name.title = node.name;

  row.cells.group.textContent = node.group || "未分组";
  row.cells.uptime.textContent = uptime(d.uptime);
  row.cells.uptime.style.color = "var(--ink-dim)";
  row.cells.load.textContent = Array.isArray(d.load) ? d.load[0].toFixed(2) : "—";
  row.cells.status.replaceChildren(h("span", { class: `pill tone-${st.tone}` }, st.label));

  const num = (cell, value, suffix = "%", code = null) => {
    if (!Number.isFinite(value)) {
      cell.textContent = "—";
      cell.style.color = "var(--ink-faint)";
      return;
    }
    cell.textContent = `${Math.round(value)}${suffix}`;
    const t = tone(value);
    cell.style.color = t === "bad" ? "var(--bad)" : t === "warn" ? "var(--warn)" : "";
  };
  num(row.cells.cpu, d.cpu);
  num(row.cells.mem, d.mem);
  num(row.cells.disk, d.disk);
  row.cells.traffic.replaceChildren(h("span", { class: "table-traffic-label" }, trafficText(node, d.used)));
  if (node.traffic_reset) {
    row.cells.traffic.append(h("time", { class: "traffic-reset", datetime: node.traffic_reset.dateTime, title: node.traffic_reset.title }, node.traffic_reset.label));
  }

  row.cells.rx.textContent = rate(d.rx);
  row.cells.tx.textContent = rate(d.tx);
  row.cells.rx.title = bytes(d.totalRx, d.base);
  row.cells.tx.title = bytes(d.totalTx, d.base);

  const probes = pickProbes(ctx.pings?.get(node.id), ctx.config.cardPingLines, 1);
  const probe = probes[0];
  row.cells.ping.textContent = Number.isFinite(probe?.ms) ? `${Math.round(probe.ms)}ms` : probe?.loss === 100 ? "超时" : "—";
  row.cells.ping.title = Number.isFinite(probe?.loss) ? `${probe.name} · 丢包 ${probe.loss.toFixed(1)}%` : "无采样";
  row.cells.ping.style.color = latencyTone(probes[0]?.ms) === "bad" ? "var(--bad)" : "";

  const left = node.expires_in;
  if (node.long_term) {
    row.cells.expires.textContent = "长期";
    row.cells.expires.style.color = "";
    row.cells.expires.title = "";
  } else if (Number.isFinite(left)) {
    row.cells.expires.textContent = left < 0 ? "已到期" : left === 0 ? "今天到期" : `剩 ${left} 天`;
    row.cells.expires.style.color = left <= 7 ? "var(--bad)" : "";
    row.cells.expires.title = node.expires_at || "";
  } else {
    row.cells.expires.textContent = "—";
    row.cells.expires.style.color = "var(--ink-faint)";
  }
}
