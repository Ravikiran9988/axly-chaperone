import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getHealthStatus, getReadinessStatus } from '../services/health';

export const LOGIN_HEALTH_QUERY_KEY = ['system-health', 'login'];
export const LOGIN_READINESS_QUERY_KEY = ['system-readiness', 'login'];
export const WAKEUP_RETRY_INTERVAL_MS = 5000;
export const WAKEUP_TIMEOUT_MS = 45000;
export const WAKEUP_ELAPSED_TICK_MS = 1000;

function isValidReadinessPayload(data) {
  return (
    Boolean(data) &&
    (data.status === 'ready' ||
      data.status === 'not_ready' ||
      data.database === 'connected' ||
      data.database === 'unavailable')
  );
}

export function useHealthQuery(options = {}) {
  return useQuery({
    queryKey: ['system-health'],
    queryFn: ({ signal }) => getHealthStatus({ signal }),
    refetchInterval: 30000,
    retry: 1,
    staleTime: 10000,
    ...options,
  });
}

export function useReadinessQuery(options = {}) {
  return useQuery({
    queryKey: ['system-readiness'],
    queryFn: ({ signal }) => getReadinessStatus({ signal }),
    refetchInterval: 30000,
    retry: 1,
    staleTime: 10000,
    ...options,
  });
}

export function useLoginGatewayWakeup() {
  const queryClient = useQueryClient();
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  const [isProbingState, setIsProbingState] = useState(false);

  const cycleStartRef = useRef(Date.now());
  const retryTimerRef = useRef(null);
  const elapsedTimerRef = useRef(null);
  const deadlineTimerRef = useRef(null);
  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const activeRunIdRef = useRef(0);
  const timedOutRef = useRef(false);

  const healthQuery = useHealthQuery({
    queryKey: LOGIN_HEALTH_QUERY_KEY,
    enabled: false,
    refetchInterval: false,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const readinessQuery = useReadinessQuery({
    queryKey: LOGIN_READINESS_QUERY_KEY,
    enabled: false,
    refetchInterval: false,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const healthOk = healthQuery.isSuccess && healthQuery.data?.status === 'ok';
  const readinessData = readinessQuery.isSuccess ? readinessQuery.data : null;
  const readinessReachable = isValidReadinessPayload(readinessData);

  const apiConnected = healthOk || readinessReachable;
  const dbReady = Boolean(readinessData) && readinessData.database === 'connected';
  const isProbing = isProbingState || healthQuery.isFetching || readinessQuery.isFetching;
  const isWaking = !apiConnected && !timedOut;

  const refetchHealthRef = useRef(healthQuery.refetch);
  const refetchReadinessRef = useRef(readinessQuery.refetch);
  refetchHealthRef.current = healthQuery.refetch;
  refetchReadinessRef.current = readinessQuery.refetch;

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const clearCycleTimers = useCallback(() => {
    clearRetryTimer();
    if (elapsedTimerRef.current !== null) {
      clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
    if (deadlineTimerRef.current !== null) {
      clearTimeout(deadlineTimerRef.current);
      deadlineTimerRef.current = null;
    }
  }, [clearRetryTimer]);

  const executeProbe = useCallback(
    async (runId) => {
      if (!mountedRef.current || runId !== activeRunIdRef.current || inFlightRef.current) {
        return;
      }

      clearRetryTimer();
      inFlightRef.current = true;
      setIsProbingState(true);

      try {
        const [healthResult, readyResult] = await Promise.allSettled([
          refetchHealthRef.current(),
          refetchReadinessRef.current(),
        ]);

        if (!mountedRef.current || runId !== activeRunIdRef.current) {
          return;
        }

        const healthValue = healthResult.status === 'fulfilled' ? healthResult.value : null;
        const readyValue = readyResult.status === 'fulfilled' ? readyResult.value : null;
        const isHealthOk = Boolean(healthValue?.isSuccess && healthValue.data?.status === 'ok');
        const isReadinessOk = Boolean(readyValue?.isSuccess && isValidReadinessPayload(readyValue.data));

        if (isHealthOk || isReadinessOk) {
          clearCycleTimers();
          return;
        }

        if (timedOutRef.current) {
          return;
        }

        const remainingMs = WAKEUP_TIMEOUT_MS - (Date.now() - cycleStartRef.current);
        if (remainingMs <= 0) {
          clearCycleTimers();
          timedOutRef.current = true;
          setElapsedSeconds(WAKEUP_TIMEOUT_MS / 1000);
          setTimedOut(true);
          return;
        }

        if (remainingMs > WAKEUP_RETRY_INTERVAL_MS) {
          retryTimerRef.current = setTimeout(() => {
            retryTimerRef.current = null;
            executeProbe(runId);
          }, WAKEUP_RETRY_INTERVAL_MS);
        }
      } finally {
        inFlightRef.current = false;
        if (mountedRef.current) {
          setIsProbingState(false);
        }
      }
    },
    [clearCycleTimers, clearRetryTimer]
  );

  const startWakeupCycle = useCallback(() => {
    clearCycleTimers();
    const runId = activeRunIdRef.current + 1;
    activeRunIdRef.current = runId;
    cycleStartRef.current = Date.now();
    timedOutRef.current = false;
    setElapsedSeconds(0);
    setTimedOut(false);

    elapsedTimerRef.current = setInterval(() => {
      if (!mountedRef.current || runId !== activeRunIdRef.current) return;
      const elapsed = Math.min(
        Math.floor((Date.now() - cycleStartRef.current) / 1000),
        WAKEUP_TIMEOUT_MS / 1000
      );
      setElapsedSeconds(elapsed);
    }, WAKEUP_ELAPSED_TICK_MS);

    deadlineTimerRef.current = setTimeout(() => {
      if (!mountedRef.current || runId !== activeRunIdRef.current) return;
      clearCycleTimers();
      timedOutRef.current = true;
      setElapsedSeconds(WAKEUP_TIMEOUT_MS / 1000);
      setTimedOut(true);
      queryClient.cancelQueries({ queryKey: LOGIN_HEALTH_QUERY_KEY });
      queryClient.cancelQueries({ queryKey: LOGIN_READINESS_QUERY_KEY });
    }, WAKEUP_TIMEOUT_MS);

    executeProbe(runId);
  }, [clearCycleTimers, executeProbe, queryClient]);

  // Trigger initial probe on mount and clean up timers + in-flight requests on unmount
  useEffect(() => {
    mountedRef.current = true;
    inFlightRef.current = false;
    startWakeupCycle();

    return () => {
      mountedRef.current = false;
      activeRunIdRef.current += 1;
      inFlightRef.current = false;
      clearCycleTimers();
      queryClient.cancelQueries({ queryKey: LOGIN_HEALTH_QUERY_KEY });
      queryClient.cancelQueries({ queryKey: LOGIN_READINESS_QUERY_KEY });
    };
  }, [clearCycleTimers, queryClient, startWakeupCycle]);

  const retryConnection = useCallback(() => {
    if (inFlightRef.current || healthQuery.isFetching || readinessQuery.isFetching) {
      return;
    }
    startWakeupCycle();
  }, [healthQuery.isFetching, readinessQuery.isFetching, startWakeupCycle]);

  const totalSeconds = WAKEUP_TIMEOUT_MS / 1000;
  const remainingSeconds = Math.max(0, totalSeconds - elapsedSeconds);

  return {
    healthQuery,
    readinessQuery,
    healthOk,
    readinessData,
    apiConnected,
    dbReady,
    isProbing,
    isWaking,
    timedOut,
    elapsedSeconds,
    remainingSeconds,
    retryConnection,
  };
}
