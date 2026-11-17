import { useState, useEffect } from "react";

const EMPTY = { key: null, data: null, error: null, errorCode: null };

export default function useFetch(url) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(EMPTY);

  const key = `${attempt}:${url}`;

  useEffect(() => {
    const controller = new AbortController();

    fetch(url, { signal: controller.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          const err = new Error(body?.error?.message ?? "Something went wrong.");
          err.code = body?.error?.code ?? null;
          throw err;
        }
        return body;
      })
      .then((body) => setResult({ key, data: body, error: null, errorCode: null }))
      .catch((err) => {
        if (err.name !== "AbortError") {
          setResult({ key, data: null, error: err.message, errorCode: err.code ?? null });
        }
      });

    return () => controller.abort();
  }, [url, key]);


  const loading = result.key !== key;
  const current = loading ? EMPTY : result;

  return {
    data: current.data,
    loading,
    error: current.error,
    errorCode: current.errorCode,
    retry: () => setAttempt((a) => a + 1),
  };
}