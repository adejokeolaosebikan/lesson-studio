import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import TemplateForm from "@/components/TemplateForm";
import { DEFAULT_THEME } from "@/lib/theme";

export default function NewTemplatePage() {
  return (
    <div className="account-page">
      <Link href="/templates" className="account-button account-back"><ArrowLeft size={16} aria-hidden /> Templates</Link>
      <header className="account-heading">
        <h1>New template</h1>
        <p className="text-muted">Set your colours, fonts and logo, or start from a PowerPoint. The preview updates as you go.</p>
      </header>
      <TemplateForm initial={{ name: "My brand", theme: { ...DEFAULT_THEME, name: "My brand" }, source: "form" }} importable />
    </div>
  );
}
