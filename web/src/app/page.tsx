export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-8 text-center">
      <p className="text-4xl font-bold tracking-tight" aria-hidden="true">
        व्यूह
      </p>
      <h1 className="mt-2 text-3xl font-semibold">Vyuha</h1>
      <p className="mt-3 max-w-md text-sm opacity-75">
        Phase 0 scaffold ready. Chess engine (Rust + WASM), Elo bot ladder, and
        reasoning trace UI arrive in upcoming phases.
      </p>
    </main>
  );
}
