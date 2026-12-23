"use client";
// ====== واجهة المحادثات والمراسلات الحية ======
// المعاينة: جلب دوري كل 4 ثوان (بديل WebSocket في الإنتاج — 8.3: نفس ترتيب الخادم ومنع التكرار عبر المفاتيح)
import { useCallback, useEffect, useRef, useState } from "react";
import { api, newIdempotencyKey, timeAgo, fmtDate } from "@/lib/client";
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
  const [toastNonce, setToastNonce] = useState(0);
  const fireToast = (m: string) => { setToast(m); setToastNonce(Date.now()); };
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

  // استطلاع دوري للمحادثة النشطة + قائمة المحادثات — فقط عندما تكون الصفحة مرئية
  useEffect(() => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(() => {
      if (document.visibilityState !== "visible") return;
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
      }).catch((e: any) => fireToast(e.message));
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
          fireToast("أُعيدت الرسالة الأصلية — لم يُخصم شيء (Idempotency).");
        } else {
          setLastCharge({ source: d.credit_source, remaining: d.balance?.included_messages?.remaining, reserve: d.balance?.reserve_balance });
          fireToast(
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
      <div className="grid lg:grid-cols-[20rem_1fr] gap-4 kh-card !p-2.5">
        {/* قائمة المحادثات — على الجوال تختفي عند فتح محادثة */}
        <div className={`kh-card !rounded-[14px] overflow-y-auto lg:max-h-[70vh] max-h-[60vh] min-w-0 ${active ? "hidden lg:block" : ""}`}>
          <div className="p-3 border-b border-[#0e2035]/6 font-bold text-[0.85rem] text-[#0e2035] sticky top-0 bg-white/70 backdrop-blur-md z-10">
            المحادثات {convs ? `(${convs.length})` : ""}
          </div>
          {!convs ? <Spinner label="جارٍ تحميل المحادثات..." /> : !convs.length ? (
            <div className="text-[0.8rem] text-slate-400 text-center py-10 leading-relaxed px-4">
              {role === "worker" ? "لم يبدأ أحد تواصلاً معك بعد — أكمل ملفك ليزيد ظهورك لأصحاب العمل." : "ابدأ أول تواصل من صفحة البحث عن عمال."}
            </div>
          ) : convs.map((c) => {
            const unread = role === "worker" ? c.unread_worker : c.unread_employer;
            const otherName = role === "worker" ? c.org_name : c.worker_name || "عامل";
            return (
              <button key={c.id} onClick={() => setActive(c.id)}
                className={`w-full text-right p-3 border-b border-[#0e2035]/6 hover:bg-white/45 transition relative ${active === c.id ? "bg-[#14a39d]/10" : ""}`}>
                {active === c.id && <span className="absolute inset-y-1.5 end-0 w-[3px] rounded-full" style={{ background: "linear-gradient(180deg,#17b3ac,#0f8b86)" }} aria-hidden />}
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-[11px] grid place-items-center text-white text-[0.72rem] font-bold shrink-0" style={{ background: "var(--khayt-gradient)" }} aria-hidden>
                    {(otherName || "؟").trim().slice(0, 2)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[0.85rem] text-[#0e2035] truncate">{otherName}</span>
                      {!!unread && <span className="kh-badge bg-[#dc4545] text-white !px-1.5 shrink-0">{unread}</span>}
                    </span>
                    <span className="block text-[0.72rem] text-slate-400 mt-0.5 truncate">{c.subject || "بدون موضوع"}</span>
                    <span className="flex items-center gap-2 mt-1">
                      <span className="text-[0.65rem] text-slate-400">{timeAgo(c.last_message_at)}</span>
                      {c.status !== "ACTIVE" && <StatusBadge status={c.status} label={STATUS_AR[c.status]} />}
                    </span>
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* المحادثة النشطة — على الجوال تظهر بدل القائمة */}
        <div className={`kh-card !rounded-[14px] flex flex-col min-w-0 ${active ? "" : "hidden lg:flex"}`} style={{ minHeight: "60vh" }}>
          {!active || !activeConv ? (
            <div className="flex-1 grid place-items-center text-slate-400 text-[0.85rem] p-8 text-center leading-relaxed">اختر محادثة من القائمة لعرض الرسائل</div>
          ) : (
            <>
              <div className="p-3 border-b border-[#0e2035]/6 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button className="kh-icon-btn lg:hidden shrink-0" onClick={() => setActive(null)} aria-label="عودة لقائمة المحادثات">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 14l-4-4 4-4M5 10h11a4 4 0 014 4v2" /></svg>
                  </button>
                  <span className="w-9 h-9 rounded-[11px] grid place-items-center text-white text-[0.72rem] font-bold shrink-0" style={{ background: "var(--khayt-gradient)" }} aria-hidden>
                    {((role === "worker" ? activeConv.org_name : activeConv.worker_name) || "؟").trim().slice(0, 2)}
                  </span>
                  <div className="min-w-0">
                    <div className="font-bold text-[#0e2035] text-[0.9rem] truncate">
                      {role === "worker" ? activeConv.org_name : activeConv.worker_name}
                    </div>
                    <div className="text-[0.7rem] text-slate-400 mt-0.5 truncate">{activeConv.subject || "بدون موضوع"}</div>
                  </div>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  {role === "worker" && activeConv.status === "ACTIVE" && (
                    <>
                      <button className="kh-btn kh-btn-outline !py-1.5 !px-2.5 !text-[0.7rem]" onClick={() => api.post(`/conversations/${active}/block`).then(loadConvs).catch((e: any) => fireToast(e.message))}>حظر</button>
                      <button className="kh-btn kh-btn-outline !py-1.5 !px-2.5 !text-[0.7rem]" onClick={() => api.post(`/conversations/${active}/report`, { reason: "إبلاغ عن محتوى غير لائق" }).then(() => fireToast("أُرسل الإبلاغ للإشراف")).catch((e: any) => fireToast(e.message))}>إبلاغ</button>
                    </>
                  )}
                  {role === "employer" && activeConv.status !== "BLOCKED_ADMIN" && (
                    <button className="kh-btn kh-btn-outline !py-1.5 !px-2.5 !text-[0.7rem]" onClick={() => api.post(`/conversations/${active}/archive`).then(loadConvs)}>أرشفة</button>
                  )}
                </div>
              </div>
                <div className="flex-1 overflow-y-auto p-3.5 grid gap-2.5 self-stretch" style={{ maxHeight: "54vh" }} role="log" aria-live="polite" aria-label="الرسائل">
                {!messages ? <Spinner label="جارٍ تحميل الرسائل..." /> : messages.map((m) => {
                  if (m.sender_type === "SYSTEM") {
                    return (
                      <div key={m.id} className="justify-self-center kh-msg-in">
                        <span className="kh-badge bg-white/55 text-slate-500 border-[#0e2035]/10 !font-medium">{m.body}</span>
                      </div>
                    );
                  }
                  const mine = m.sender_type === (role === "worker" ? "WORKER" : "EMPLOYER");
                  return (
                    <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                      <div className={`max-w-[78%] px-3.5 py-2.5 text-[0.85rem] leading-relaxed shadow-[var(--shadow-sm)] kh-msg-in ${
                        mine
                          ? "text-white rounded-[16px] rounded-s-[5px] border-white/20"
                          : "bg-white/75 backdrop-blur-md border border-[#0e2035]/10 text-[#0e2035] rounded-[16px] rounded-e-[5px]"
                      }`} style={mine ? { background: "linear-gradient(180deg,#1b3a5c,#0e2035)" } : undefined}>
                        {m.body}
                        <div className={`text-[0.62rem] mt-1 ${mine ? "text-white/50" : "text-slate-400"}`}>
                          {timeAgo(m.created_at)}
                          {role === "employer" && !m.is_free && m.sender_type === "EMPLOYER" ? " · خُصمت" : role === "worker" && m.sender_type === "EMPLOYER" ? " · مدفوعة من صاحب العمل" : role === "worker" && m.sender_type === "WORKER" ? " · مجاني" : ""}
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>
              <div className="p-3 border-t border-[#0e2035]/6 bg-white/40">
                {canSend ? (
                  <div className="flex gap-2 items-end">
                    <textarea className="kh-input flex-1 min-h-11 max-h-32 resize-y !text-[0.85rem]" value={text} onChange={(e) => setText(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
                      placeholder={role === "employer" ? "اكتب رسالتك للعامل..." : "اكتب ردك — ردودك مجانية دائماً"} disabled={sending} />
                    <button className="kh-btn kh-btn-teal !px-3.5" onClick={send} disabled={sending || !text.trim()} aria-label="إرسال">
                      {sending ? "..." : (
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                          <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
                        </svg>
                      )}
                    </button>
                  </div>
                ) : (
                  <div className="text-[0.82rem] text-[#dc4545] font-semibold text-center py-2">{blockedNote}</div>
                )}
                {role === "employer" && (
                  <div className="flex items-center justify-between mt-2 text-[0.68rem] text-slate-400">
                    <span>ردود العامل مجانية — خصمك فقط على رسائلك المرسلة.</span>
                    {lastCharge && <Badge tone={lastCharge.source === "PACKAGE" ? "teal" : "amber"}>آخر خصم: {lastCharge.source === "PACKAGE" ? `المخصصة (متبقٍ ${lastCharge.remaining})` : `الاحتياطي (متبقٍ ${lastCharge.reserve})`}</Badge>}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      <Toast message={toast} nonce={toastNonce} />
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
        <div className="text-[0.7rem] text-slate-500 font-bold mb-1.5">الرسائل المخصصة</div>
        <ProgressBar used={inc.used} total={inc.allocated} label={`${inc.remaining} متبقية`} tone={inc.remaining > 5 ? "teal" : inc.remaining > 0 ? "amber" : "red"} />
      </div>
      <div>
        <div className="text-[0.7rem] text-slate-500 font-bold mb-1.5">العمال المستهدفون</div>
        <ProgressBar used={reach.used} total={reach.limit} label={`${reach.limit - reach.used} متبقٍ`} />
      </div>
      <div>
        <div className="text-[0.7rem] text-slate-500 font-bold mb-1.5">الرصيد الاحتياطي</div>
        <div className="text-[1.5rem] font-extrabold text-[#8a5b12] kh-stat-value">{balance.reserve_balance} <span className="text-[0.72rem] font-medium">رسالة</span></div>
      </div>
      <div>
        <div className="text-[0.7rem] text-slate-500 font-bold mb-1.5">الباقة</div>
        <div className="font-bold text-[#0e2035] text-[0.85rem]">{balance.subscription?.plan_name}</div>
        <div className="text-[0.7rem] text-slate-400 mt-0.5">التجديد: {fmtDate(balance.subscription?.current_period_end)}</div>
      </div>
    </div>
  );
}
