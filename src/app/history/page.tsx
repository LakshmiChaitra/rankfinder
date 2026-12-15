import { pageSession } from '@/lib/session';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export default async function HistoryPage() {
  const {client, user} = await pageSession();
  const {data: scans, error} = await client
    .from('scans')
    .select('id, website, country, device, location, provider, scan_date').eq('user_id', user.id).limit(200)
    .order('scan_date', { ascending: false });

  if (error) {
    return (
      <div className="p-8">
        <h1 className="text-3xl font-bold">
          Error loading scans
        </h1>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-7xl mx-auto">
      <Link href="/" className="text-sky-700 underline">Rank Tracker</Link>
      <h1 className="text-3xl font-bold mb-6">
        Scan History
      </h1>

      {!scans?.length && <p className="text-slate-600">No ranking searches yet.</p>}
      <div className="overflow-x-auto rounded-xl border border-gray-200 shadow-sm">
        <table className="min-w-full border-collapse">
          <thead className="bg-black text-white">
            <tr>
              <th className="border px-6 py-4 text-left font-semibold">
                Website
              </th>

              <th className="border px-6 py-4 text-left font-semibold">
                Country
              </th>

              <th className="border px-6 py-4 text-left font-semibold">
                Device
              </th>

              <th className="border px-6 py-4 text-left font-semibold">
                Date
              </th>
            </tr>
          </thead>

          <tbody className="bg-white">
            {scans?.map((scan) => (
              <tr
                key={scan.id}
                className="hover:bg-gray-50"
              >
                <td className="border px-6 py-4">
                  <Link
                    href={`/history/${scan.id}`}
                    className="text-blue-600 hover:underline font-medium"
                  >
                    {scan.website}
                  </Link>
                </td>

                <td className="border px-6 py-4">
                  {scan.country}{scan.location ? ` · ${scan.location}` : ''}
                </td>

                <td className="border px-6 py-4">
                  {scan.device} · {scan.provider ?? '—'}
                </td>

                <td className="border px-6 py-4">
                  {new Date(
                    scan.scan_date
                  ).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}