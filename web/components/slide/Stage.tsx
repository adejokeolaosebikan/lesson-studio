import type { CSSProperties, ReactNode } from "react";
import type { Card } from "@/lib/designs";

export const ink = "var(--t-dark)", accent = "var(--t-primary)", text = "var(--t-text)";
export const soft = "color-mix(in srgb, var(--t-primary) 7%, white)";
export const rule = "color-mix(in srgb, var(--t-dark) 15%, white)";
export const clamp = (value: number) => Math.max(0, Math.min(1, value));
export const progress = (beat: number, i: number) => clamp(beat - i);
export const hues = [accent, "#126c72", "#494f92", "#af5915", "#356235"];

export type StageProps = { cards: Card[]; beat: number };

// Foreign objects keep live browser shaping, bidi and the same overflow probe as
// ordinary cards. The SVG viewBox scales text and paths together during seeking.
export function Label({x,y,w,h,size=18,bold=false,color=text,align="left",mono,children}: {
  x:number; y:number; w:number; h:number; size?:number; bold?:boolean; color?:string;
  align?:CSSProperties["textAlign"]; mono?:boolean; children:ReactNode;
}) {
  // Repeated spaces can be the evidence in a quoted row or snippet.
  const preserve = mono || (typeof children === "string" && children.includes("  "));
  return <foreignObject x={x} y={y} width={w} height={h}>
    <div data-fit="" style={{height:"100%", display:"grid", alignItems:"center", textAlign:align,
      fontFamily:mono ? "ui-monospace, monospace" : bold ? "var(--t-head)" : "var(--t-body)",
      fontSize:size, fontWeight:bold ? 700 : 500, fontVariantNumeric:"tabular-nums", color,
      lineHeight:1.2, whiteSpace:preserve ? "pre-wrap" : "normal", overflowWrap:mono ? "normal" : "anywhere"}}>
      <div dir={mono ? "ltr" : "auto"}>{children}</div>
    </div>
  </foreignObject>;
}

export function Trace({d,p,color=accent,width=3}: {d:string; p:number; color?:string; width?:number}) {
  return <path d={d} fill="none" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1-p}
    opacity={p > 0 ? 1 : 0} stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round"/>;
}

export function Badge({x,y,i,p}: {x:number; y:number; i:number; p:number}) {
  return <g transform={`translate(${x} ${y}) scale(${p})`} opacity={p}>
    <circle r="19" fill={accent}/>
    <text textAnchor="middle" y="6" fontSize="17" fill="white" fontWeight="700">{i+1}</text>
  </g>;
}
