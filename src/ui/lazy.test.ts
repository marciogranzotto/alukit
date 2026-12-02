import { describe, expect, it, vi } from "vitest";
import { lazy } from "./lazy.tsx";

// What `lazy` shows, and what the browser does with a failed import(), are in
// tests/e2e/lazy.spec.ts: these are the requests, with nothing on the page.

const Part = () => null;

describe("lazy (docs/ux/integration-decisions.md)", () => {
  it("asks for the chunk once, however often it is wanted", async () => {
    const load = vi.fn(async () => Part);
    const L = lazy(load);
    expect(load).not.toHaveBeenCalled();
    expect(L.loading.value).toBe(true);
    await Promise.all([L.preload(), L.preload()]);
    await L.preload();
    expect(load).toHaveBeenCalledTimes(1);
    expect(L.loading.value).toBe(false);
  });

  it("keeps quiet about a failed preload, and asks again when wanted", async () => {
    const load = vi.fn(async () => Part);
    load.mockRejectedValueOnce(new Error("the server stopped"));
    const L = lazy(load);
    // It does not reject, and nothing on the page failed: the part is still on its way.
    await expect(L.preload()).resolves.toBeUndefined();
    expect(L.loading.value).toBe(true);
    await L.preload();
    expect(load).toHaveBeenCalledTimes(2);
    expect(L.loading.value).toBe(false);
  });
});
