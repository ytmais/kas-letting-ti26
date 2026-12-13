import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AdminDashboardData } from '../../types/kas';
import { formatRupiah } from '../../utils/format';

interface AdminChartsProps {
  charts: AdminDashboardData['charts'];
}

const tooltipStyle = {
  backgroundColor: '#FFFFFF',
  borderColor: '#E2E8F0',
  borderWidth: '1px',
  borderRadius: '12px',
  boxShadow: '0 4px 16px rgba(15, 23, 42, 0.08)',
  fontSize: '12px',
};

export function AdminCharts({ charts }: AdminChartsProps) {
  const totalStatusCount = charts.paymentStatus.reduce((sum, item) => sum + item.value, 0);
  const hasTraffic = charts.trafficHourly.length > 0;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* 1. Grafik Trafik Kunjungan & Aktivitas Real-Time */}
      <div className="tech-card bg-white p-5 lg:col-span-5">
        <div className="mb-4 flex items-start justify-between gap-2">
          <div>
            <h3 className="font-heading text-sm font-bold text-[#0F172A]">
              Trafik Kunjungan &amp; Aktivitas (12 Jam)
            </h3>
            <p className="text-xs text-[#64748B]">Update otomatis setiap aktivitas user masuk</p>
          </div>
          <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#10B981]">
            LIVE
          </span>
        </div>
        {!hasTraffic ? (
          <div className="flex h-60 flex-col items-center justify-center rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 text-center">
            <p className="text-xs font-bold text-[#475569]">Mode Serverless Google Sheets</p>
            <p className="mt-1 text-[11px] text-[#94A3B8]">
              Grafik trafik kunjungan per jam aktif saat dijalankan bersama backend Express lokal.
            </p>
          </div>
        ) : (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={charts.trafficHourly}
                margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="kunjunganFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="interaksiFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#06B6D4" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="time"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  type="monotone"
                  dataKey="kunjungan"
                  name="Kunjungan Halaman"
                  stroke="#2563EB"
                  strokeWidth={2.2}
                  fillOpacity={1}
                  fill="url(#kunjunganFill)"
                />
                <Area
                  type="monotone"
                  dataKey="interaksi"
                  name="Unduh QRIS / Bayar"
                  stroke="#06B6D4"
                  strokeWidth={2.2}
                  fillOpacity={1}
                  fill="url(#interaksiFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* 2. Grafik Arus Kas Masuk vs Keluar */}
      <div className="tech-card bg-white p-5 lg:col-span-4">
        <div className="mb-4 flex items-start justify-between gap-2">
          <div>
            <h3 className="font-heading text-sm font-bold text-[#0F172A]">
              Arus Kas Masuk vs Keluar (7 Hari)
            </h3>
            <p className="text-xs text-[#64748B]">
              Perbandingan pemasukan terverifikasi &amp; pengeluaran
            </p>
          </div>
          <span className="rounded-full bg-[#EFF6FF] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#2563EB]">
            7D
          </span>
        </div>
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={charts.cashFlowDaily} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={false}
                tickLine={false}
                width={42}
              />
              <Tooltip
                formatter={(value: number) => formatRupiah(value)}
                contentStyle={tooltipStyle}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="masuk" name="Kas Masuk" fill="#10B981" radius={[6, 6, 0, 0]} />
              <Bar dataKey="keluar" name="Pengeluaran" fill="#F43F5E" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 3. Grafik Status Pembayaran (Donut Chart) */}
      <div className="tech-card bg-white p-5 lg:col-span-3">
        <div className="mb-4">
          <h3 className="font-heading text-sm font-bold text-[#0F172A]">Status Pembayaran</h3>
          <p className="text-xs text-[#64748B]">Proporsi verifikasi setoran masuk</p>
        </div>
        {totalStatusCount === 0 ? (
          <div className="flex h-60 flex-col items-center justify-center rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 text-center">
            <p className="text-xs font-bold text-[#475569]">Belum ada pembayaran masuk</p>
            <p className="mt-1 text-[11px] text-[#94A3B8]">
              Grafik akan tampil otomatis setelah ada setoran pertama.
            </p>
          </div>
        ) : (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={charts.paymentStatus.filter((s) => s.value > 0)}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="45%"
                  innerRadius={48}
                  outerRadius={72}
                  paddingAngle={3}
                  stroke="#FFFFFF"
                  strokeWidth={2}
                >
                  {charts.paymentStatus
                    .filter((s) => s.value > 0)
                    .map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                </Pie>
                <Tooltip
                  formatter={(value: number, name: string) => [
                    `${value} transaksi (${Math.round((value / totalStatusCount) * 100)}%)`,
                    name,
                  ]}
                  contentStyle={tooltipStyle}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
