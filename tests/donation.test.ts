import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// 실제 donation 핸들러를 로드하되 네트워크·DB·런타임 설정은 이 테스트 안에서 대체한다.
test("신청 금액 범위와 배포 환경의 MIN_AMOUNT 우선순위", async () => {
  let handler: (req: Request) => Promise<Response>;
  let minimum: string | undefined;
  const runtime = {
    env: { get: (key: string) => key === "MIN_AMOUNT" ? minimum : undefined },
    serve: (fn: typeof handler) => { handler = fn; },
  };
  const hooks = registerHooks({
    load(url, context, next) {
      if (!url.endsWith("/functions/_shared/http.ts")) return next(url, context);
      return { format: "module", shortCircuit: true, source: `
        export const corsHeaders = {}, ipHash = () => null;
        export const json = (data, status = 200) => Response.json(data, {status});
        export const serviceClient = () => ({
          from: () => ({insert: data => ({select: () => ({single: () => ({data})})})})
        });
      ` };
    },
  });
  const request = async (amount: unknown, status: number) => {
    const result = await handler(new Request("http://localhost/donation", {
      method: "POST", body: JSON.stringify({action:"create", name:"모의후원", amount}),
    }));
    assert.equal(result.status, status, String(amount));
    const body = await result.json();
    if (status === 200) assert.equal(body.amount, amount);
    else assert.match(body.error, /금액/);
  };
  try {
    Object.assign(globalThis, { Deno: runtime });
    for (minimum of [undefined, "100", "1000"]) {
      await import("../supabase/functions/donation/index.ts?min=" + minimum);
      for (const amount of [-1, 0, 1, 99, 100.5, 1000001]) await request(amount, 400);
      for (const amount of [100, 101, 500, 999]) await request(amount, minimum === "1000" ? 400 : 200);
      for (const amount of [1000, 5000, 9000, 20000, 1000000]) await request(amount, 200);
    }
  } finally {
    hooks.deregister();
    Reflect.deleteProperty(globalThis, "Deno");
  }
});
