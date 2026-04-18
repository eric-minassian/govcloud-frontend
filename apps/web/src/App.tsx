export function App() {
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-8">
      <div className="max-w-xl space-y-4 text-center">
        <h1 className="text-3xl font-semibold">GovCloud Frontend</h1>
        <p className="text-slate-400">
          React SPA served by nginx on ECS Fargate behind an internal ALB.
        </p>
      </div>
    </main>
  );
}
