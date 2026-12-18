"use client";
import { AppShell } from "@/components/shells";
import { ConversationsPage } from "@/components/chat";
import { PageHeader } from "@/components/ui";

export default function WorkerMessages() {
  return (
    <AppShell role="worker">
      <PageHeader
        title="الرسائل"
        subtitle="تواصلك مع أصحاب العمل — ردودك مجانية دائماً، ولا يُحسب أي رد منك ضمن حدود أحد."
      />
      <ConversationsPage role="worker" />
    </AppShell>
  );
}
