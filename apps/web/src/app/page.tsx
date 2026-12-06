import { AuthGate } from "@/components/board/auth-gate";
import { Board } from "@/components/board/board";
import { Providers } from "@/components/providers";

export default function Home() {
  return (
    <Providers>
      <AuthGate>
        <Board />
      </AuthGate>
    </Providers>
  );
}
