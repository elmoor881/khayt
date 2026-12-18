"use client";
// ====== واجهة المحادثات والمراسلات الحية ======
// المعاينة: جلب دوري كل 4 ثوان (بديل WebSocket في الإنتاج — 8.3: نفس ترتيب الخادم ومنع التكرار عبر المفاتيح)
import { useCallback, useEffect, useRef, useState } from "react";
import { api, newIdempotencyKey, timeAgo } from "@/lib/client";
import { Badge, ProgressBar, Spinner, ErrorNote, Toast, STATUS_AR, StatusBadge } from "./ui";

interface Conversation { id: string; org_name: string; worker_name?: string; subject: string | null; status: string; last_message_at: string; unread_worker?: number; unread_employer?: number }
interface Message { id: string; sender_type: string; body: string; is_free: number; created_at: string; read_at: string | null }

export function ConversationsPage({ role }: { role: "worker" | "employer" }) {
  const [convs, setConvs] = useState<Conversation[] | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [toast, setToast] = useState("");
  const [balance, setBalance] = useState<any>(null);
  const [lastCharge, setLastCharge] = useState<{ source: string; remaining?: number; reserve?: number } | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadConvs = useCallback(() => {
    api.get(`/conversations?role=${role}`).then((d: any) => {
      setConvs(d.conversations);
      if (!active && d.conversations.length && role === "worker") setActive(d.conversations[0].id);
    }).catch((e: any) => setErr(e.message));
  }, [active, role]);

  const loadMessages = useCallback((convId: string, showSpin = false) => {
    if (showSpin) setMessages(null);
    api.get(`/conversations/${convId}/messages`).then((d: any) => setMessages(d.messages)).catch((e: any) => setErr(e.message));
  }, []);

  useEffect(() => {
    loadConvs();
    if (role === "employer") {
      api.get("/employer/message-balance").then(setBalance).catch(() => {});
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // استطلاع دوري للمحادثة النشطة + قائمة المحادثات (استرجاع الرسائل الفائتة)
  useEffect(() => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(() => {
      loadConvs();
      if (active) loadMessages(active);
    }, 4000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [active, loadConvs, loadMessages]);

  useEffect(() => {
    if (active) loadMessages(active, true);
    setLastCharge(null);
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages?.length]);

  // بدء محادثة من معامل ?to=workerId (من بطاقة عامل)
  useEffect(() => {
    const to = new URLSearchParams(window.location.search).get("to");
    if (to && role === "employer") {
      api.post("/conversations", { worker_id: to }).then((d: any) => {
        loadConvs();
        setActive(d.conversation.id);
        history.replaceState(null, "", "/employer/messages");
      }).catch((e: any) => setToast(e.message));
    }
  }, [role]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async () => {
    if (!active || !text.trim()) return;
    setSending(true); setErr("");
    const key = newIdempotencyKey();
    const body = text;
    try {
      const d = await api.post("/messages", {
        conversation_id: active,
        body,
        idempotency_key: key,
      });
      setText("");
      loadMessages(active);
      if (role === "employer") {
        setBalance(d.balance);
        if (d.is_duplicate) {
          setToast("أُعيدت الرسالة الأصلية — لم يُخصم شيء (Idempotency).");
        } else {
          setLastCharge({ source: d.credit_source, remaining: d.balance?.included_messages?.remaining, reserve: d.balance?.reserve_balance });
          setToast(
            d.credit_source === "PACKAGE"
              ? `خُصمت من الرسائل المخصصة — متبقٍ ${d.balance?.included_messages?.remaining}`
              : `خُصمت من الرصيد الاحتياطي — متبقٍ ${d.balance?.reserve_balance}`
          );
        }
      }
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setSending(false);
    }
  };

  const activeConv = convs?.find((c) => c.id === active);
  const canSend = activeConv ? !["BLOCKED_ADMIN", "BLOCKED_BY_WORKER", "ARCHIVED"].includes(activeConv.status) : false;
  const blockedNote = activeConv?.status === "BLOCKED_BY_WORKER" ? "حظر العامل هذا التواصل — لا يمكن الإرسال." : activeConv?.status === "BLOCKED_ADMIN" ? "المحادثة محظورة إدارياً." : "";

  return (
    <div>
      {role === "employer" && balance && <BalanceMini balance={balance} />}
      {err && <ErrorNote message={err} onRetry={() => { loadConvs(); if (active) loadMessages(active); }} />}
      <div className="grid lg:grid-cols-[320px_1fr] gap-4">
        {/* قائمة المحادثات */}
        <div className="kh-card overflow-y-auto max-h-[70vh]">
          <div className="p-3 border-b border-slate-100 font-bold text-sm text-[#10243a]">
            المحادثات {convs ? `(${convs.length})` : ""}
          </div>
          {!convs ? <Spinner label="جارٍ تحميل المحادثات..." /> : !convs.length ? (
            <div className="text-sm text-slate-400 text-center py-10 leading-relaxed">
              {role === "worker" ? "لم يبدأ أحد تواصلاً معك بعد — أكمل ملفك ليزيد ظهورك لأصحاب العمل." : "ابدأ أول تواصل من صفحة البحث عن عمال."}
            </div>
          ) : convs.map((c) => {
            const unread = role === "worker" ? c.unread_worker : c.unread_employer;
            const otherName = role === "worker" ? c.org_name : c.worker_name || "عامل";
            return (
              <button key={c.id} onClick={() => setActive(c.id)}
                className={`w-full text-right p-3 border-b border-slate-100 hover:bg-[#f8fafc] transition ${active === c.id ? "bg-[#f0fbfa]" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-[#10243a] truncate">{otherName}</span>
                  {!!unread && <span className="kh-badge bg-[#dc4545] text-white">{unread}</span>}
                </div>
                <div className="text-xs text-slate-400 mt-0.5 truncate">{c.subject || "بدون موضوع"}</div>
                <div className="flex items-center justify-between mt-1">
                  <span className="text-[10px] text-slate-400">{timeAgo(c.last_message_at)}</span>
                  {c.status !== "ACTIVE" && <StatusBadge status={c.status} label={STATUS_AR[c.status]} />}
                </div>
              </button>
            );
          })}
        </div>

        {/* المحادثة النشطة */}
        <div className="kh-card flex flex-col" style={{ minHeight: "70vh" }}>
          {!active || !activeConv ? (
            <div className="flex-1 grid place-items-center text-slate-400 text-sm">اختر محادثة من القائمة</div>
          ) : (
            <>
              <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <div className="font-bold text-[#10243a]">
                    {role === "worker" ? activeConv.org_name : activeConv.worker_name}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">{activeConv.subject || "بدون موضوع"}</div>
                </div>
                <div className="flex gap-2">
                  {role === "worker" && activeConv.status === "ACTIVE" && (
                    <>
                      <button className="kh-btn kh-btn-outline text-xs" onClick={() => api.post(`/conversations/${active}/block`).then(loadConvs).catch((e: any) => setToast(e.message))}>حظر صاحب العمل</button>
                      <button className="kh-btn kh-btn-outline text-xs" onClick={() => api.post(`/conversations/${active}/report`, { reason: "إبلاغ عن محتوى غير لائق" }).then(() => setToast("أُرسل الإبلاغ للإشراف")).catch((e: any) => setToast(e.message))}>إبلاغ</button>
                    </>
                  )}
                  {role === "employer" && activeConv.status !== "BLOCKED_ADMIN" && (
                    <button className="kh-btn kh-btn-outline text-xs" onClick={() => api.post(`/conversations/${active}/archive`).then(loadConvs)}>أرشفة</button>
                  )}
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-4 grid gap-3 self-stretch" style={{ maxHeight: "52vh" }}>
                {!messages ? <Spinner label="جارٍ تحميل الرسائل..." /> : messages.map((m) => (
                  <div key={m.id} className={`flex ${m.sender_type === (role === "worker" ? "WORKER" : "EMPLOYER") ? "justify-start" : "justify-end"}`}>
                    <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      m.sender_type === "SYSTEM" ? "bg-slate-100 text-slate-500 text-xs text-center max-w-full"
                      : m.sender_type === (role === "worker" ? "WORKER" : "EMPLOYER")
                        ? "bg-[#d9f4f3] text-[#10243a]"
                        : "bg-[#10243a] text-white"
                    }`}>
                      {m.body}
                      <div className={`text-[10px] mt-1 ${m.sender_type === (role === "worker" ? "WORKER" : "EMPLOYER") ? "text-[#0f7f7a]" : "text-slate-300"}`}>
                        {timeAgo(m.created_at)}
                        {role === "employer" && !m.is_free && m.sender_type === "EMPLOYER" ? " · خُصمت" : role === "worker" && m.sender_type === "EMPLOYER" ? " · رسالة مدفوعة من صاحب العمل" : role === "worker" && m.sender_type === "WORKER" ? " · مجاني" : ""}
                      </div>
                    </div>
                  </div>
                ))}
                <div ref={bottomRef} />
              </div>
              <div className="p-3 border-t border-slate-100">
                {canSend ? (
                  <div className="flex gap-2">
                    <textarea className="kh-input flex-1 min-h-11 max-h-32 resize-y" value={text} onChange={(e) => setText(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
                      placeholder={role === "employer" ? "اكتب رسالتك للعامل..." : "اكتب ردك — ردودك مجانية دائماً"} disabled={sending} />
                    <button className="kh-btn kh-btn-teal self-end" onClick={send} disabled={sending || !text.trim()}>
                      {sending ? "إرسال..." : "إرسال"}
                    </button>
                  </div>
                ) : (
                  <div className="text-sm text-[#dc4545] font-semibold text-center py-2">{blockedNote}</div>
                )}
                {role === "employer" && (
                  <div className="flex items-center justify-between mt-2 text-[11px] text-slate-400">
                    <span>ردود العامل مجانية — خصمك فقط على رسائلك المرسلة.</span>
                    {lastCharge && <Badge tone={lastCharge.source === "PACKAGE" ? "teal" : "amber"}>آخر خصم: {lastCharge.source === "PACKAGE" ? `المخصصة (متبقٍ ${lastCharge.remaining})` : `الاحتياطي (متبقٍ ${lastCharge.reserve})`}</Badge>}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      <Toast message={toast} />
    </div>
  );
}

// اللوحة المصغرة (5.13) — تظهر في أعلى صفحة رسائل صاحب العمل
export function BalanceMini({ balance }: { balance: any }) {
  const inc = balance.included_messages;
  const reach = balance.worker_reach;
  return (
    <div className="kh-card p-4 mb-4 grid sm:grid-cols-4 gap-4">
      <div>
        <div className="text-xs text-slate-400 font-semibold mb-1.5">الرسائل المخصصة</div>
        <ProgressBar used={inc.used} total={inc.allocated} label={`${inc.remaining} متبقية`} tone={inc.remaining > 5 ? "teal" : inc.remaining > 0 ? "amber" : "red"} />
      </div>
      <div>
        <div className="text-xs text-slate-400 font-semibold mb-1.5">العمال المستهدفون</div>
        <ProgressBar used={reach.used} total={reach.limit} label={`${reach.limit - reach.used} متبقٍ`} />
      </div>
      <div>
        <div className="text-xs text-slate-400 font-semibold mb-1.5">الرصيد الاحتياطي</div>
        <div className="text-2xl font-extrabold text-[#8a5b12]">{balance.reserve_balance} <span className="text-xs font-medium">رسالة</span></div>
      </div>
      <div>
        <div className="text-xs text-slate-400 font-semibold mb-1.5">الباقة</div>
        <div className="font-bold text-[#10243a] text-sm">{balance.subscription?.plan_name}</div>
        <div className="text-xs text-slate-400 mt-0.5">التجديد: {balance.subscription?.current_period_end?.slice(0, 10)}</div>
      </div>
    </div>
  );
}
