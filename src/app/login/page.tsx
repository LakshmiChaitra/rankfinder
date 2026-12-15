import { signIn } from './actions';

export default async function LoginPage({searchParams}: {searchParams: Promise<{error?: string}>}) {
  const {error} = await searchParams;
  return (
    <main className="mx-auto max-w-md px-6 py-20">
      <h1 className="text-3xl font-bold text-slate-900">Sign in to RankFinder</h1>
      <p className="mt-2 text-slate-600">Use your WebRocket AI account to access your rankings and API keys.</p>
      {error && <p className="mt-4 text-red-700" role="alert">{error === 'config'
        ? 'RankFinder sign-in is awaiting server configuration.'
        : 'Sign-in failed. Check your credentials and try again.'}</p>}
      <form action={signIn} className="mt-6 grid gap-5">
        <label className="grid gap-1 font-medium">Email
          <input className="rounded-xl border p-3" required type="email" name="email" autoComplete="username" />
        </label>
        <label className="grid gap-1 font-medium">Password
          <input className="rounded-xl border p-3" required type="password" name="password" autoComplete="current-password" />
        </label>
        <button className="rounded-xl bg-slate-900 p-3 font-semibold text-white">Sign in</button>
      </form>
    </main>
  );
}
