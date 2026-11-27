import React, { useEffect, useMemo, useState } from "react";
import AdminLayout from "@/components/AdminLayout";
import OrderStatusBadge from "@/components/OrderStatusBadge";
import { base44 } from "@/api/base44Client";
import S from "@/lib/supabaseEntities";
import { formatRupiah, shortAddress } from "@/lib/geo";
import { Loader2, ListOrdered, Search, Calendar, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useNavigate } from "react-router-dom";
import { useToast } from "@/components/ui/use-toast";
import { makassarDateKey } from "@/lib/dateKey";
import { listAdminUsers } from "@/lib/adminUsers";

const STATUS_FILTERS = [
{ key: "all", label: "Semua" },
{ key: "pending_match", label: "Mencari Driver" },
{ key: "driver_assigned", label: "Driver Ditemukan" },
{ key: "on_the_way", label: "Dalam Perjalanan" },
{ key: "completed", label: "Selesai" },
{ key: "cancelled", label: "Dibatalkan" }];


export default function AdminOrders() {
  const [orders, setOrders] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [completingId, setCompletingId] = useState(null);
  const navigate = useNavigate();
  const { toast } = useToast();

  async function load() {
    const [o, u] = await Promise.allSettled([
      S.Order.list("-created_date", 200),
      listAdminUsers(),
    ]);
    if (o.status === "fulfilled") setOrders(o.value);
    else toast({ title: "Gagal memuat pesanan", description: String(o.reason?.message || o.reason), variant: "destructive" });
    if (u.status === "fulfilled") setUsers(u.value);
    else toast({ title: "Gagal memuat daftar pengguna", description: String(u.reason?.message || u.reason), variant: "destructive" });
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  const COMPLETABLE = ["driver_assigned", "at_store", "awaiting_payment", "paid", "on_the_way"];

  async function handleComplete(e, orderId) {
    e.stopPropagation();
    setCompletingId(orderId);
    try {
      const res = await base44.functions.invoke("completeOrderPayment", { orderId });
      if (!res?.data?.success) throw new Error(res?.data?.error || "Gagal menyelesaikan pesanan");
      toast({ title: "Pesanan diselesaikan", description: "Driver kini bisa mengambil pesanan berikutnya." });
      await load();
    } catch (err) {
      toast({ title: "Gagal menyelesaikan pesanan", description: String(err.message || err), variant: "destructive" });
    } finally {
      setCompletingId(null);
    }
  }

  const userMap = useMemo(() => {
    const m = {};
    users.forEach((u) => {m[u.id] = u;});
    return m;
  }, [users]);

  const orderDay = useMemo(() => {
    const m = {};
    for (const o of orders) m[o.id] = makassarDateKey(new Date(o.created_date));
    return m;
  }, [orders]);

  const filtered = useMemo(() => {
    return orders.
    filter((o) => status === "all" ? true : o.status === status).
    filter((o) => (dateFrom ? orderDay[o.id] >= dateFrom : true)).
    filter((o) => (dateTo ? orderDay[o.id] <= dateTo : true)).
    filter((o) => {
      if (!search) return true;
      const q = search.toLowerCase();
      const driver = userMap[o.driver_id];
      return (
        (o.store_name || "").toLowerCase().includes(q) ||
        (o.destination_address || "").toLowerCase().includes(q) ||
        (o.id || "").toLowerCase().includes(q) ||
        (driver?.full_name || "").toLowerCase().includes(q) ||
        (driver?.email || "").toLowerCase().includes(q));

    });
  }, [orders, status, search, dateFrom, dateTo, orderDay, userMap]);

  const typeLabel = (t) => t === "food" ? "Makanan" : t === "goods" ? "Barang" : "Orang";
  const methodLabel = (m) => (m || "cash").toUpperCase();
  const timeLabel = (o) =>
    new Date(o.created_date).toLocaleTimeString("id-ID", {
      hour: "2-digit", minute: "2-digit", timeZone: "Asia/Makassar"
    });
  const dateLabel = (o) =>
    new Date(o.created_date).toLocaleDateString("id-ID", {
      day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Makassar"
    });

  return (
    <AdminLayout>
      <h1 className="mb-1 font-medium [font-family:'Poppins',_sans-serif] text-lg">Pesanan</h1>
      <p className="text-muted-foreground text-sm mb-6">Pantau semua pesanan di platform.</p>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="flex bg-card border border-border rounded-xl p-1 overflow-x-auto">
          {STATUS_FILTERS.map((s) =>
          <button
            key={s.key}
            onClick={() => setStatus(s.key)}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors",
              status === s.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
            )}>
            
              {s.label}
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-input bg-card px-3 py-2">
          <Calendar className="w-4 h-4 text-muted-foreground shrink-0" />
          <input
            type="date"
            value={dateFrom}
            max={dateTo || undefined}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="Dari tanggal"
            className="bg-transparent text-sm outline-none w-[125px]"
          />
          <span className="text-xs text-muted-foreground">s/d</span>
          <input
            type="date"
            value={dateTo}
            min={dateFrom || undefined}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="Sampai tanggal"
            className="bg-transparent text-sm outline-none w-[125px]"
          />
          {(dateFrom || dateTo) && (
            <button
              onClick={() => { setDateFrom(""); setDateTo(""); }}
              className="text-xs font-semibold text-muted-foreground hover:text-foreground whitespace-nowrap"
            >
              Reset
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-input bg-card px-3 py-2 flex-1 min-w-[180px]">
          <Search className="w-4 h-4 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari toko, tujuan, ID, nama driver..."
            className="flex-1 bg-transparent text-sm outline-none" />
          
        </div>
      </div>

      {loading ?
      <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div> :
      filtered.length === 0 ?
      <div className="text-center py-16 bg-card rounded-2xl border border-dashed border-border">
          <ListOrdered className="w-10 h-10 text-muted-foreground mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">Tidak ada pesanan ditemukan.</p>
        </div> :

      <div className="space-y-3">
          {filtered.map((o) => {
          const buyer = userMap[o.created_by_id];
          const driver = userMap[o.driver_id];
          return (
            <div
              key={o.id}
              onClick={() => navigate(`/pesanan/${o.id}`)}
              className="bg-card rounded-2xl border border-border p-4 cursor-pointer hover:border-primary/40 transition-colors">
                <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-primary selectable">#{String(o.id).slice(-6)}</span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-secondary text-secondary-foreground">{typeLabel(o.type)}</span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary font-medium">{o.mode || "hemat"}</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">Dibuat {dateLabel(o)} • {timeLabel(o)}</p>
                    <p className="font-semibold truncate mt-0.5">{o.store_name || "Pesanan"}</p>
                     <p className="text-sm text-muted-foreground truncate mt-0.5">→ {shortAddress(o.destination_address)}</p>
                  </div>
                  <OrderStatusBadge status={o.status} />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs mt-3 pt-3 border-t border-border">
                  <div>
                    <p className="text-muted-foreground">Pemesan</p>
                    <p className="font-medium truncate">{buyer?.full_name || buyer?.email || "-"}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Driver</p>
                    <p className="font-medium truncate">{driver?.full_name || driver?.email || "-"}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Pembayaran</p>
                    <p className="font-medium">{methodLabel(o.payment_method)}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Total</p>
                    <p className="font-semibold text-primary">{formatRupiah(o.total_amount || o.delivery_fee || 0)}</p>
                  </div>
                </div>
                {COMPLETABLE.includes(o.status) && (
                  <div className="flex justify-end mt-3">
                    <button
                      onClick={(e) => handleComplete(e, o.id)}
                      disabled={completingId === o.id}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline disabled:opacity-50"
                    >
                      {completingId === o.id
                        ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        : <CheckCircle2 className="w-3.5 h-3.5" />}
                      Selesaikan
                    </button>
                  </div>
                )}
              </div>);

        })}
        </div>
      }
    </AdminLayout>);

}