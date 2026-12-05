import { createLiveReader } from "./live.js";
import { parseTrafficRules, trafficUsage } from "./traffic.js";
import { cardProbes } from "./node.js";

export const SHORT = "Komari1999";
export const preview = Boolean(document.querySelector('meta[name="komari-preview"]'));
const websocketOrigin = location.origin.replace(/^http/, "ws");
const readLive = createLiveReader(websocketOrigin + "/api/clients");
const aliases = { "¥": "CNY", "￥": "CNY", "$": "USD", "€": "EUR", "£": "GBP" };
let serial = 0;
let publicInfo;
let rules;
let catalog;
let catalogTime = 0;

async function rpc(method, params = {}, signal) {
  const id = ++serial;
  const response = await fetch("/api/rpc2", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    signal,
  });
  if (!response.ok) throw new Error("Komari HTTP " + response.status);
  const result = await response.json();
  if (result.error) throw new Error(result.error.message);
  return result.result;
}

function settings() {
  return publicInfo ??= rpc("public:getPublicSettings").catch(() => null);
}

async function visibleNodes(signal) {
  if (catalog && Date.now() - catalogTime < 30_000) return catalog;
  catalog = await rpc("public:getNodesInformation", {}, signal);
  if (!Array.isArray(catalog)) throw new Error("Komari 节点列表格式异常");
  catalogTime = Date.now();
  return catalog;
}

function reportMetrics(report) {
  if (!report) return null;
  const { cpu, ram, disk, network, connections, load } = report;
  const averageLoads = [load?.load1, load?.load5, load?.load15];
  return {
    cpu: cpu?.usage,
    mem_total: ram?.total,
    mem_used: ram?.used,
    disk_total: disk?.total,
    disk_used: disk?.used,
    month_rx: network?.totalDown,
    month_tx: network?.totalUp,
    net_rx: network?.down,
    net_tx: network?.up,
    uptime: report.uptime,
    tcp: connections?.tcp,
    udp: connections?.udp,
    procs: report.process,
    load: averageLoads.every(Number.isFinite) ? averageLoads : null,
  };
}

function normalizeNode(node, report, online, now, rules) {
  const expiry = Date.parse(node.expired_at);
  const days = Math.ceil((expiry - now) / 86_400_000);
  const longTerm = days > 36500 || node.price === -1;
  const realExpiry = Number.isFinite(days) && new Date(expiry).getUTCFullYear() > 1970;
  const seen = Date.parse(report?.updated_at);
  const traffic = trafficUsage(node, report, rules.get(node.uuid) ?? rules.get(node.name), now);
  return {
    id: node.uuid, name: node.name, sort: node.weight, online,
    country: node.region, group: node.group, os: node.os, kernel: node.kernel_version, arch: node.arch,
    cpu_name: node.cpu_name, cpu_cores: node.cpu_cores, virt: node.virtualization,
    mem_total: node.mem_total, disk_total: node.disk_total, swap_total: node.swap_total, public_remark: node.public_remark,
    price: node.price, currency: aliases[node.currency] || node.currency, billing_cycle: node.billing_cycle,
    expires_at: !longTerm && realExpiry ? node.expired_at : null,
    expires_in: !longTerm && realExpiry ? days : null, long_term: longTerm,
    last_seen_ago: online ? 0 : Number.isFinite(seen) ? Math.max(0, (now - seen) / 1000) : null,
    traffic_base: 1024, traffic_limit: node.traffic_limit,
    month_used: traffic.used, traffic_label: traffic.usedLabel, traffic_reset: traffic.reset,
    metrics: reportMetrics(report),
  };
}

function thin(points, maxPoints) {
  if (points.length <= maxPoints) return points;
  return Array.from({ length: maxPoints }, (_, i) => points[Math.round(i * (points.length - 1) / (maxPoints - 1))]);
}

export const api = {
  async nodes(signal) {
    const live = preview
      ? fetch("/__preview/live", { signal }).then((response) => {
          if (!response.ok) throw new Error("预览实时接口 HTTP " + response.status);
          return response.json();
        })
      : readLive();
    const [nodes, status, trafficRules] = await Promise.all([
      visibleNodes(signal), live, rules ??= settings().then((config) => parseTrafficRules(
        config?.theme === SHORT ? config.theme_settings?.trafficRules : null,
      )),
    ]);
    const online = new Set(status.online);
    const now = Date.now();
    return nodes.map((node) => normalizeNode(node, status.data[node.uuid], online.has(node.uuid), now, trafficRules));
  },
  async me() {
    const config = await settings();
    return { site_name: config?.sitename, history_days: Number(config?.record_preserve_time) / 24 || 7 };
  },
  async hasSession() {
    const response = await fetch("/api/me", {
      credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) throw new Error("登录状态暂不可用");
    return (await response.json()).logged_in === true;
  },
  async config() {
    const config = await settings();
    return config?.theme === SHORT ? config.theme_settings : null;
  },
  async metrics(id, hours, points) {
    const result = await rpc("public:getRecordsByUUID", { uuid: id, hours: String(hours) });
    return thin((result?.records ?? []).map((r) => ({
      ts: Date.parse(r.time), cpu: r.cpu,
      mem: r.ram_total > 0 ? r.ram / r.ram_total * 100 : null,
      net_rx: r.net_in, net_tx: r.net_out,
    })).filter((p) => Number.isFinite(p.ts)).sort((a, b) => a.ts - b.ts), points);
  },
  async cardPing(id) {
    const result = await rpc("public:getPingRecords", { uuid: id, hours: "1" });
    return cardProbes(result, []);
  },
  async ping(id, hours, maxPoints) {
    const result = await rpc("public:getPingRecords", { uuid: id, hours: String(hours) });
    const byTask = new Map();
    for (const row of result?.records ?? []) {
      const ts = Date.parse(row.time);
      if (!Number.isFinite(ts)) continue;
      if (!byTask.has(row.task_id)) byTask.set(row.task_id, []);
      byTask.get(row.task_id).push({ task_id: row.task_id, ts, latency: row.value >= 0 ? row.value : null });
    }
    return {
      ping: [...byTask.values()].flatMap((items) => thin(items.sort((a, b) => a.ts - b.ts), maxPoints)),
      probes: Object.fromEntries((result?.tasks ?? []).map((task) => [task.id, task.name])),
      loss: Object.fromEntries((result?.tasks ?? []).map((task) => [task.id, task.loss])),
    };
  },
};
