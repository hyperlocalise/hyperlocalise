// @vitest-environment happy-dom

/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const useCustomerMock = vi.hoisted(() => vi.fn());

const appShellStoreMock = vi.hoisted(() => vi.fn());

vi.mock("autumn-js/react", () => ({
  useCustomer: useCustomerMock,
}));
vi.mock("@/components/app-shell/store/app-shell-store-context", () => ({
  useOptionalAppShellStore: appShellStoreMock,
}));

import { useAiFeaturesAccess } from "./use-ai-features-access";

describe("useAiFeaturesAccess", () => {
  afterEach(() => {
    useCustomerMock.mockReset();
    appShellStoreMock.mockReset();
  });

  it("is switched off by the workspace, then by the project, whatever the plan", () => {
    useCustomerMock.mockReturnValue({
      isLoading: false,
      error: null,
      data: { id: "cus_1" },
      check: () => ({ allowed: true }),
    });
    const { result, rerender } = renderHook(() => useAiFeaturesAccess("team"));
    expect(result.current).toEqual({ status: "switched_off", disabledBy: "team" });

    appShellStoreMock.mockReturnValue({
      workspaceFeatureFlags: { aiFeatures: true, aiDisabled: true },
    });
    rerender();
    expect(result.current).toEqual({ status: "switched_off", disabledBy: "workspace" });
  });

  it("is loading while the Autumn customer is loading", () => {
    useCustomerMock.mockReturnValue({
      isLoading: true,
      error: null,
      data: null,
      check: vi.fn(),
    });

    const { result } = renderHook(() => useAiFeaturesAccess());

    expect(result.current.status).toBe("loading");
  });

  it("is allowed when Autumn reports the feature is enabled", () => {
    useCustomerMock.mockReturnValue({
      isLoading: false,
      error: null,
      data: { id: "cus_1" },
      check: () => ({ allowed: true }),
    });

    const { result } = renderHook(() => useAiFeaturesAccess());

    expect(result.current.status).toBe("allowed");
  });

  it("is denied when Autumn reports the feature is disabled", () => {
    useCustomerMock.mockReturnValue({
      isLoading: false,
      error: null,
      data: { id: "cus_1" },
      check: () => ({ allowed: false }),
    });

    const { result } = renderHook(() => useAiFeaturesAccess());

    expect(result.current.status).toBe("denied");
  });

  it("is denied when customer data is missing", () => {
    useCustomerMock.mockReturnValue({
      isLoading: false,
      error: null,
      data: null,
      check: vi.fn(),
    });

    const { result } = renderHook(() => useAiFeaturesAccess());

    expect(result.current.status).toBe("denied");
  });

  it.each([
    { aiFeatures: true, status: "allowed" },
    { aiFeatures: false, status: "denied" },
  ])(
    "is $status when billing is refused and the server says $aiFeatures",
    ({ aiFeatures, status }) => {
      useCustomerMock.mockReturnValue({
        isLoading: false,
        error: new Error("billing_read_forbidden"),
        data: null,
        check: vi.fn(),
      });
      appShellStoreMock.mockReturnValue({ workspaceFeatureFlags: { aiFeatures } });

      const { result } = renderHook(() => useAiFeaturesAccess());

      expect(result.current.status).toBe(status);
    },
  );

  it("follows Autumn, not the server's earlier answer, for people who can read billing", () => {
    useCustomerMock.mockReturnValue({
      isLoading: false,
      error: null,
      data: { id: "cus_1" },
      check: () => ({ allowed: false }),
    });
    appShellStoreMock.mockReturnValue({ workspaceFeatureFlags: { aiFeatures: true } });

    const { result } = renderHook(() => useAiFeaturesAccess());

    expect(result.current.status).toBe("denied");
  });
});
