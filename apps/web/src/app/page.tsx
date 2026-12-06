import { ConnectivityCheck } from "@/components/connectivity-check";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-3xl p-8">
      <h1 className="text-2xl font-bold">SekiPita</h1>
      <p className="mb-6 text-sm text-zinc-500">疎通確認（Next.js → Hono/Workers → Neon）</p>
      <ConnectivityCheck />
    </main>
  );
}
