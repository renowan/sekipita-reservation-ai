"use client";

import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { ApiError } from "@/lib/api/client";
import { queryKeys } from "@/lib/api/queries";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => {
    const qc: QueryClient = new QueryClient({
      defaultOptions: {
        queries: {
          staleTime: 30_000,
          retry: (count, e) => !(e instanceof ApiError && e.status < 500) && count < 2,
        },
      },
      // セッション切れ（401）はどのクエリで起きてもログイン画面に戻す
      queryCache: new QueryCache({
        onError: (e) => {
          if (e instanceof ApiError && e.status === 401) qc.setQueryData(queryKeys.auth, false);
        },
      }),
    });
    return qc;
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
