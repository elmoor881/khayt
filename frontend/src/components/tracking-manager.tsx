"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

type TrackingConfig = {
  google_enabled: boolean;
  google_measurement_id: string;
  meta_enabled: boolean;
  meta_pixel_id: string;
  consent_required: boolean;
  track_page_views: boolean;
};
type TrackingConsent = "unknown" | "accepted" | "rejected";

export function TrackingManager() {
  const pathname = usePathname();
  const [config, setConfig] = useState<TrackingConfig | null>(null);
  const [consent, setConsent] = useState<TrackingConsent>("unknown");
  const [ready, setReady] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("khayt_tracking_consent");
      if (saved === "accepted" || saved === "rejected") setConsent(saved);
    } catch { /* storage may be unavailable */ }
    fetch("/api/v1/public/tracking", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (data) setConfig(data as TrackingConfig); })
      .catch(() => setConfig(null));
  }, []);

  const canTrack = !!config && (config.consent_required ? consent === "accepted" : true);

  useEffect(() => {
    if (!canTrack || !config) return;
    const w = window as any;
    if (config.google_enabled && config.google_measurement_id && !w.__khaytGaLoaded) {
      w.__khaytGaLoaded = true;
      w.dataLayer = w.dataLayer || [];
      w.gtag = w.gtag || function (...args: unknown[]) { w.dataLayer.push(args); };
      w.gtag("js", new Date());
      w.gtag("config", config.google_measurement_id, { send_page_view: false, anonymize_ip: true });
      const script = document.createElement("script");
      script.async = true;
      script.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(config.google_measurement_id);
      document.head.appendChild(script);
    }
    if (config.meta_enabled && config.meta_pixel_id && !w.__khaytMetaLoaded) {
      w.__khaytMetaLoaded = true;
      const fbq = function (...args: unknown[]) {
        const fn = fbq as any;
        if (fn.callMethod) fn.callMethod.apply(fn, args);
        else fn.queue.push(args);
      } as any;
      fbq.push = fbq;
      fbq.loaded = true;
      fbq.version = "2.0";
      fbq.queue = [];
      w.fbq = w.fbq || fbq;
      w._fbq = w._fbq || w.fbq;
      w.fbq("init", config.meta_pixel_id);
      const script = document.createElement("script");
      script.async = true;
      script.src = "https://connect.facebook.net/en_US/fbevents.js";
      document.head.appendChild(script);
    }
    setReady(true);
  }, [canTrack, config]);

  useEffect(() => {
    if (!config) return;
    const w = window as any;
    const state = canTrack ? "granted" : "denied";
    if (typeof w.gtag === "function") {
      w.gtag("consent", "update", { analytics_storage: state, ad_storage: state, ad_user_data: state, ad_personalization: state });
    }
    if (typeof w.fbq === "function") w.fbq("consent", canTrack ? "grant" : "revoke");
  }, [canTrack, config]);

  useEffect(() => {
    if (!ready || !canTrack || !config?.track_page_views) return;
    const w = window as any;
    if (config.google_enabled && config.google_measurement_id && typeof w.gtag === "function") {
      w.gtag("event", "page_view", { page_path: pathname, page_location: window.location.origin + pathname });
    }
    if (config.meta_enabled && config.meta_pixel_id && typeof w.fbq === "function") {
      w.fbq("track", "PageView");
    }
  }, [pathname, ready, canTrack, config]);

  const chooseConsent = (choice: "accepted" | "rejected") => {
    // Revoke/grant consent in already-loaded SDKs as well as stopping future page-view events.
    const w = window as any;
    const consentState = choice === "accepted" ? "granted" : "denied";
    if (typeof w.gtag === "function") {
      w.gtag("consent", "update", {
        analytics_storage: consentState,
        ad_storage: consentState,
        ad_user_data: consentState,
        ad_personalization: consentState,
      });
    }
    if (typeof w.fbq === "function") w.fbq("consent", choice === "accepted" ? "grant" : "revoke");
    try { window.localStorage.setItem("khayt_tracking_consent", choice); } catch { /* ignore */ }
    setConsent(choice);
    setManageOpen(false);
  };

  if (!config || !config.consent_required || (!config.google_enabled && !config.meta_enabled)) return null;
  const showConsent = consent === "unknown" || manageOpen;
  return (
    <>
      {consent !== "unknown" && !manageOpen && (
        <button className="fixed bottom-3 left-3 z-[79] rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-[#0e2035] shadow-lg" onClick={() => setManageOpen(true)}>إعدادات الخصوصية</button>
      )}
      {showConsent && (
        <aside dir="rtl" className="fixed inset-x-3 bottom-3 z-[80] mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl" aria-label="إعدادات ملفات التتبع">
          <p className="font-bold text-sm text-[#0e2035]">الخصوصية وقياس الزيارات</p>
          <p className="mt-1 text-xs leading-6 text-slate-600">نستخدم أدوات قياس من Google وMeta لفهم استخدام المنصة وتحسينها. لن يتم تشغيلها قبل اختيارك. يمكنك رفض أدوات القياس ومتابعة استخدام خيط.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="kh-btn kh-btn-teal" onClick={() => chooseConsent("accepted")}>موافقة</button>
            <button className="kh-btn kh-btn-outline" onClick={() => chooseConsent("rejected")}>رفض</button>
          </div>
        </aside>
      )}
    </>
  );
}