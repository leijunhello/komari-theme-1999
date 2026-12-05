import { bytes } from "./format.js";

const GB = 1024 ** 3;
const UNITS = ["B", "KB", "MB", "GB", "TB", "PB"];
const safeBytes = (value) => Number.isSafeInteger(value) && value >= 0;

export function parseTrafficRules(value) {
  const rules = new Map();
  let configured;
  try { configured = typeof value === "string" ? JSON.parse(value || "{}") : value; }
  catch { return rules; }
  if (!configured || typeof configured !== "object" || Array.isArray(configured)) return rules;

  for (const [node, rule] of Object.entries(configured)) {
    if (!rule || typeof rule !== "object" || Array.isArray(rule)) continue;
    const { resetDay, offsetMinutes = 0, sampleAt, probeBytes, billedBytes, precision, estimated } = rule;
    if (!node || !Number.isInteger(resetDay) || resetDay < 1 || resetDay > 31) continue;
    if (!Number.isInteger(offsetMinutes) || offsetMinutes < -720 || offsetMinutes > 840) continue;
    const timestamp = typeof sampleAt === "string" && /(Z|[+-]\d\d:\d\d)$/.test(sampleAt)
      ? Date.parse(sampleAt) : null;
    const baseline = Number.isFinite(timestamp) && safeBytes(probeBytes) && safeBytes(billedBytes)
      ? { timestamp, probeBytes, billedBytes, estimated: estimated === true } : null;
    rules.set(node, { resetDay, offsetMinutes, baseline, precision: Number.isInteger(precision) && precision >= 0 && precision <= 3 ? precision : null });
  }
  return rules;
}

function quotaBytes(value) {
  if (value === 0) return "0 B";
  const exponent = Math.max(0, Math.min(UNITS.length - 1, Math.floor(Math.log(value) / Math.log(1024))));
  return (value / 1024 ** exponent).toFixed(1) + " " + UNITS[exponent];
}

function resetCycle(day, offsetMinutes, now) {
  const offset = offsetMinutes * 60_000;
  const local = new Date(now + offset);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth();
  const resetAt = (index) => {
    const lastDay = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
    return Date.UTC(year, index, Math.min(day, lastDay)) - offset;
  };
  const currentMonth = now < resetAt(month) ? month - 1 : month;
  return { start: resetAt(currentMonth), next: resetAt(currentMonth + 1), offset };
}

function timezone(offsetMinutes) {
  if (!offsetMinutes) return "UTC";
  const absolute = Math.abs(offsetMinutes);
  const pad = (value) => String(value).padStart(2, "0");
  return "UTC" + (offsetMinutes < 0 ? "−" : "+") + pad(Math.floor(absolute / 60)) + ":" + pad(absolute % 60);
}

export function trafficUsage(node, report, rule, now = Date.now()) {
  const up = report?.network?.totalUp;
  const down = report?.network?.totalDown;
  const totals = { sum: up + down, max: Math.max(up, down), min: Math.min(up, down), up, down };
  const raw = totals[node.traffic_limit_type || "max"];
  const observed = Number.isFinite(raw) && raw >= 0 ? raw : null;
  if (!rule) return { used: observed, reset: null };

  const { resetDay, offsetMinutes, precision, baseline } = rule;
  const { start, next, offset } = resetCycle(resetDay, offsetMinutes, now);
  const reportAt = Date.parse(report?.updated_at);
  const inCycle = reportAt >= start && reportAt < next ? observed : null;
  const hasBaseline = baseline && baseline.timestamp >= start && baseline.timestamp < next;
  const used = hasBaseline ? baseline.billedBytes + Math.max(0, (inCycle ?? 0) - baseline.probeBytes) : inCycle;
  const usedLabel = precision !== null && used !== null
    ? (hasBaseline && baseline.estimated ? "≈" : "") + (used / GB).toFixed(precision) + " GB" : undefined;
  const localDate = new Date(next + offset).toISOString().slice(0, 10);
  const source = hasBaseline ? "商家基准用量加探针增量" : "探针本周期用量";
  return {
    used,
    usedLabel,
    reset: {
      label: "每月 " + resetDay + " 日重置",
      dateTime: new Date(next).toISOString(),
      title: "下次重置 " + localDate + " 00:00 " + timezone(offsetMinutes) + " · " + source,
    },
  };
}

export function trafficText(node, used) {
  const format = node.traffic_reset ? quotaBytes : (value) => bytes(value, node.traffic_base);
  const label = node.traffic_label || (Number.isFinite(used) ? format(used) : "—");
  return node.traffic_limit > 0 ? label + " / " + format(node.traffic_limit) : label;
}
