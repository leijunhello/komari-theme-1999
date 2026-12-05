export function createLiveReader(url, options) {
  let socket;
  let request;

  function finish(error, payload, current) {
    if (!request || socket !== current) return;
    const { resolve, reject, timeout } = request;
    request = undefined;
    clearTimeout(timeout);
    if (error) reject(error);
    else resolve(payload);
  }

  function connect() {
    const current = new WebSocket(url, options);
    socket = current;
    current.addEventListener("open", () => {
      if (request && socket === current) current.send("get");
    });
    current.addEventListener("message", ({ data }) => {
      if (!request || socket !== current) return;
      try {
        const packet = JSON.parse(data);
        if (packet.status !== "success" || !packet.data?.data || !Array.isArray(packet.data.online)) {
          throw new Error("Komari 实时接口返回了无法读取的数据");
        }
        finish(null, packet.data, current);
      } catch (error) {
        finish(error, null, current);
      }
    });
    const end = () => {
      if (socket !== current) return;
      finish(new Error("Komari 实时连接已断开"), null, current);
      socket = undefined;
    };
    current.addEventListener("error", end);
    current.addEventListener("close", end);
    return current;
  }

  return function read() {
    if (request) return request.promise;
    const current = socket?.readyState < WebSocket.CLOSING ? socket : connect();
    const { promise, resolve, reject } = Promise.withResolvers();
    const timeout = setTimeout(() => {
      finish(new Error("Komari 实时接口响应超时"), null, current);
      current.close();
    }, 8000);
    request = { promise, resolve, reject, timeout };
    if (current.readyState === WebSocket.OPEN) current.send("get");
    return promise;
  };
}
