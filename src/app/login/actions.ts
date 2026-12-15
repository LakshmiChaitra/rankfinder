'use server';

import { sessionClient } from '@/lib/session';
import { redirect } from 'next/navigation';

export async function signIn(form: FormData) {
  const client = await sessionClient();
  if (!client) redirect('/login?error=config');
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  if (!email || email.length > 320 || !password || password.length > 1024) redirect('/login?error=credentials');
  const {error} = await client.auth.signInWithPassword({email, password});
  if (error) redirect('/login?error=credentials');
  redirect('/');
}

export async function signOut() {
  const client = await sessionClient();
  if (client) await client.auth.signOut({scope: 'local'});
  redirect('/login');
}
