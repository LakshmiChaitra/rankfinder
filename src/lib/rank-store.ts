import 'server-only';
import { adminClient } from './supabase';
import { decryptKey, encryptKey } from './key-encryption';
import type { Provider, RankResult } from '../types';
import type { RankRequest } from './rank-input';

export async function listKeys(userId: string) {
  const {data, error} = await adminClient().from('rankfinder_provider_keys')
    .select('provider,updated_at').eq('user_id', userId).order('provider');
  if (error) throw new Error('Could not load API keys.');
  return data.map((row) => ({provider: row.provider, updatedAt: row.updated_at, masked: '••••••••'}));
}

export async function loadKey(userId: string, provider: Provider) {
  const {data, error} = await adminClient().from('rankfinder_provider_keys').select('ciphertext')
    .eq('user_id', userId).eq('provider', provider).maybeSingle();
  if (error) throw new Error('Could not retrieve the provider key.');
  return data ? decryptKey(userId, provider, data.ciphertext) : null;
}

export async function saveKey(userId: string, provider: Provider, key: string) {
  const {error} = await adminClient().from('rankfinder_provider_keys').upsert({
    user_id: userId, provider, ciphertext: encryptKey(userId, provider, key), updated_at: new Date().toISOString(),
  }, {onConflict: 'user_id,provider'});
  if (error) throw new Error('Could not save the provider key.');
}

export async function deleteKey(userId: string, provider: Provider) {
  const {error} = await adminClient().from('rankfinder_provider_keys').delete().eq('user_id', userId).eq('provider', provider);
  if (error) throw new Error('Could not delete the provider key.');
}

export async function claim(userId: string, id: string, purpose: 'scan' | 'key-test') {
  const {data, error} = await adminClient().rpc('rankfinder_claim', {p_user: userId, p_request: id, p_purpose: purpose});
  if (error) throw new Error('Could not start the request.');
  return data === true;
}

export async function release(userId: string, id: string, purpose: 'scan' | 'key-test') {
  await adminClient().rpc('rankfinder_release', {p_user: userId, p_request: id, p_purpose: purpose});
}

export async function recordScan(userId: string, request: RankRequest, results: RankResult[]) {
  const website = request.match === 'domain' ? request.target.hostname.replace(/^www\./i, '').replace(/\.$/, '')
    : request.target.toString();
  const {data, error} = await adminClient().rpc('rankfinder_save_scan', {
    p_user: userId, p_request: request.requestId, p_website: website, p_target: request.target.toString(),
    p_country: request.country, p_location: request.location, p_device: request.device,
    p_provider: request.provider, p_match: request.match, p_results: results,
  });
  if (error) throw new Error('The rankings could not be saved to History.');
  return String(data);
}
