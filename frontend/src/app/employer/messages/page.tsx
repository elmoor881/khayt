"use client";
import { AppShell } from "@/components/shells";
import { ConversationsPage } from "@/components/chat";
import { PageHeader } from "@/components/ui";

export default function EmployerMessages() {
  return (
    <AppShell role="employer">
      <PageHeader
        title="الرسائل"
        subtitle="رسائلك للعمال — كل رسالة صادرة تمر عبر محرك الرسائل المحاسبي (المخصصة ثم الاحتياطي)."
      />
      <ConversationsPage role="employer" />
    </AppShell>
  );
}
