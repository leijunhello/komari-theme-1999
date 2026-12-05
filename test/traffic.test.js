import assert from "node:assert/strict";
import test from "node:test";
import { parseTrafficRules, trafficUsage } from "../src/assets/js/lib/traffic.js";

const node = { uuid: "demo-id", traffic_limit_type: "sum" };
const at = (time, bytes = 7) => ({ updated_at: time, network: { totalUp: bytes, totalDown: 0 } });

test("未配置时使用探针读数，空设置正常工作", () => {
  assert.equal(parseTrafficRules("").size, 0);
  assert.equal(parseTrafficRules("{错误").size, 0);
  assert.equal(parseTrafficRules({ "demo-id": { resetDay: 32 } }).size, 0);
  assert.deepEqual(trafficUsage(node, at("2026-01-12T00:00:00Z")), { used: 7, reset: null });
});

test("较短月份按月末切换，并保留配置的 UTC 偏移", () => {
  const rule = parseTrafficRules({ "demo-id": { resetDay: 31, offsetMinutes: 480 } }).get("demo-id");
  const now = Date.parse("2026-02-27T01:00:00Z");
  const value = trafficUsage(node, at("2026-02-27T00:57:00Z"), rule, now);
  assert.equal(value.used, 7);
  assert.equal(value.reset.dateTime, "2026-02-27T16:00:00.000Z");
  assert.match(value.reset.title, /2026-02-28 00:00 UTC\+08:00/);
});

test("当前周期采用商家校准，跨周期回到探针累计量", () => {
  const rule = parseTrafficRules({
    "demo-id": {
      resetDay: 18, sampleAt: "2026-01-20T00:00:00Z",
      probeBytes: 5, billedBytes: 42, precision: 2, estimated: true,
    },
  }).get("demo-id");
  const sameCycle = trafficUsage(node, at("2026-02-17T23:55:00Z"), rule, Date.parse("2026-02-17T23:56:00Z"));
  assert.equal(sameCycle.used, 44);
  assert.match(sameCycle.usedLabel, /^≈/);
  const nextCycle = trafficUsage(node, at("2026-02-18T00:10:00Z"), rule, Date.parse("2026-02-18T00:11:00Z"));
  assert.equal(nextCycle.used, 7);
  assert.doesNotMatch(nextCycle.usedLabel, /^≈/);
});
