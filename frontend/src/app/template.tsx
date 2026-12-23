// قالب جذر: يُعاد تركيبه مع كل تنقّل بين المسارات — يمنح انتقال صفحات ناعماً
// (حركة kh-page معرّفة في globals.css وتُعطّل تلقائياً مع prefers-reduced-motion)
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="kh-page">{children}</div>;
}
