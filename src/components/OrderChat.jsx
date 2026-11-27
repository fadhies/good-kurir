import React, { useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/AuthContext";
import S from "@/lib/supabaseEntities";
import { subscribeOrder } from "@/lib/realtime";
import { base44 } from "@/api/base44Client";
import { Loader2, Send, Clock, ImagePlus, Camera } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import { compressImage } from "@/lib/compressImage";
import ChatImage from "@/components/chat/ChatImage";
import { IMG_PREFIX, isImageMessage, imageUriOf } from "@/lib/chatImage";

export default function OrderChat({ order }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [messages, setMessages] = useState(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pending, setPending] = useState(null); // optimistic message
  const scrollRef = useRef(null);
  const cameraRef = useRef(null);
  const galleryRef = useRef(null);

  async function load() {
    try {
      const list = await S.ChatMessage.filter({ order_id: order.id }, "created_date", 200);
      setMessages(list);
    } catch {
      setMessages([]);
    }
  }

  useEffect(() => {
    load();
    const unsubP = subscribeOrder(order.id, () => load());
    // Jaring pengaman bila sinyal realtime belum aktif di database
    const poll = setInterval(load, 30000);
    return () => {
      clearInterval(poll);
      Promise.resolve(unsubP).then((u) => u && u());
    };
  }, [order.id]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, pending]);

  async function send() {
    const t = text.trim();
    if (!t) return;
    setText("");
    const senderRole = order.created_by_id === user?.id ? "user" : (order.driver_id === user?.id ? "driver" : "admin");
    const optimistic = {
      id: `opt_${Date.now()}`,
      sender_id: user.id,
      sender_name: user.full_name || user.email,
      sender_role: senderRole,
      text: t,
      created_date: new Date().toISOString(),
      _pending: true,
    };
    setPending(optimistic);
    setSending(true);
    try {
      const participants = [order.created_by_id, order.driver_id].filter(Boolean);
      await S.ChatMessage.create({
        order_id: order.id,
        sender_id: user.id,
        sender_name: user.full_name || user.email,
        sender_role: senderRole,
        text: t,
        participants,
      });
      // Kirim push ke tray HP + notifikasi lonceng penerima (best-effort).
      base44.functions
        .invoke("notifyChatMessage", { orderId: order.id, text: t })
        .catch(() => {});
      await load();
      setPending(null);
    } catch (e) {
      setPending(null);
      setText(t);
      toast({ title: "Gagal mengirim", description: e.message, variant: "destructive" });
    } finally {
      setSending(false);
    }
  }

  async function sendImage(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    const senderRole = order.created_by_id === user?.id ? "user" : (order.driver_id === user?.id ? "driver" : "admin");
    const participants = [order.created_by_id, order.driver_id].filter(Boolean);
    try {
      const compressed = await compressImage(file);
      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file: compressed });
      await S.ChatMessage.create({
        order_id: order.id,
        sender_id: user.id,
        sender_name: user.full_name || user.email,
        sender_role: senderRole,
        text: `${IMG_PREFIX}${file_uri}`,
        participants,
      });
      base44.functions
        .invoke("notifyChatMessage", { orderId: order.id, text: "📷 Foto" })
        .catch(() => {});
      await load();
    } catch (err) {
      toast({ title: "Gagal mengirim foto", description: err.message, variant: "destructive" });
    } finally {
      setUploading(false);
    }
  }

  // Hanya tampilkan jika driver sudah ditetapkan dan bukan dibatalkan
  if (!order.driver_id || order.status === "cancelled" || order.status === "pending_match") return null;

  const meIsDriver = order.driver_id === user?.id;
  const confirmed = messages || [];
  const showPending = pending && !confirmed.some((m) => m.sender_id === pending.sender_id && m.text === pending.text);
  const display = showPending ? [...confirmed, pending] : confirmed;

  return (
    <div className="bg-card rounded-2xl border border-border p-4">
      <h3 className="font-bold mb-3 flex items-center gap-2">
        <Send className="w-4 h-4 text-primary" /> Chat {meIsDriver ? `dengan ${order.customer_name || "Pemesan"}` : "dengan Driver"}
      </h3>

      <div ref={scrollRef} className="h-25 overflow-y-auto space-y-2 mb-3 pr-1 scrollbar-hide">
        {messages === null ? (
          <div className="flex justify-center py-8">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : display.length === 0 ? (
          <p className="text-center text-xs text-muted-foreground py-8">
            Belum ada pesan. Sapa {meIsDriver ? "pemesan" : "driver"} Anda 👋
          </p>
        ) : (
          display.map((m) => {
            const mine = m.sender_id === user?.id;
            return (
              <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[78%] px-3 py-2 rounded-2xl text-sm ${
                  mine ? "bg-primary text-primary-foreground rounded-br-sm" : "bg-secondary text-secondary-foreground rounded-bl-sm"
                } ${m._pending ? "opacity-60" : ""}`}>
                  {!mine && (
                    <p className="text-[10px] font-semibold opacity-70 mb-0.5">
                      {m.sender_role === "driver" ? "Driver" : m.sender_role === "admin" ? "Admin" : "Pemesan"}
                    </p>
                  )}
                  {isImageMessage(m.text) ? (
                    <ChatImage fileUri={imageUriOf(m.text)} />
                  ) : (
                    <p className="whitespace-pre-wrap break-words selectable">{m.text}</p>
                  )}
                  {m._pending ? (
                    <p className="text-[9px] mt-0.5 flex items-center gap-1 text-primary-foreground/70">
                      <Clock className="w-3 h-3" /> Mengirim...
                    </p>
                  ) : (
                    <p className={`text-[9px] mt-0.5 ${mine ? "text-primary-foreground/70" : "text-muted-foreground"}`}>
                      {new Date(m.created_date).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}
                    </p>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="flex items-center gap-2">
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={sendImage}
          className="hidden"
        />
        <input
          ref={galleryRef}
          type="file"
          accept="image/*"
          onChange={sendImage}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => cameraRef.current?.click()}
          disabled={uploading}
          className="shrink-0 w-10 h-10 rounded-xl bg-secondary text-secondary-foreground flex items-center justify-center disabled:opacity-50 hover:opacity-90"
          title="Ambil foto"
          aria-label="Ambil foto"
        >
          {uploading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Camera className="w-5 h-5" />}
        </button>
        <button
          type="button"
          onClick={() => galleryRef.current?.click()}
          disabled={uploading}
          className="shrink-0 w-10 h-10 rounded-xl bg-secondary text-secondary-foreground flex items-center justify-center disabled:opacity-50 hover:opacity-90"
          title="Pilih dari galeri"
          aria-label="Pilih dari galeri"
        >
          <ImagePlus className="w-5 h-5" />
        </button>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          placeholder="Tulis pesan..."
          className="flex-1 px-3 py-2.5 rounded-xl border border-input bg-background text-sm outline-none focus:ring-2 focus:ring-ring"
        />
        <button
          onClick={send}
          disabled={sending || !text.trim()}
          className="shrink-0 w-10 h-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center disabled:opacity-50 hover:opacity-90"
        >
          {sending ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
        </button>
      </div>
    </div>
  );
}