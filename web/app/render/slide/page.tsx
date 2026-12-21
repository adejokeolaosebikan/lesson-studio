import { headers } from "next/headers";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { isValidRenderToken } from "@/lib/render-token";
import RenderSlide from "./RenderSlide";

// Reachable only with the right token, so it looks like it doesn't exist to anyone else.
async function Guarded({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  if (!isValidRenderToken((await headers()).get("x-render-token") ?? (Array.isArray(token) ? token[0] : token))) notFound();
  return <RenderSlide />;
}

export default function RenderSlidePage({ searchParams }: PageProps<"/render/slide">) {
  return (
    <Suspense fallback={null}>
      <Guarded searchParams={searchParams} />
    </Suspense>
  );
}
