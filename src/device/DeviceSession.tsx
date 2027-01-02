import { type ComponentChildren, createContext } from "preact";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { DeviceFailure } from "./errors";
import type { DeviceController, DeviceTransport } from "./types";

type DeviceOperationName =
  | "time sync"
  | "image upload"
  | "key remapping"
  | "lighting"
  | "lighting sleep"
  | "custom RGB"
  | "colour read";
type ActiveOperation = {
  id: number;
  generation: number;
  name: DeviceOperationName;
  background: boolean;
  settled: Promise<void>;
};

type RunOperationOptions = {
  /**
   * Hold the device lock without publishing `activeOperation`. Used by
   * high-frequency streams (live per-key RGB) so each ~100 ms transfer
   * doesn't re-render every consumer of the session.
   */
  background?: boolean;
};

type DeviceSessionValue = {
  controller: DeviceController;
  connected: boolean;
  lastResponseAt: Date | null;
  activeOperation: DeviceOperationName | null;
  /** Why the last connection attempt or disconnect failed. */
  connectionError: unknown;
  /** Never rejects: a failure is reported in `connectionError`. */
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  runOperation<T>(
    name: DeviceOperationName,
    work: (transport: DeviceTransport) => Promise<T>,
    options?: RunOperationOptions,
  ): Promise<T>;
};

/** `lastResponseAt` is informational; don't refresh it more often than this. */
const RESPONSE_TIMESTAMP_INTERVAL_MS = 1000;

/** Operations that leave the keyboard half-written if the page closes mid-way. */
const UNLOAD_GUARDED_OPERATIONS: ReadonlySet<DeviceOperationName> = new Set([
  "colour read",
  "image upload",
  "key remapping",
  "lighting",
  "lighting sleep",
  "time sync",
]);

const DeviceSessionContext = createContext<DeviceSessionValue | null>(null);

export function DeviceSessionProvider({
  controller,
  children,
}: {
  controller: DeviceController;
  children: ComponentChildren;
}) {
  const [connected, setConnected] = useState(controller.isConnected());
  const [lastResponseAt, setLastResponseAt] = useState<Date | null>(null);
  const [activeOperation, setActiveOperation] = useState<DeviceOperationName | null>(null);
  const activeRef = useRef<ActiveOperation | null>(null);
  const nextOperationId = useRef(0);
  const generation = useRef(0);
  const [connectionError, setConnectionError] = useState<unknown>(null);
  const disconnectedByUser = useRef(false);

  const clearForDisconnect = useCallback(() => {
    generation.current += 1;
    activeRef.current = null;
    setActiveOperation(null);
    setConnected(false);
    setLastResponseAt(null);
  }, []);

  useEffect(() => controller.onDisconnect(clearForDisconnect), [controller, clearForDisconnect]);

  useEffect(() => {
    if (!activeOperation || !UNLOAD_GUARDED_OPERATIONS.has(activeOperation)) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Legacy browsers require returnValue to be set to show the prompt.
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [activeOperation]);

  // Reconnect a known keyboard after a page load, replug or dropped connection.
  useEffect(() => {
    let mounted = true;
    const reconnect = async () => {
      if (disconnectedByUser.current) return;
      try {
        const reconnected = await controller.reconnect();
        if (!mounted || !reconnected) return;
        setConnectionError(null);
        setConnected(controller.isConnected());
      } catch (error) {
        if (mounted) setConnectionError(error);
      }
    };
    const unsubscribe = controller.onAvailable(() => void reconnect());
    void reconnect();
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [controller]);

  const connect = useCallback(async () => {
    disconnectedByUser.current = false;
    setConnectionError(null);
    try {
      await controller.connect();
    } catch (error) {
      // An automatic reconnect may have succeeded while the picker was open.
      if (!controller.isConnected()) setConnectionError(error);
    }
    setConnected(controller.isConnected());
  }, [controller]);

  const disconnect = useCallback(async () => {
    disconnectedByUser.current = true;
    setConnectionError(null);
    try {
      await controller.disconnect();
    } catch (error) {
      setConnectionError(error);
    }
    clearForDisconnect();
  }, [controller, clearForDisconnect]);

  const runOperation = useCallback(
    async <T,>(
      name: DeviceOperationName,
      work: (transport: DeviceTransport) => Promise<T>,
      { background = false }: RunOperationOptions = {},
    ): Promise<T> => {
      if (!controller.isConnected()) {
        throw new DeviceFailure({ kind: "device-disconnected" });
      }
      // A background stream's transfer is short and its loop stops as soon as
      // the user leaves it, so let a foreground action wait for it to finish
      // instead of failing with "operation in progress".
      while (!background && activeRef.current?.background) {
        await activeRef.current.settled;
      }
      if (activeRef.current) {
        throw new DeviceFailure({
          kind: "operation-in-progress",
          operation: activeRef.current.name,
        });
      }

      let settle: () => void = () => {};
      const token: ActiveOperation = {
        id: ++nextOperationId.current,
        generation: generation.current,
        name,
        background,
        settled: new Promise<void>((resolve) => {
          settle = resolve;
        }),
      };
      activeRef.current = token;
      if (!background) setActiveOperation(name);
      const assertActive = () => {
        if (
          token.generation !== generation.current ||
          activeRef.current?.id !== token.id ||
          !controller.isConnected()
        ) {
          throw new DeviceFailure({ kind: "device-disconnected" });
        }
      };
      // Every call re-checks that this operation still owns a live device,
      // so work from a superseded or disconnected session fails fast.
      const guarded =
        <A extends unknown[], R>(call: (...args: A) => R) =>
        (...args: A): R => {
          assertActive();
          return call(...args);
        };
      const operationController: DeviceTransport = {
        sendFeatureReport: guarded((packet) => controller.sendFeatureReport(packet)),
        sendReport: guarded((chunk) => controller.sendReport(chunk)),
        receiveFeatureReport: guarded(() => controller.receiveFeatureReport()),
        waitForDataInputReport: guarded((ms) => controller.waitForDataInputReport(ms)),
        clearPendingDataInputReports: guarded(() => controller.clearPendingDataInputReports()),
      };

      try {
        if (!controller.isConnected()) {
          throw new DeviceFailure({ kind: "device-disconnected" });
        }
        const result = await work(operationController);
        assertActive();
        setLastResponseAt((previous) => {
          const now = new Date();
          return previous && now.getTime() - previous.getTime() < RESPONSE_TIMESTAMP_INTERVAL_MS
            ? previous
            : now;
        });
        return result;
      } finally {
        if (
          activeRef.current?.id === token.id &&
          activeRef.current.generation === token.generation
        ) {
          activeRef.current = null;
          if (!background) setActiveOperation(null);
        }
        settle();
      }
    },
    [controller],
  );

  const value = useMemo<DeviceSessionValue>(
    () => ({
      controller,
      connected,
      lastResponseAt,
      activeOperation,
      connectionError,
      connect,
      disconnect,
      runOperation,
    }),
    [
      controller,
      connected,
      lastResponseAt,
      activeOperation,
      connectionError,
      connect,
      disconnect,
      runOperation,
    ],
  );

  return <DeviceSessionContext.Provider value={value}>{children}</DeviceSessionContext.Provider>;
}

export function useDeviceSession(): DeviceSessionValue {
  const session = useContext(DeviceSessionContext);
  if (!session) throw new Error("useDeviceSession must be used within DeviceSessionProvider");
  return session;
}
