/** 节点派生值：卡片、表格、跑马灯共用一套算法，避免三处各算各的。 */
import { ratio } from "./format.js";

export function derived(node) {
  const m = node.metrics;
  const base = node.traffic_base === 1000 ? 1000 : 1024;
  const used = node.month_used ?? null;
  return {
    base,
    cpu: m ? m.cpu : null,
    mem: m ? ratio(m.mem_used, m.mem_total) : null,
    disk: m ? ratio(m.disk_used, m.disk_total) : null,
    traffic: node.traffic_limit > 0 && used !== null ? ratio(used, node.traffic_limit) : null,
    used,
    rx: m ? m.net_rx : null,
    tx: m ? m.net_tx : null,
    totalRx: m ? m.total_rx : null,
    totalTx: m ? m.total_tx : null,
    uptime: m ? m.uptime : null,
    load: m ? m.load : null,
    tcp: m ? m.tcp : null,
    udp: m ? m.udp : null,
    procs: m ? m.procs : null,
  };
}

export function statusOf(node) {
  if (!node.online) return { label: "离线", tone: "bad" };
  if (!node.metrics) return { label: "暂无数据", tone: "off" };
  return { label: "在线", tone: "ok" };
}

/** 自定义线路优先，其次是 Glass 上已有的节点线路顺序。 */
export function pickProbes(pings, lines, max = 3) {
  const all = pings ?? [];
  const wanted = String(lines || "")
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!wanted.length) {
    const preferred = all.filter((p) => p.preferred);
    if (preferred.length) return preferred.slice(0, max);
    const carriers = ["电信", "联通", "移动"].map((name) => all.find((p) => p.label === name)).filter(Boolean);
    return [...carriers, ...all.filter((p) => !carriers.includes(p))].slice(0, max);
  }
  const byName = new Map(all.map((p) => [p.name, p]));
  return wanted.map((name) => byName.get(name)).filter(Boolean).slice(0, max);
}

function probeLabel(name) {
  const carrier = name.match(/电信|联通|移动/)?.[0];
  if (carrier) return carrier + (name.includes("备用") ? "备用" : "");
  if (/cloudflare/i.test(name)) return "CF边缘";
  if (name.includes("腾讯华东")) return "腾讯华东";
  return name;
}

/** 每格用固定的时间窗，空窗保留为灰色，全失败继续记入丢包率。 */
export function cardProbes(result, preferred, now = Date.now()) {
  const count = 22;
  const start = now - 3_600_000;
  const span = (now - start) / count;
  const records = new Map();
  for (const row of result?.records ?? []) {
    const time = Date.parse(row.time);
    if (!Number.isFinite(time) || !Number.isFinite(row.value) || time < start || time > now) continue;
    const id = Number(row.task_id);
    if (!records.has(id)) records.set(id, []);
    records.get(id).push({ time, value: row.value });
  }

  const tasks = result?.tasks ?? [];
  const selected = preferred.map((entry) => ({
    entry,
    task: tasks.find((task) => Number(task.id) === entry.id) ?? tasks.find((task) => task.name === entry.name),
  })).filter(({ task }) => task);
  const selectedIds = new Set(selected.map(({ task }) => task.id));
  return [...selected, ...tasks.filter((task) => !selectedIds.has(task.id)).map((task) => ({ task }))]
    .map(({ task, entry }) => {
      const points = records.get(Number(task.id)) ?? [];
      const slots = Array.from({ length: count }, (_, i) => ({ time: start + i * span, values: [], failed: 0 }));
      let latest = null;
      let failed = 0;
      for (const point of points) {
        const index = Math.min(count - 1, Math.floor((point.time - start) / span));
        const slot = slots[index];
        if (point.value < 0) { failed++; slot.failed++; }
        else {
          slot.values.push(point.value);
          if (!latest || point.time >= latest.time) latest = point;
        }
      }
      const loss = points.length ? 100 * failed / points.length : null;
      const samples = slots.map(({ time, values, failed: misses }) => {
        const total = values.length + misses;
        values.sort((a, b) => a - b);
        return { time, latency: values[Math.floor(values.length / 2)] ?? null, loss: total ? 100 * misses / total : null };
      });
      return { id: task.id, name: task.name, label: entry?.label ?? probeLabel(task.name), preferred: Boolean(entry), ms: latest?.value ?? null, loss, samples };
    });
}

/**
 * 探测回包 → 一条条线路。卡片（最新值）和详情（整条曲线）共用这一份归一化：
 *   · `ping`   一串采样，`task_id` 是探测任务的 id，`latency` 是这一桶的中位往返（全超时为 null）
 *   · `probes` id → 管理员给探测任务起的名字（「电信」「联通」「移动」之类）
 *   · `loss`   整个窗口的丢包率，按 id 给
 * 超时点保留成 null，画图时断线，不连桥。
 */
export function normalizePing(data) {
  if (!data) return [];
  const names = data.probes || {};
  const loss = data.loss || {};
  const ids = [...new Set((data.ping || []).map((point) => point.task_id))].sort((a, b) => a - b);
  return ids
    .map((id) => {
      const points = (data.ping || [])
        .filter((point) => point.task_id === id)
        .sort((a, b) => a.ts - b.ts);
      const last = [...points].reverse().find((point) => Number.isFinite(point.latency));
      return {
        id,
        name: names[String(id)] || `探测 ${id}`,
        points,
        ms: last ? last.latency : null,
        loss: Number(loss[String(id)] ?? 0),
      };
    })
    .filter((probe) => probe.points.length > 0);
}

/** 一条线路窗口内的统计：MIN / AVG / MAX / P50 / P99，只算有读数的点。 */
export function probeStats(points) {
  const values = points.map((p) => p.latency).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!values.length) return null;
  const at = (p) => values[Math.min(values.length - 1, Math.floor(p * values.length))];
  const avg = values.reduce((sum, v) => sum + v, 0) / values.length;
  return { min: values[0], max: values[values.length - 1], avg, p50: at(0.5), p99: at(0.99) };
}

/** 排序：线上优先，缺数据的沉底。 */
export function sortValue(node, key) {
  const d = derived(node);
  switch (key) {
    case "name": return node.name.toLowerCase();
    case "group": return (node.group || "￣").toLowerCase();
    case "status": return node.online ? 0 : 1;
    case "uptime": return d.uptime ?? -1;
    case "load": return Array.isArray(d.load) ? d.load[0] : -1;
    case "cpu": return d.cpu ?? -1;
    case "mem": return d.mem ?? -1;
    case "disk": return d.disk ?? -1;
    case "traffic": return d.traffic ?? -1;
    case "rx": return d.rx ?? -1;
    case "tx": return d.tx ?? -1;
    case "expires": return Number.isFinite(node.expires_in) ? node.expires_in : 1e9;
    default: return node.sort ?? node.id;
  }
}
