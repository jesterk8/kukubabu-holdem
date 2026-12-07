var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// worker/index.js
var Room = class {
  static {
    __name(this, "Room");
  }
  constructor(state) {
    this.state = state;
  }
  async fetch(req) {
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected a websocket", { status: 426 });
    const url = new URL(req.url);
    const role = url.searchParams.get("role") === "host" ? "host" : "client";
    const cid = (url.searchParams.get("cid") || "").replace(/[^\w-]/g, "").slice(0, 40);
    const key = (url.searchParams.get("key") || "").slice(0, 64);
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    if (role === "host") {
      const owner = await this.state.storage.get("key"), heir = await this.state.storage.get("heirKey");
      if (!owner) await this.state.storage.put("key", key);
      const isOwner = !owner || owner === key, isHeir = !isOwner && !!heir && heir === key;
      const live = this.state.getWebSockets("host").filter((h) => h.readyState === 1);
      let shut = null;
      if (!isOwner && !isHeir) shut = [4003, "This table belongs to someone else"];
      else if (live.length && (isHeir || live.some((h) => this.state.getTags(h).includes("heir")))) shut = [4009, "Someone else is hosting this table"];
      if (shut) {
        this.state.acceptWebSocket(server, ["reject"]);
        server.close(shut[0], shut[1]);
        return new Response(null, { status: 101, webSocket: client });
      }
      this.state.acceptWebSocket(server, ["host", isHeir ? "heir" : "own"]);
      for (const ws of this.state.getWebSockets("host")) if (ws !== server) try {
        ws.close(4e3, "Replaced");
      } catch (e) {
      }
      server.send(JSON.stringify({ t: "_hostok" }));
      for (const ws of this.state.getWebSockets()) {
        const tags = this.state.getTags(ws);
        if (ws !== server && tags[0] && tags[0].startsWith("c:")) try {
          ws.send(JSON.stringify({ t: "_hostup" }));
        } catch (e) {
        }
      }
    } else {
      if (!cid) return new Response("Missing player id", { status: 400 });
      this.state.acceptWebSocket(server, ["c:" + cid]);
      server.send(JSON.stringify({ t: "_hello", host: this.state.getWebSockets("host").length > 0 }));
    }
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage(ws, data) {
    if (typeof data !== "string" || data.length > 2e5) return;
    const tag = this.state.getTags(ws)[0];
    let m;
    try {
      m = JSON.parse(data);
    } catch (e) {
      return;
    }
    if (tag === "host") {
      if (m && m.ctl === "heir" && typeof m.key === "string") {
        this.state.storage.put("heirKey", m.key.slice(0, 64));
        return;
      }
      if (!m || typeof m.to !== "string") return;
      const out = JSON.stringify(m.msg);
      for (const t of this.state.getWebSockets("c:" + m.to)) try {
        t.send(out);
      } catch (e) {
      }
    } else if (tag && tag.startsWith("c:")) {
      if (m && m.t === "ping") return;
      const out = JSON.stringify({ from: tag.slice(2), msg: m });
      for (const h of this.state.getWebSockets("host")) try {
        h.send(out);
      } catch (e) {
      }
    }
  }
  webSocketClose(ws) {
    this.gone(ws);
  }
  webSocketError(ws) {
    this.gone(ws);
  }
  gone(ws) {
    try {
      ws.close(1e3, "bye");
    } catch (e) {
    }
    const tag = this.state.getTags(ws)[0];
    if (tag === "host") {
      if (this.state.getWebSockets("host").some((h) => h !== ws && h.readyState === 1)) return;
      for (const c of this.state.getWebSockets()) if (c !== ws) try {
        c.send(JSON.stringify({ t: "_hostgone" }));
      } catch (e) {
      }
    } else if (tag && tag.startsWith("c:")) {
      if (this.state.getWebSockets(tag).some((x) => x !== ws)) return;
      const out = JSON.stringify({ from: tag.slice(2), leave: true });
      for (const h of this.state.getWebSockets("host")) try {
        h.send(out);
      } catch (e) {
      }
    }
  }
};
var worker_default = {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/api/ping") return new Response("ok", { headers: { "cache-control": "no-store" } });
    if (url.pathname === "/api/ws") {
      const room = (url.searchParams.get("room") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
      if (!room) return new Response("Missing table code", { status: 400 });
      return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(req);
    }
    return env.ASSETS.fetch(req);
  }
};

// ../../../tmp/wr/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// ../../../tmp/wr/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-YZAv9X/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = worker_default;

// ../../../tmp/wr/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-YZAv9X/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  Room,
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=index.js.map
