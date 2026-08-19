import { Button } from "@pencipta/ui";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { EntryAlert, EntryLayout } from "@/components/EntryLayout";
import { signIn, useSession } from "@/lib/auth-client";

export default function Auth() {
  const { data: session } = useSession();
  const [, navigate] = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (session?.user) navigate("/");
  }, [session?.user, navigate]);

  async function handleGoogleSignIn() {
    setError(null);
    setLoading(true);
    const result = await signIn.social({
      provider: "google",
      callbackURL: "/",
    });
    if (result.error) {
      setError(result.error.message ?? "Gagal memulai masuk dengan Google.");
      setLoading(false);
    }
  }

  return (
    <EntryLayout
      eyebrow="Pencipta Community"
      title="Masuk ke Pencipta."
      description="Lanjutkan dengan akun Google kamu."
    >
      {error && <EntryAlert>{error}</EntryAlert>}
      <Button
        type="button"
        disabled={loading}
        onClick={() => void handleGoogleSignIn()}
        className="w-full bg-ink text-bg hover:bg-ink/90"
        size="lg"
      >
        {loading ? "Mengalihkan ke Google…" : "Lanjut dengan Google"}
      </Button>
    </EntryLayout>
  );
}
