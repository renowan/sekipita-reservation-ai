import type { Metadata } from "next";
import { TokenPreview } from "./token-preview";

export const metadata: Metadata = { title: "デザイントークン | SekiPita" };

export default function TokensPage() {
  return (
    <main className="mx-auto w-full max-w-6xl space-y-2 p-8">
      <h1 className="text-2xl font-bold">デザイントークン</h1>
      <p className="mb-8 text-sm text-muted-foreground">
        SekiPita の UI トークンと主要コンポーネントの見本（開発用）
      </p>
      <TokenPreview />
    </main>
  );
}
