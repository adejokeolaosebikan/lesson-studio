import { notFound } from "next/navigation";
import TemplateForm from "@/components/TemplateForm";
import { DEFAULT_THEME } from "@/lib/theme";

// Development only: the template form without signing in. Saving and importing hit the server and need a login, so
// they are not expected to work here; the form, the live preview and the logo picker are.
export default function TemplateFormPreview() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <main className="mx-auto my-6 max-w-5xl rounded-[36px] bg-white/95 p-6 card-shadow sm:p-10">
      <h1 className="sr-only">Template preview</h1>
      <TemplateForm initial={{ name: "My brand", theme: { ...DEFAULT_THEME, name: "My brand" }, source: "form" }} importable />
    </main>
  );
}
