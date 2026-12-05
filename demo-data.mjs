const GiB = 1024 ** 3;
const minute = 60_000;
const demoNodes = [
  { id: "demo-atlas", name: "示例·极光", region: "🇯🇵", os: "Ubuntu 24.04 LTS", day: 10, offset: 540, used: 42, limit: 120, price: 7 },
  { id: "demo-harbor", name: "示例·海港", region: "🇸🇬", os: "Alpine Linux 3.22", day: 15, offset: 480, used: 16, limit: 80, price: 4 },
  { id: "demo-orbit", name: "示例·星轨", region: "🇬🇧", os: "Debian 12", day: 18, offset: 0, used: 106, limit: 200, price: 0 },
  { id: "demo-pine", name: "示例·松林", region: "🇰🇷", os: "Ubuntu 24.04 LTS", day: 20, offset: 540, used: 180, limit: 220, price: 10 },
  { id: "demo-dawn", name: "示例·晨光", region: "🇺🇸", os: "Debian 12", day: 23, offset: -300, used: 10, limit: 65, price: 5 },
  { id: "demo-cedar", name: "示例·雪松", region: "🇸🇪", os: "Alpine Linux 3.22", day: 28, offset: 60, used: 8, limit: 90, price: 3 },
];
const epoch = Date.now();

function report(node, index, now) {
  const phase = Math.floor((now - epoch) / 1000);
  const total = (node.used + phase / 25_000) * GiB;
  const mem = (index % 3 + 1) * 2 * GiB;
  return {
    updated_at: new Date(index === 5 ? now - 11 * minute : now).toISOString(),
    cpu: { usage: 5 + index * 6 + (phase % 8) / 2 },
    ram: { total: mem, used: Math.round(mem * (0.24 + index * 0.065)) },
    disk: { total: 48 * GiB, used: (9 + 5 * index) * GiB },
    load: { load1: 0.07 + index * 0.13, load5: 0.04 + index * 0.08, load15: 0.01 + index * 0.07 },
    network: { down: 1408 + 413 * index, up: 2902 + 371 * index, totalDown: Math.round(total * 0.63), totalUp: Math.round(total * 0.37) },
    uptime: 93_600 + index * 97_200,
    connections: { tcp: 41 + index * 6, udp: 12 },
    process: 50 + index,
  };
}

export function live() {
  const now = Date.now();
  return {
    online: demoNodes.slice(0, 5).map((node) => node.id),
    data: Object.fromEntries(demoNodes.map((node, index) => [node.id, report(node, index, now)])),
  };
}

const tasks = [{ id: 1, name: "演示·电信" }, { id: 2, name: "演示·联通" }, { id: 3, name: "演示·移动" }];
const settings = {
  sitename: "Komari 1999 演示站",
  record_preserve_time: 24,
  theme: "Komari1999",
  theme_settings: {
    trafficRules: JSON.stringify(Object.fromEntries(demoNodes.map((node) => [node.id, { resetDay: node.day, offsetMinutes: node.offset, precision: 1 }]))),
  },
};

export function result(method, params = {}) {
  if (method === "public:getPublicSettings") return settings;
  if (method === "public:getNodesInformation") {
    return demoNodes.map((node, i) => ({
      uuid: node.id, name: node.name, region: node.region, os: node.os, weight: i,
      group: i < 3 ? "演示 A 组" : "演示 B 组", arch: i % 2 ? "arm64" : "x86_64",
      cpu_name: "演示处理器", cpu_cores: 2 + 2 * (i % 3), virtualization: "KVM",
      mem_total: 2 * (i % 3 + 1) * GiB, disk_total: 48 * GiB,
      traffic_limit: node.limit * GiB, traffic_limit_type: "sum", currency: "CNY",
      price: node.price || -1, billing_cycle: 30,
      expired_at: new Date(epoch + (25 + i * 10) * 24 * 60 * minute).toISOString(),
    }));
  }
  const position = demoNodes.findIndex((node) => node.id === params.uuid);
  if (position < 0) return { records: [], tasks: [] };
  const hours = Math.min(24, Math.max(1, Number(params.hours) || 1));
  const now = Date.now();
  const step = hours * 60 * minute / 60;
  if (method === "public:getRecordsByUUID") {
    return { records: Array.from({ length: 60 }, (_, i) => ({
      time: new Date(now - (59 - i) * step).toISOString(), cpu: 8 + position * 5 + Math.sin(i * 0.45) * 5,
      ram_total: 2 * GiB, ram: 2 * GiB * (0.28 + position * 0.065 + Math.sin(i * 0.12) * 0.025),
      net_in: 3200 + i * 90 + Math.sin(i / 3) * 1800,
      net_out: 1400 + i * 30 + Math.sin(i / 6) * 680,
    })) };
  }
  if (method === "public:getPingRecords") {
    const records = tasks.flatMap((task) => Array.from({ length: 60 }, (_, i) => ({
      task_id: task.id, time: new Date(now - (59 - i) * step).toISOString(),
      value: (i + 2 * position + task.id) % (32 + task.id * 7) === 0
        ? -1 : Math.round(49 + position * 19 + task.id * 36 + Math.sin(i * 0.28) * 18),
    })));
    return { records, tasks: tasks.map((task) => ({
      ...task, loss: 100 * records.filter((point) => point.task_id === task.id && point.value < 0).length / 60,
    })) };
  }
}