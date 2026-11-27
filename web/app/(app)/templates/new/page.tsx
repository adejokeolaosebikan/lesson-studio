import TemplateForm from "@/components/TemplateForm";
import { TopBar } from "@/components/ui";
import { DEFAULT_THEME } from "@/lib/theme";

export default function NewTemplatePage() {
  return (
    <div className="grid gap-6">
      <TopBar back="/templates" />
      <div className="grid gap-1">
        <h1 className="text-2xl font-extrabold sm:text-3xl">New template</h1>
        <p className="text-muted">Set your colours, fonts and logo, or start from a PowerPoint. The preview updates as you go.</p>
      </div>
      <TemplateForm initial={{ name: "My brand", theme: { ...DEFAULT_THEME, name: "My brand" }, source: "form" }} importable />
    </div>
  );
}
