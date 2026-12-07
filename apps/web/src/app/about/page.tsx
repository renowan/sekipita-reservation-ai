import type { Metadata } from "next";
import { AuthGate } from "@/components/board/auth-gate";
import { AboutContent } from "@/components/about/about-content";
import { Providers } from "@/components/providers";

export const metadata: Metadata = {
  title: "技術スタック・設計 — SekiPita",
};

export default function AboutPage() {
  return (
    <Providers>
      <AuthGate>
        <AboutContent />
      </AuthGate>
    </Providers>
  );
}
